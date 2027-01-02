import {
  AmmTrade,
  PSM3_ABI,
  Psm3InsufficientLiquidityError,
  TradeType,
  applySlippageToleranceDown,
  applySlippageToleranceUp,
  buildPsm3SwapExactOutExecution,
  fetchPsm3AmmQuote,
  fetchPsm3AvailableLiquidity,
  getCollateralPerShare,
  getPsm3Address,
  getPsm3LiquidityErrorMessage,
  isPsm3SwapToken,
} from "@seer-pm/sdk";
import { TOKENS_BY_CHAIN } from "@seer-pm/sdk";
import type { Token } from "@seer-pm/sdk";
import {
  type Address,
  type PublicClient,
  createPublicClient,
  custom,
  decodeFunctionData,
  encodeFunctionResult,
  erc20Abi,
  isAddressEqual,
  zeroAddress,
} from "viem";
import { base, optimism } from "viem/chains";
import { describe, expect, it } from "vitest";

describe("psm3 helpers", () => {
  it("isPsm3SwapToken identifies USDC and USDS on Base", () => {
    expect(isPsm3SwapToken(base.id, TOKENS_BY_CHAIN[base.id].USDC)).toBe(true);
    expect(isPsm3SwapToken(base.id, TOKENS_BY_CHAIN[base.id].USDS)).toBe(true);
    expect(isPsm3SwapToken(base.id, TOKENS_BY_CHAIN[base.id].sUSDS)).toBe(false);
  });

  it("isPsm3SwapToken identifies USDC and USDS on Optimism", () => {
    expect(isPsm3SwapToken(optimism.id, TOKENS_BY_CHAIN[optimism.id].USDC)).toBe(true);
    expect(isPsm3SwapToken(optimism.id, TOKENS_BY_CHAIN[optimism.id].USDS)).toBe(true);
    expect(isPsm3SwapToken(optimism.id, TOKENS_BY_CHAIN[optimism.id].sUSDS)).toBe(false);
  });

  it("applySlippageToleranceDown reduces amount by slippage percent", () => {
    expect(applySlippageToleranceDown(10000n, "0.5")).toBe(9950n);
  });

  it("applySlippageToleranceUp increases amount by slippage percent", () => {
    expect(applySlippageToleranceUp(10000n, "0.5")).toBe(10050n);
  });

  it("buildPsm3SwapExactOutExecution encodes swapExactOut", () => {
    const exec = buildPsm3SwapExactOutExecution({
      chainId: base.id,
      assetIn: TOKENS_BY_CHAIN[base.id].USDC,
      assetOut: TOKENS_BY_CHAIN[base.id].sUSDS,
      amountOut: 1000000n,
      maxAmountIn: 1005000n,
      receiver: "0x0000000000000000000000000000000000000001",
    });
    expect(exec.to).toBe(getPsm3Address(base.id));
    expect(exec.data.startsWith("0x")).toBe(true);
  });
});

const OP = TOKENS_BY_CHAIN[optimism.id];
const POCKET: Address = "0x00000000000000000000000000000000000000aa";
const USDC: Token = { address: OP.USDC, chainId: optimism.id, symbol: "USDC", decimals: 6 };
const OUTCOME: Token = { address: zeroAddress, chainId: optimism.id, symbol: "YES", decimals: 18 };

/** Serves the PSM3 and its balances, at a rate of 0.9 sUSDS per USDC. Any other call is an error. */
function psm3Client(balances: { address: Address; holder: Address; balance: bigint }[]): PublicClient {
  return createPublicClient({
    chain: optimism,
    transport: custom(
      {
        async request({ method, params }) {
          if (method !== "eth_call") throw new Error(`Unexpected ${method}`);
          const { to, data } = params[0];
          if (isAddressEqual(to, getPsm3Address(optimism.id))) {
            const call = decodeFunctionData({ abi: PSM3_ABI, data });
            if (call.functionName === "pocket") {
              return encodeFunctionResult({ abi: PSM3_ABI, functionName: "pocket", result: POCKET });
            }
            if (call.functionName === "previewSwapExactIn") {
              const [assetIn, , amountIn] = call.args;
              const result = isAddressEqual(assetIn, OP.USDC)
                ? (amountIn * 10n ** 12n * 9n) / 10n
                : (amountIn * 10n) / 9n / 10n ** 12n;
              return encodeFunctionResult({ abi: PSM3_ABI, functionName: "previewSwapExactIn", result });
            }
          }
          const { args } = decodeFunctionData({ abi: erc20Abi, data });
          const entry = balances.find(
            (b) => isAddressEqual(b.address, to) && isAddressEqual(b.holder, args?.[0] as Address),
          );
          if (!entry) throw new Error(`Unexpected balance read on ${to}`);
          return encodeFunctionResult({ abi: erc20Abi, functionName: "balanceOf", result: entry.balance });
        },
      },
      { retryCount: 0 },
    ),
  }) as PublicClient;
}

const quote = (client: PublicClient, amount: string, swapType: "buy" | "sell", tradeType: TradeType) =>
  fetchPsm3AmmQuote(client, tradeType, optimism.id, undefined, amount, OUTCOME, USDC, swapType, "0.5");

describe("psm3 liquidity", () => {
  it("reads USDC from the pocket and sUSDS from the PSM3", async () => {
    const client = psm3Client([
      { address: OP.USDC, holder: POCKET, balance: 5n },
      { address: OP.sUSDS, holder: getPsm3Address(optimism.id), balance: 7n },
    ]);
    expect(await fetchPsm3AvailableLiquidity(client, optimism.id, OP.USDC)).toBe(5n);
    expect(await fetchPsm3AvailableLiquidity(client, optimism.id, OP.sUSDS)).toBe(7n);
  });

  it("truncates the limit so the amount shown can be swapped", () => {
    expect(
      getPsm3LiquidityErrorMessage({
        assetInSymbol: "USDC",
        assetOutSymbol: "sUSDS",
        limit: 1148299n,
        limitToken: USDC,
      }),
    ).toBe("Not enough sUSDS liquidity to swap from USDC. Current limit: 1.1482 USDC.");
  });

  it("rejects a buy the PSM3 cannot pay, with the limit in the collateral spent", async () => {
    const client = psm3Client([{ address: OP.sUSDS, holder: getPsm3Address(optimism.id), balance: 9n * 10n ** 17n }]);
    const error = await quote(client, "2", "buy", TradeType.EXACT_INPUT).catch((e) => e);
    expect(error).toBeInstanceOf(Psm3InsufficientLiquidityError);
    expect(error.message).toContain("Current limit: 1 USDC.");
  });

  it("does not reject a buy that uses exactly what the PSM3 holds", async () => {
    const client = psm3Client([{ address: OP.sUSDS, holder: getPsm3Address(optimism.id), balance: 9n * 10n ** 17n }]);
    // The AMM quote that follows the check is not served by this client, so it fails for another reason.
    const error = await quote(client, "1", "buy", TradeType.EXACT_INPUT).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(Psm3InsufficientLiquidityError);
  });

  it("rejects a sell the PSM3 cannot pay, with the limit in the collateral received", async () => {
    const client = psm3Client([{ address: OP.USDC, holder: POCKET, balance: 120000n }]);
    const error = await quote(client, "1", "sell", TradeType.EXACT_OUTPUT).catch((e) => e);
    expect(error).toBeInstanceOf(Psm3InsufficientLiquidityError);
    expect(error.message).toBe("Not enough USDC liquidity to swap from sUSDS. Current limit: 0.12 USDC.");
  });
});

describe("getCollateralPerShare", () => {
  it("prices a PSM3 sale in the token received, not in the one the pool pays", () => {
    const sUSDS: Token = { address: OP.sUSDS, chainId: optimism.id, symbol: "sUSDS", decimals: 18 };
    const [shares, pooled, received] = [10n * 10n ** 18n, 45n * 10n ** 17n, 5_000_000n];
    const trade = new AmmTrade({
      client: undefined as never,
      chainId: optimism.id,
      tradeType: TradeType.EXACT_OUTPUT,
      approveAddress: POCKET,
      tokenIn: OUTCOME,
      tokenOut: sUSDS,
      amountIn: shares,
      amountOut: pooled,
      slippageBps: 100,
      tokenInLens: "",
      tokenOutLens: "",
      swapAmount: 0n,
      swapTx: { to: POCKET, data: "0x", value: 0n },
      recipient: POCKET,
    });
    const quote = {
      value: shares,
      decimals: 18,
      buyToken: sUSDS.address,
      sellToken: OUTCOME.address,
      sellAmount: String(pooled),
      swapType: "sell" as const,
      trade,
      psm3Leg: {
        tradeType: "exactOut" as const,
        assetIn: sUSDS.address,
        assetOut: USDC.address,
        amountIn: pooled,
        amountOut: received,
        limitAmount: pooled,
      },
    };
    expect(getCollateralPerShare(quote, "sell")).toBe(0.5);
  });
});
