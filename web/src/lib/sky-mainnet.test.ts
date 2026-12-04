import {
  SKY_PSM_HALTED,
  SKY_MAINNET_TOKENS as T,
  USDS_PSM_WRAPPER_ADDRESS,
  buildSkyMainnetSteps,
  exceedsSkyMainnetLiquidity,
  getUsdcOutForUsds,
  getUsdsInForUsdc,
  getUsdsOutForUsdc,
  quoteSkyMainnet,
} from "@seer-pm/sdk";
import {
  type Address,
  type PublicClient,
  createPublicClient,
  custom,
  decodeFunctionData,
  encodeFunctionResult,
  isAddressEqual,
  parseAbi,
} from "viem";
import { mainnet } from "viem/chains";
import { describe, expect, it } from "vitest";
import { paths } from "./paths";

const USER: Address = "0x0000000000000000000000000000000000000001";
const WAD = 10n ** 18n;
const VAULT_ABI = parseAbi([
  "function previewRedeem(uint256 shares) view returns (uint256)",
  "function previewDeposit(uint256 assets) view returns (uint256)",
  "function redeem(uint256 shares, address receiver, address owner) returns (uint256)",
  "function deposit(uint256 assets, address receiver) returns (uint256)",
]);
const WRAPPER_ABI = parseAbi([
  "function tin() view returns (uint256)",
  "function tout() view returns (uint256)",
  "function sellGem(address usr, uint256 gemAmt) returns (uint256)",
  "function buyGem(address usr, uint256 gemAmt) returns (uint256)",
]);

/** The sUSDS vault at 1.25 USDS per sUSDS, and the wrapper with the given fees. */
function skyClient(fees: { tin: bigint; tout: bigint }): PublicClient {
  return createPublicClient({
    chain: mainnet,
    transport: custom(
      {
        async request({ method, params }) {
          if (method !== "eth_call") throw new Error(`Unexpected ${method}`);
          const { to, data } = params[0];
          if (isAddressEqual(to, T.sUSDS.address)) {
            const call = decodeFunctionData({ abi: VAULT_ABI, data });
            if (call.functionName === "previewRedeem") {
              const result = (call.args[0] * 5n) / 4n;
              return encodeFunctionResult({ abi: VAULT_ABI, functionName: "previewRedeem", result });
            }
            if (call.functionName === "previewDeposit") {
              const result = (call.args[0] * 4n) / 5n;
              return encodeFunctionResult({ abi: VAULT_ABI, functionName: "previewDeposit", result });
            }
          }
          if (isAddressEqual(to, USDS_PSM_WRAPPER_ADDRESS)) {
            const call = decodeFunctionData({ abi: WRAPPER_ABI, data });
            if (call.functionName === "tin" || call.functionName === "tout") {
              return encodeFunctionResult({
                abi: WRAPPER_ABI,
                functionName: call.functionName,
                result: fees[call.functionName],
              });
            }
          }
          throw new Error(`Unexpected call to ${to}`);
        },
      },
      { retryCount: 0 },
    ),
  }) as PublicClient;
}

describe("sky mainnet fee maths", () => {
  it("converts 1:1 between USDC and USDS with no fee", () => {
    expect(getUsdsOutForUsdc(1_000000n, 0n)).toBe(WAD);
    expect(getUsdsInForUsdc(1_000000n, 0n)).toBe(WAD);
    expect(getUsdcOutForUsds(WAD, 0n)).toBe(1_000000n);
  });

  it("rounds USDC down so the USDS always covers buyGem", () => {
    // 1.0000009 USDS buys 1.000000 USDC; the remainder stays as USDS.
    expect(getUsdcOutForUsds(WAD + 9n * 10n ** 11n, 0n)).toBe(1_000000n);
  });

  it("charges the fees on the USDS side", () => {
    const onePercent = WAD / 100n;
    expect(getUsdsOutForUsdc(100_000000n, onePercent)).toBe(99n * WAD);
    expect(getUsdsInForUsdc(100_000000n, onePercent)).toBe(101n * WAD);
    const usdc = getUsdcOutForUsds(101n * WAD, onePercent);
    expect(usdc).toBe(100_000000n);
    expect(getUsdsInForUsdc(usdc, onePercent) <= 101n * WAD).toBe(true);
  });
});

describe("quoteSkyMainnet", () => {
  it("routes sUSDS to USDC through the vault and the PSM", async () => {
    const quote = await quoteSkyMainnet(skyClient({ tin: 0n, tout: 0n }), T.sUSDS.address, T.USDC.address, 100n * WAD);
    expect(quote.usdsAmount).toBe(125n * WAD);
    expect(quote.amountOut).toBe(125_000000n);

    const steps = buildSkyMainnetSteps(quote, USER);
    expect(steps).toHaveLength(2);
    expect(decodeFunctionData({ abi: VAULT_ABI, data: steps[0].call.data })).toMatchObject({
      functionName: "redeem",
      args: [100n * WAD, USER, USER],
    });
    expect(steps[0].approval).toBeUndefined();
    expect(steps[1].approval).toEqual({ token: T.USDS.address, spender: USDS_PSM_WRAPPER_ADDRESS, amount: 125n * WAD });
    expect(decodeFunctionData({ abi: WRAPPER_ABI, data: steps[1].call.data })).toMatchObject({
      functionName: "buyGem",
      args: [USER, 125_000000n],
    });
  });

  it("routes USDC to sUSDS through the PSM and the vault", async () => {
    const quote = await quoteSkyMainnet(skyClient({ tin: 0n, tout: 0n }), T.USDC.address, T.sUSDS.address, 125_000000n);
    expect(quote.amountOut).toBe(100n * WAD);

    const steps = buildSkyMainnetSteps(quote, USER);
    expect(steps.map((s) => s.approval)).toEqual([
      { token: T.USDC.address, spender: USDS_PSM_WRAPPER_ADDRESS, amount: 125_000000n },
      { token: T.USDS.address, spender: T.sUSDS.address, amount: 125n * WAD },
    ]);
    expect(decodeFunctionData({ abi: VAULT_ABI, data: steps[1].call.data })).toMatchObject({
      functionName: "deposit",
      args: [125n * WAD, USER],
    });
  });

  it("uses only the vault between sUSDS and USDS", async () => {
    const quote = await quoteSkyMainnet(skyClient({ tin: 0n, tout: 0n }), T.USDS.address, T.sUSDS.address, 5n * WAD);
    expect(quote.amountOut).toBe(4n * WAD);
    expect(quote.usdcAmount).toBeUndefined();
    expect(buildSkyMainnetSteps(quote, USER)).toHaveLength(1);
  });

  it("refuses a direction the PSM has halted", async () => {
    const client = skyClient({ tin: 0n, tout: SKY_PSM_HALTED });
    await expect(quoteSkyMainnet(client, T.sUSDS.address, T.USDC.address, WAD)).rejects.toThrow("not paying out USDC");
    await expect(quoteSkyMainnet(client, T.USDC.address, T.sUSDS.address, 1_000000n)).resolves.toBeDefined();
  });

  it("flags a quote larger than what the PSM can pay", async () => {
    const quote = await quoteSkyMainnet(skyClient({ tin: 0n, tout: 0n }), T.USDS.address, T.USDC.address, 10n * WAD);
    expect(exceedsSkyMainnetLiquidity(quote, { usdcOut: 9_999999n, usdsOut: 0n })).toBe(true);
    expect(exceedsSkyMainnetLiquidity(quote, { usdcOut: 10_000000n, usdsOut: 0n })).toBe(false);
  });
});

describe("superbridge sUSDS link", () => {
  it("presets sUSDS from Optimism to Ethereum", () => {
    expect(paths.superbridgeSUSDS("toEthereum")).toBe(
      "https://superbridge.app/?fromChainId=10&toChainId=1&fromTokenAddress=0xb5b2dc7fd34c249f4be7fb1fcea07950784229e0&toTokenAddress=0xa3931d71877C0E7a3148CB7Eb4463524FEc27fbD",
    );
  });

  it("presets sUSDS from Ethereum to Optimism", () => {
    expect(paths.superbridgeSUSDS("toOptimism")).toContain("fromChainId=1&toChainId=10");
  });
});
