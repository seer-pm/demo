import { SKY_MAINNET_TOKENS, TOKENS_BY_CHAIN, getPsm3Address } from "@seer-pm/sdk";
import {
  type Address,
  type PublicClient,
  createPublicClient,
  custom,
  decodeFunctionData,
  encodeFunctionResult,
  erc20Abi,
  isAddressEqual,
  multicall3Abi,
  parseAbi,
  parseUnits,
  zeroAddress,
} from "viem";
import { base, mainnet, optimism } from "viem/chains";
import { describe, expect, it } from "vitest";
import {
  OPTIMISM_SUSDS,
  OPTIMISM_USDC,
  QUOTER_V2_ABI,
  SUSDS_POOL_FEE,
  SWAP_ROUTER_02_ABI,
  type SusdsPoolOrder,
  type SwapDirection,
  UNISWAP_V3_FACTORY,
  UNISWAP_V3_QUOTER_V2,
  UNISWAP_V3_SWAP_ROUTER_02,
  buildSusdsPoolSwapExecution,
  fetchFullSusdsRate,
  fetchSusdsPoolQuote,
  fetchSusdsPoolStatus,
  formatPriceImpact,
  formatTokenAmount,
  getFullRateOut,
  getMinReceived,
  getPriceLimit,
  getRateGapBps,
  getSqrtPriceAtRate,
  getSwapDirection,
  getSwapTokens,
  isNearFullRate,
} from "./susds-uniswap-pool";

const POOL: Address = "0xF8D503a342336cca3b1eC826433935f1bFddB5fD";
const RATE = 1_120318239890406318n;
const usdc = (amount: string) => parseUnits(amount, 6);
const susds = (amount: string) => parseUnits(amount, 18);

const FACTORY_ABI = parseAbi(["function getPool(address, address, uint24) view returns (address)"]);
const SLOT0_ABI = parseAbi(["function slot0() view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"]);

type PoolState = {
  pool?: Address;
  sqrtPriceX96?: bigint;
  /** What each side can pay out. */
  usdc?: bigint;
  susds?: bigint;
  /** Pool fee plus price impact of a fillable order. */
  costBps?: bigint;
  down?: boolean;
};

/**
 * A pool that pays the full rate less `costBps` until a side runs out, then pays whatever is left. As with the real
 * QuoterV2, a partial fill ends on the price limit, and nothing left to pay is a revert. `down` fails every read.
 */
function poolClient(state: PoolState): PublicClient {
  const { pool = POOL, sqrtPriceX96 = getSqrtPriceAtRate(RATE), costBps = 10n } = state;
  const reserves = { usdc: state.usdc ?? 0n, susds: state.susds ?? 0n };

  const answer = (to: Address, data: `0x${string}`): `0x${string}` => {
    if (isAddressEqual(to, UNISWAP_V3_FACTORY)) {
      const { args } = decodeFunctionData({ abi: FACTORY_ABI, data });
      expect(args[2]).toBe(SUSDS_POOL_FEE);
      return encodeFunctionResult({ abi: FACTORY_ABI, functionName: "getPool", result: pool });
    }
    if (isAddressEqual(to, UNISWAP_V3_QUOTER_V2)) {
      const [{ tokenIn, amountIn, sqrtPriceLimitX96 }] = decodeFunctionData({ abi: QUOTER_V2_ABI, data }).args;
      const direction: SwapDirection = isAddressEqual(tokenIn, OPTIMISM_USDC.address) ? "buySUSDS" : "sellSUSDS";
      // The real pool reverts when it already trades past the limit.
      if (direction === "buySUSDS" ? sqrtPriceX96 <= sqrtPriceLimitX96 : sqrtPriceX96 >= sqrtPriceLimitX96) {
        throw new Error("SPL");
      }
      const out = (getFullRateOut(direction, amountIn, RATE) * (10_000n - costBps)) / 10_000n;
      const left = direction === "buySUSDS" ? reserves.susds : reserves.usdc;
      if (out === 0n || left === 0n) throw new Error("Unexpected error");
      return encodeFunctionResult({
        abi: QUOTER_V2_ABI,
        functionName: "quoteExactInputSingle",
        result: out <= left ? [out, sqrtPriceX96, 0, 0n] : [left, sqrtPriceLimitX96, 0, 0n],
      });
    }
    if (isAddressEqual(to, pool)) {
      return encodeFunctionResult({
        abi: SLOT0_ABI,
        functionName: "slot0",
        result: [sqrtPriceX96, 0, 0, 0, 0, 0, true],
      });
    }
    return encodeFunctionResult({
      abi: erc20Abi,
      functionName: "balanceOf",
      result: isAddressEqual(to, OPTIMISM_USDC.address) ? reserves.usdc : reserves.susds,
    });
  };

  return createPublicClient({
    chain: optimism,
    transport: custom(
      {
        async request({ method, params }) {
          if (state.down) throw new Error("RPC down");
          if (method !== "eth_call") throw new Error(`Unexpected ${method}`);
          const { to, data } = params[0];
          if (!isAddressEqual(to, optimism.contracts.multicall3.address)) return answer(to, data);
          const [calls] = decodeFunctionData({ abi: multicall3Abi, data }).args as unknown as [
            { target: Address; callData: `0x${string}` }[],
          ];
          return encodeFunctionResult({
            abi: multicall3Abi,
            functionName: "aggregate3",
            result: calls.map((c) => {
              try {
                return { success: true, returnData: answer(c.target, c.callData) };
              } catch {
                return { success: false, returnData: "0x" as const };
              }
            }),
          });
        },
      },
      { retryCount: 0 },
    ),
  }) as PublicClient;
}

const FULL_POOL: PoolState = { usdc: usdc("5000"), susds: susds("4400") };

describe("full sUSDS rate", () => {
  const rateClient = (chain: typeof mainnet | typeof base, expectedTo: Address, result: bigint | "down") =>
    createPublicClient({
      chain,
      transport: custom(
        {
          async request({ params }) {
            if (result === "down") throw new Error("RPC down");
            expect(isAddressEqual(params[0].to, expectedTo)).toBe(true);
            return `0x${result.toString(16).padStart(64, "0")}`;
          },
        },
        { retryCount: 0 },
      ),
    }) as PublicClient;
  const vault = SKY_MAINNET_TOKENS.sUSDS.address;
  const basePsm3 = getPsm3Address(base.id);

  it("comes from Ethereum, and from Base when Ethereum does not answer", async () => {
    expect(await fetchFullSusdsRate(rateClient(mainnet, vault, RATE), rateClient(base, basePsm3, "down"))).toBe(RATE);
    expect(
      await fetchFullSusdsRate(rateClient(mainnet, vault, "down"), rateClient(base, basePsm3, 111n * 10n ** 16n)),
    ).toBe(111n * 10n ** 16n);
  });

  it("fails rather than guess when neither answers, or the rate makes no sense", async () => {
    const down = rateClient(base, basePsm3, "down");
    await expect(fetchFullSusdsRate(rateClient(mainnet, vault, "down"), down)).rejects.toThrow();
    await expect(fetchFullSusdsRate(rateClient(mainnet, vault, 0n), down)).rejects.toThrow("Unexpected sUSDS rate");
  });
});

describe("rate math", () => {
  it("converts both ways at the full rate", () => {
    expect(getFullRateOut("sellSUSDS", susds("1000"), RATE)).toBe(1120318239n);
    expect(formatTokenAmount(getFullRateOut("buySUSDS", usdc("1120.318239"), RATE), 18, 4)).toBe("999.9999");
  });

  it("refuses a gap over 1%, not one of exactly 1%", () => {
    const full = getFullRateOut("sellSUSDS", susds("1000"), 10n ** 18n);
    expect(isNearFullRate("sellSUSDS", susds("1000"), (full * 99n) / 100n, 10n ** 18n)).toBe(true);
    expect(isNearFullRate("sellSUSDS", susds("1000"), (full * 99n) / 100n - 1n, 10n ** 18n)).toBe(false);
    expect(isNearFullRate("sellSUSDS", susds("1000"), full + 5n, 10n ** 18n)).toBe(true);
    expect(isNearFullRate("sellSUSDS", 1n, 0n, 10n ** 18n)).toBe(false);
  });

  it("measures the gap in basis points, negative when better than the full rate", () => {
    const full = getFullRateOut("sellSUSDS", susds("1000"), RATE);
    expect(getRateGapBps("sellSUSDS", susds("1000"), (full * 9_975n) / 10_000n, RATE)).toBeCloseTo(25, 1);
    expect(getRateGapBps("sellSUSDS", susds("1000"), (full * 10_010n) / 10_000n, RATE)).toBeCloseTo(-10, 1);
  });

  it("asks for at least 0.2% under the quote", () => {
    expect(getMinReceived(1_000_000n)).toBe(998_000n);
  });

  it("puts the price limit 5% past the full rate, on the side the swap moves to", () => {
    const toPrice = (sqrt: bigint) => Number((sqrt * sqrt * 10n ** 6n) >> 192n) / 1e6 / 1e12;
    const fair = 1 / 1.1203182;
    expect(toPrice(getSqrtPriceAtRate(RATE))).toBeCloseTo(fair, 5);
    expect(toPrice(getPriceLimit("buySUSDS", RATE))).toBeCloseTo(fair * 0.95, 5);
    expect(toPrice(getPriceLimit("sellSUSDS", RATE))).toBeCloseTo(fair * 1.05, 5);
  });
});

describe("pool status", () => {
  it("is not available while the pool is missing, has no price, or is empty", async () => {
    for (const state of [{ pool: zeroAddress }, { ...FULL_POOL, sqrtPriceX96: 0n }, {}, { usdc: 5n, susds: 5n }]) {
      expect(await fetchSusdsPoolStatus(poolClient(state), RATE)).toEqual({ available: false });
    }
  });

  it("fails, instead of saying 'not available', when the reads fail", async () => {
    await expect(fetchSusdsPoolStatus(poolClient({ ...FULL_POOL, down: true }), RATE)).rejects.toThrow();
  });

  it("finds the largest order each way, never above what still gets a good price", async () => {
    const status = await fetchSusdsPoolStatus(poolClient(FULL_POOL), RATE);
    if (!status.available) throw new Error("Expected an available pool");
    const { buySUSDS, sellSUSDS } = status.maxAmountIn;

    // The pool takes orders until a whole side is paid out, at its 0.1% cost. Beyond that it fills them in part.
    const buyLimit = (getFullRateOut("sellSUSDS", susds("4400"), RATE) * 1000n) / 999n;
    expect(buySUSDS).toBeLessThanOrEqual(buyLimit);
    expect(buySUSDS).toBeGreaterThan(buyLimit - usdc("2"));
    const sellLimit = (getFullRateOut("buySUSDS", usdc("5000"), RATE) * 1000n) / 999n;
    expect(sellSUSDS).toBeLessThanOrEqual(sellLimit);
    expect(sellSUSDS).toBeGreaterThan(sellLimit - susds("2"));
    // Whole cents, so the amount shown is the amount used.
    expect(buySUSDS % 10n ** 4n).toBe(0n);
    expect(sellSUSDS % 10n ** 16n).toBe(0n);
  });

  it("keeps the other direction open when one side ran out", async () => {
    const noSusds = await fetchSusdsPoolStatus(poolClient({ usdc: usdc("5000") }), RATE);
    expect(noSusds).toMatchObject({ available: true, maxAmountIn: { buySUSDS: 0n } });
    const noUsdc = await fetchSusdsPoolStatus(poolClient({ susds: susds("4400") }), RATE);
    expect(noUsdc).toMatchObject({ available: true, maxAmountIn: { sellSUSDS: 0n } });
  });

  it("treats a side worth under a dollar as empty, counting sUSDS at its full rate", async () => {
    // 1.05 USDC takes about 0.94 sUSDS, which is still worth more than a dollar.
    const overDollar = await fetchSusdsPoolStatus(poolClient({ usdc: usdc("1.05") }), RATE);
    expect(overDollar).toEqual({ available: true, maxAmountIn: { buySUSDS: 0n, sellSUSDS: susds("0.93") } });
    expect(await fetchSusdsPoolStatus(poolClient({ usdc: usdc("0.95") }), RATE)).toEqual({ available: false });
  });

  it("closes a direction whose price is already past the limit, without asking the quoter", async () => {
    const status = await fetchSusdsPoolStatus(
      poolClient({ ...FULL_POOL, sqrtPriceX96: getPriceLimit("buySUSDS", RATE) }),
      RATE,
    );
    expect(status).toMatchObject({ available: true, maxAmountIn: { buySUSDS: 0n } });
  });
});

describe("pool quote", () => {
  it.each([
    ["buySUSDS", usdc("1000")],
    ["sellSUSDS", susds("1000")],
  ] as const)("offers a %s the pool can fill", async (direction, amountIn) => {
    const quote = await fetchSusdsPoolQuote(poolClient(FULL_POOL), direction, amountIn, RATE);
    if (quote.type !== "ok") throw new Error(`Expected a quote, got ${quote.type}`);
    expect(quote.priceImpactBps).toBeCloseTo(10, 1);
    expect(quote.minAmountOut).toBe(getMinReceived(quote.amountOut));
    expect(quote.minAmountOut).toBeLessThan(quote.amountOut);
  });

  it.each([
    ["buySUSDS", usdc("8000")],
    ["sellSUSDS", susds("8000")],
  ] as const)(
    "refuses a %s the pool can only partly fill, with a largest amount that works",
    async (direction, amountIn) => {
      const client = poolClient(FULL_POOL);
      const quote = await fetchSusdsPoolQuote(client, direction, amountIn, RATE);
      if (quote.type !== "tooLarge") throw new Error(`Expected a refusal, got ${quote.type}`);
      expect(quote.maxAmountIn).toBeLessThan(amountIn);
      expect((await fetchSusdsPoolQuote(client, direction, quote.maxAmountIn, RATE)).type).toBe("ok");
    },
  );

  it("refuses a partial fill even when the part paid is within 1% of the full rate", async () => {
    // 0.5% more than the pool can take: it would quietly leave that part unspent.
    const amountIn = (getFullRateOut("sellSUSDS", susds("4400"), RATE) * 1006n) / 1000n;
    const quote = await fetchSusdsPoolQuote(poolClient(FULL_POOL), "buySUSDS", amountIn, RATE);
    expect(quote.type).toBe("tooLarge");
  });

  it("refuses a full fill more than 1% under the full rate", async () => {
    const client = poolClient({ ...FULL_POOL, costBps: 101n });
    expect((await fetchSusdsPoolQuote(client, "buySUSDS", usdc("100"), RATE)).type).toBe("tooLarge");
  });

  it("calls an order that rounds to nothing too small, not too large", async () => {
    expect((await fetchSusdsPoolQuote(poolClient(FULL_POOL), "sellSUSDS", 10n ** 11n, RATE)).type).toBe("tooSmall");
  });

  it("refuses everything once the pool is gone", async () => {
    const quote = await fetchSusdsPoolQuote(poolClient({ pool: zeroAddress }), "buySUSDS", usdc("1"), RATE);
    expect(quote).toMatchObject({ type: "tooLarge", maxAmountIn: 0n });
  });
});

describe("swap transaction", () => {
  it.each(["buySUSDS", "sellSUSDS"] as const)("%s sends the quoted order to the router", (direction) => {
    const receiver: Address = "0x00000000000000000000000000000000000000AA";
    const order: SusdsPoolOrder = {
      type: "ok",
      direction,
      amountIn: 1000n,
      amountOut: 900n,
      minAmountOut: 898n,
      priceImpactBps: 1,
      sqrtPriceLimitX96: getPriceLimit(direction, RATE),
    };
    const swap = buildSusdsPoolSwapExecution(order, receiver);
    const { tokenIn, tokenOut } = getSwapTokens(direction);
    expect(swap).toMatchObject({ to: UNISWAP_V3_SWAP_ROUTER_02, value: 0n, chainId: optimism.id });
    const { args } = decodeFunctionData({ abi: SWAP_ROUTER_02_ABI, data: swap.data });
    expect(args[0]).toMatchObject({ fee: 500, recipient: receiver, amountIn: 1000n, amountOutMinimum: 898n });
    expect(isAddressEqual(args[0].tokenIn, tokenIn.address)).toBe(true);
    expect(isAddressEqual(args[0].tokenOut, tokenOut.address)).toBe(true);
    expect(args[0].sqrtPriceLimitX96).toBe(order.sqrtPriceLimitX96);
  });

  it("reads the direction from the token paid", () => {
    expect(getSwapDirection(OPTIMISM_USDC.address)).toBe("buySUSDS");
    expect(getSwapDirection(OPTIMISM_SUSDS.address)).toBe("sellSUSDS");
  });

  it("uses Optimism's USDC and sUSDS, in the pool's order", () => {
    expect(OPTIMISM_USDC.address).toBe(TOKENS_BY_CHAIN[optimism.id].USDC);
    expect(BigInt(OPTIMISM_USDC.address)).toBeLessThan(BigInt(OPTIMISM_SUSDS.address));
  });
});

describe("display", () => {
  it("rounds amounts down and groups thousands", () => {
    expect(formatTokenAmount(usdc("4979.999"), 6)).toBe("4,979.99");
    expect(formatTokenAmount(usdc("1234567"), 6)).toBe("1,234,567");
    expect(formatTokenAmount(usdc("12.5"), 6)).toBe("12.50");
  });

  it("shows the price impact as a percentage", () => {
    expect(formatPriceImpact(-3)).toBe("0%");
    expect(formatPriceImpact(0.4)).toBe("<0.01%");
    expect(formatPriceImpact(12.3)).toBe("0.12%");
  });
});
