import { routerAbi } from "@seer-pm/contracts-ts/router";
import {
  AmmTrade,
  type FillToEstimateLeg,
  type FillToEstimateLegTrade,
  type FillToEstimatePoolData,
  type Market,
  TradeType,
  buildFillToEstimateCalls7702,
  buildFillToEstimatePlan,
  executeFillToEstimate,
  getActivePrimaryCollateral,
  getPriceFromVolume,
  getVolumeUntilPrice,
  quoteFillToEstimateWithin,
  requoteWithinLimit,
} from "@seer-pm/sdk";
import {
  type Address,
  type Client,
  createClient,
  custom,
  decodeFunctionData,
  encodeFunctionResult,
  erc20Abi,
  multicall3Abi,
  zeroAddress,
} from "viem";
import { gnosis } from "viem/chains";
import { describe, expect, it } from "vitest";

const DOWN: Address = "0x00000000000000000000000000000000000000aa";
const UP: Address = "0x00000000000000000000000000000000000000bb";
const COLLATERAL: Address = "0x0000000000000000000000000000000000000001";
const ACCOUNT: Address = "0x00000000000000000000000000000000000000ff";
const ONE = 10n ** 18n;

const market = {
  id: zeroAddress,
  type: "Generic",
  chainId: 100,
  templateId: 1n,
  outcomes: ["DOWN", "UP", "Invalid"],
  questions: [{}],
  collateralToken: COLLATERAL,
  wrappedTokens: [DOWN, UP, "0x00000000000000000000000000000000000000cc"],
  parentMarket: { id: zeroAddress },
  lowerBound: 0n,
  upperBound: 100n * ONE,
} as unknown as Market;

/** Both outcomes at about 0.5, with the collateral as token0. */
const pool = (outcomeAddress: Address, liquidity = 100n): FillToEstimatePoolData => ({
  pool: { liquidity: liquidity * ONE, tickSpacing: 60, tick: 6932, token0: COLLATERAL, token1: outcomeAddress },
  ticks: [],
  outcomeAddress,
});

const plan = (targetEstimate: number, budget: bigint, held = 0n, upLiquidity = 100n) =>
  buildFillToEstimatePlan({
    market,
    targetEstimate,
    currentOdds: [50, 50],
    balances: { collateral: 10_000n * ONE, outcome0: held, outcome1: 0n },
    maxCollateralToUse: budget,
    pools: [pool(DOWN), pool(UP, upLiquidity)],
  });

function trade(kind: "sell" | "buy", amountIn: bigint, amountOut: bigint, slippageBps: number): AmmTrade {
  const token = { address: COLLATERAL, symbol: "T", decimals: 18, chainId: 100 };
  return new AmmTrade({
    client: undefined as never,
    chainId: 100,
    tradeType: kind === "buy" ? TradeType.EXACT_OUTPUT : TradeType.EXACT_INPUT,
    approveAddress: UP,
    tokenIn: token,
    tokenOut: token,
    amountIn,
    amountOut,
    slippageBps,
    tokenInLens: "",
    tokenOutLens: "",
    swapAmount: 0n,
    swapTx: { to: UP, data: "0x", value: 0n },
    recipient: ACCOUNT,
  });
}

/** Swaps at 0.5 with a 10% fee and 10% slippage, well apart from what the plan expects. */
const quoteLegs = async (legs: FillToEstimateLeg[]): Promise<FillToEstimateLegTrade[]> =>
  legs.flatMap((leg) => {
    if (leg.kind === "split") return [];
    const value =
      leg.kind === "sell"
        ? trade("sell", leg.amount, (leg.amount * 45n) / 100n, 1000)
        : trade("buy", (leg.amount * 80n) / 100n, leg.amount, 1000);
    return [{ kind: leg.kind, outcomeIndex: leg.outcomeIndex, trade: value }];
  });

describe("quoteFillToEstimateWithin", () => {
  it("keeps the worst case of the whole sequence within the limit", async () => {
    const limit = 5n * ONE;
    const quoted = await quoteFillToEstimateWithin(limit, (cap) => plan(80, cap), quoteLegs);

    let [net, peak] = [0n, 0n];
    for (const leg of quoted.plan.legs) {
      const legTrade = quoted.legTrades.find((item) => item.kind === leg.kind);
      net +=
        leg.kind === "split"
          ? leg.amount
          : leg.kind === "sell"
            ? -legTrade!.trade.minimumAmountOut()
            : legTrade!.trade.maximumAmountIn();
      if (net > peak) peak = net;
    }
    expect(quoted.plan.legs.map((leg) => leg.kind)).toEqual(["split", "sell", "buy"]);
    expect(peak).toBeLessThanOrEqual(limit);
    expect(peak).toBeGreaterThan((limit * 9n) / 10n);
    expect([quoted.maxNetSpend, quoted.maxPeakCollateralUse]).toEqual([net, peak]);
  });

  it("refuses an order that no size fits", async () => {
    const overpriced = async (): Promise<FillToEstimateLegTrade[]> => [
      { kind: "buy", outcomeIndex: 1, trade: trade("buy", 50n * ONE, ONE, 0) },
    ];
    const buyOnly = (cap: bigint) => {
      const result = plan(80, cap, 1_000n * ONE);
      return { ...result, legs: result.legs.filter((leg) => leg.kind === "buy") };
    };
    await expect(quoteFillToEstimateWithin(5n * ONE, buyOnly, overpriced)).rejects.toThrow(/over your limit/);
  });
});

describe("a plan cut to its budget", () => {
  it("sells what the wallet holds before minting, and uses the budget", () => {
    const cut = plan(80, 5n * ONE, 3n * ONE);
    const [split, sell] = cut.legs;
    expect(sell.amount - split.amount).toBe(3n * ONE);
    expect(cut.estimatedPeakCollateralUse).toBeLessThanOrEqual(5n * ONE);
    expect(cut.estimatedPeakCollateralUse).toBeGreaterThan((5n * ONE * 95n) / 100n);
  });
});

describe("a plan paid by its own sales", () => {
  it("spends what they bring back, not only the budget", () => {
    const cut = plan(95, ONE, 1_000n * ONE, 1_000n);
    const [sell, buy] = cut.legEstimates;
    expect(cut.legs.map((leg) => leg.kind)).toEqual(["sell", "buy"]);
    expect(cut.estimatedPeakCollateralUse).toBeLessThanOrEqual(ONE);
    expect(buy.estimatedSpend!).toBeGreaterThan(sell.estimatedProceeds!);
    expect(cut.estimatedPeakCollateralUse).toBeGreaterThan((ONE * 95n) / 100n);
  });
});

describe("requoteWithinLimit", () => {
  const reviewed: FillToEstimateLegTrade = { kind: "sell", outcomeIndex: 0, trade: trade("sell", ONE, 1000n, 100) };

  it("tightens the slippage so the reviewed minimum still holds", async () => {
    const quote = async (slippage: string) => trade("sell", ONE, 995n, Math.round(Number(slippage) * 100));
    const fresh = await requoteWithinLimit(reviewed, "1", quote);
    expect(fresh.trade.amountOut).toBe(995n);
    expect(fresh.trade.minimumAmountOut()).toBeGreaterThanOrEqual(990n);
  });

  it("refuses a price past the reviewed limit", async () => {
    const quote = async (slippage: string) => trade("sell", ONE, 989n, Math.round(Number(slippage) * 100));
    await expect(requoteWithinLimit(reviewed, "1", quote)).rejects.toThrow(/moved past/);
  });
});

const ALLOWANCE = encodeFunctionResult({
  abi: multicall3Abi,
  functionName: "aggregate3",
  result: [{ success: true, returnData: `0x${"f".repeat(64)}` }],
});

describe("executeFillToEstimate", () => {
  it("does not send the steps after a reverted one", async () => {
    const sent: string[] = [];
    const hash = `0x${"1".repeat(64)}` as const;
    const client = createClient({
      chain: gnosis,
      pollingInterval: 1,
      transport: custom({
        request: async ({ method }: { method: string }) => {
          if (method === "eth_chainId") return "0x64";
          if (method === "eth_sendTransaction") {
            sent.push(method);
            return hash;
          }
          if (method === "eth_blockNumber") return "0x2";
          if (method === "eth_call") return ALLOWANCE;
          if (method === "eth_getTransactionReceipt") {
            return { transactionHash: hash, blockNumber: "0x1", status: "0x0", logs: [], type: "0x0" };
          }
          return null;
        },
      }),
    }) as Client;
    const legs: FillToEstimateLeg[] = [
      { kind: "sell", outcomeIndex: 0, amount: ONE },
      { kind: "buy", outcomeIndex: 1, amount: ONE },
    ];
    const statuses: string[] = [];
    await expect(
      executeFillToEstimate(
        client,
        {
          plan: { ...plan(80, ONE), legs },
          market,
          account: ACCOUNT,
          collateralToken: COLLATERAL,
          legTrades: await quoteLegs(legs),
        },
        { onLegStatusChange: (index, status) => statuses.push(`${index} ${status}`) },
      ),
    ).rejects.toThrow("Transaction reverted");
    expect(sent.length).toBe(1);
    expect(statuses[statuses.length - 1]).toBe("0 failed");
  });
});

describe("buildFillToEstimateCalls7702", () => {
  it("mints a child market with the parent's token but calls the router with the base collateral", async () => {
    const child = { ...market, parentMarket: { id: ACCOUNT } } as unknown as Market;
    const legs: FillToEstimateLeg[] = [{ kind: "split", outcomeIndex: 0, amount: ONE }];
    const [approve, split] = await buildFillToEstimateCalls7702({
      plan: { ...plan(80, ONE), legs },
      market: child,
      account: ACCOUNT,
      collateralToken: COLLATERAL,
      legTrades: [],
    });
    expect(approve.to).toBe(COLLATERAL);
    expect(decodeFunctionData({ abi: erc20Abi, data: approve.data }).args?.[1]).toBe(ONE);
    const { functionName, args } = decodeFunctionData({ abi: routerAbi, data: split.data });
    expect(functionName).toBe("splitPosition");
    expect(String(args?.[0]).toLowerCase()).toBe(getActivePrimaryCollateral(100).address.toLowerCase());
  });
});

describe("pool prices at the ends", () => {
  it("stops at the price where the liquidity ends", () => {
    // The outcome is token0 at about 0.5, and all the liquidity goes at tick -9163, about 0.4
    const info = { liquidity: 100n * ONE, tickSpacing: 1, tick: -6932, token0: DOWN, token1: UP };
    const ticks = [{ tickIdx: "-9163", liquidityNet: String(100n * ONE) }];
    const depth = getVolumeUntilPrice(info, ticks, 0.25, DOWN, "sell");
    expect(getPriceFromVolume(info, ticks, depth, DOWN, "sell")).toBeCloseTo(0.4, 3);
    expect(getPriceFromVolume(info, ticks, depth / 2, DOWN, "sell")).toBeCloseTo(0.447, 2);
  });

  it("plans a trade to either bound of a scalar market", () => {
    for (const bound of [0, 100]) {
      const result = plan(bound, 10_000n * ONE);
      expect(result.error).toBeUndefined();
      expect(Math.abs(result.achievableEstimate - bound)).toBeLessThan(0.2);
    }
  });

  it("values a sale along the curve, below its size at the starting price", () => {
    const [sale] = plan(20, 1_000n * ONE, 1_000n * ONE).legEstimates.filter(({ leg }) => leg.kind === "buy");
    expect(sale.estimatedSpend!).toBeGreaterThan((sale.leg.amount * 55n) / 100n);
  });

  it("finds the price after a sale too small to move a rounded one", () => {
    const { pool: info, ticks } = pool(UP);
    expect(getPriceFromVolume(info, ticks, 1e-7, UP, "sell")).toBeCloseTo(0.5, 3);
    const depth = getVolumeUntilPrice(info, ticks, 0.001, UP, "sell");
    expect(getPriceFromVolume(info, ticks, depth, UP, "sell")).toBeCloseTo(0.001, 4);
    expect(getPriceFromVolume(info, ticks, depth * 1.01, UP, "sell")).toBeUndefined();
  });
});
