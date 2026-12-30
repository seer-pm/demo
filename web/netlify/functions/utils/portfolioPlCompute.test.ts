import type { SupportedChain, Token, TransactionData } from "@seer-pm/sdk";
import type { Market } from "@seer-pm/sdk/market-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { type Address, parseUnits, zeroAddress } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "./supabase";

/**
 * The whole compute, from a wallet's swaps to its per-period and per-market numbers, with every read
 * replaced. Two things only show at this level: periods whose windows start at the same moment, and a
 * conditional market whose ancestors the wallet's own tokens do not lead to.
 */

process.env.SUPABASE_PROJECT_URL ||= "http://supabase.test";
process.env.SUPABASE_API_KEY ||= "test-key";

const CHAIN = 100 as SupportedChain;
const PRIMARY = "0xaf204776c7245bf4147c2612bf6e5972ee483701" as Address;
const WALLET = "0x00000000000000000000000000000000000000ff" as Address;
const DAY = 86_400;
const NOW = 1_800_000_000;
const primaryCollateral = { address: PRIMARY, symbol: "sDAI", decimals: 18, chainId: CHAIN } as Token;

const id = (kind: string, n: number) => `0x${kind}${String(n).padStart(38, "0")}` as Address;

function market(no: number, tokens: number, parent?: Market): Market {
  return {
    id: id("aa", no),
    type: "Generic",
    chainId: CHAIN,
    marketName: `market ${no}`,
    outcomes: Array.from({ length: tokens }, (_, i) => `outcome ${i}`),
    collateralToken: parent?.wrappedTokens[0] ?? PRIMARY,
    wrappedTokens: Array.from({ length: tokens }, (_, i) => id("bb", no * 100 + i)),
    payoutNumerators: Array.from({ length: tokens }, () => 0n),
    payoutReported: false,
    parentMarket: { id: parent?.id ?? zeroAddress, payoutNumerators: parent?.payoutNumerators ?? [] },
    parentOutcome: 0n,
    questions: [{ opening_ts: 4_000_000_000, finalize_ts: 0 }],
    finalizeTs: 0,
  } as unknown as Market;
}

const flat = market(1, 3);
const root = market(2, 4);
const middle = market(3, 5, root);
const leaf = market(4, 3, middle);
const database = [flat, root, middle, leaf];

const world = { firstActivity: 0, swaps: [] as TransactionData[], mints: [] as TransactionData[] };

vi.mock("./markets", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markets")>()),
  searchAllMarkets: async ({ marketIds, tokens }: { marketIds?: string[]; tokens?: string[] }) => ({
    markets: database.filter((m) => marketIds?.includes(m.id) || m.wrappedTokens.some((t) => tokens?.includes(t))),
  }),
}));
vi.mock("./seerIndexerPortfolio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./seerIndexerPortfolio")>()),
  fetchAccountActivity: async () => ({ earliestTransferTimestamp: world.firstActivity }),
  // Holds the flat market and the leaf: splitting consumed the parent tokens, so none are left.
  fetchTokenBalances: async () =>
    new Map([
      [flat.wrappedTokens[0], parseUnits("20", 18)],
      [leaf.wrappedTokens[0], 0n],
    ]),
  fetchTokenBalancesAtEods: async () => new Map(),
  fetchMarketIdsFromAccountTransfers: async () => [],
  fetchRouterPrimaryCollateralTransfers: async () => [],
  fetchConditionalEventsForAccountWidened: async () => [],
}));
vi.mock("./marketLiquidityHolders", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./marketLiquidityHolders")>()),
  preloadWalletLiquidityLegs: async () => [],
}));
vi.mock("./portfolioPlLiquidity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./portfolioPlLiquidity")>()),
  liquidityLegsAt: () => [],
}));
vi.mock("./tokenDecimals", () => ({
  getTokenDecimalsList: (_chainId: SupportedChain, tokens: string[]) => tokens.map(() => 18),
  getTokenDecimals: (_chainId: SupportedChain, tokens: string[]) => Object.fromEntries(tokens.map((t) => [t, 18])),
}));
vi.mock("./onchainOutcomePrices", () => ({
  getCurrentOutcomePrices: async () => ({ [flat.wrappedTokens[0]]: 0.6 }),
}));
vi.mock("./dexPoolHourPrices", () => ({ getHistoryTokensPricesForPortfolio: async () => ({}) }));
vi.mock("./mappingsCache", () => ({ getMappingsCached: async () => ({}) }));
vi.mock("./transactions/fetchAccountDexEvents", () => ({
  fetchAccountDexEvents: async () => ({ swaps: world.swaps, mints: world.mints, burns: [] }),
}));

const { PORTFOLIO_PL_PERIODS, computePortfolioPlAllPeriods } = await import("./portfolioPlCompute");

/** `amount` of the market's collateral spent on its first outcome. */
function buy(target: Market, amount: string, timestamp: number): TransactionData {
  return {
    type: "swap",
    marketId: target.id,
    marketName: target.marketName,
    timestamp,
    blockNumber: 1,
    collateral: target.collateralToken,
    tokenIn: target.collateralToken,
    tokenOut: target.wrappedTokens[0],
    amountIn: parseUnits(amount, 18).toString(),
    amountOut: parseUnits("20", 18).toString(),
  } as TransactionData;
}

const compute = () =>
  computePortfolioPlAllPeriods({
    supabase: {} as SupabaseClient<Database>,
    account: WALLET,
    chainId: CHAIN,
    chainIdNum: CHAIN,
    endTime: NOW,
    collateralProfile: "default",
    primaryCollateral,
    withMarketBreakdown: true,
  });

describe("computePortfolioPlAllPeriods", () => {
  beforeEach(() => {
    world.swaps = [];
    world.mints = [];
  });

  // `all` starts the day before the first activity, so it meets `1d` on day one, `1w` six days later and
  // `1m` twenty-nine days later. The other rows are the days around the last of them.
  it.each([
    ["today", 0, "1d"],
    ["6 days ago", 6, "1w"],
    ["28 days ago", 28, null],
    ["29 days ago", 29, "1m"],
    ["30 days ago", 30, null],
  ])("counts each trade once for a wallet that started %s", async (_label, daysAgo, sharesStartWith) => {
    world.firstActivity = NOW - daysAgo * DAY;
    // Within today's UTC day, so every window holds it.
    world.swaps = [buy(flat, "10", NOW - 60)];
    world.mints = [
      {
        ...buy(flat, "0", NOW - 60),
        type: "lp",
        token0: PRIMARY,
        token1: flat.wrappedTokens[0],
        amount0: parseUnits("1.5", 18).toString(),
        amount1: "0",
      } as TransactionData,
    ];

    const result = await compute();
    const starts = result!.startTimeByPeriod;
    const shared = PORTFOLIO_PL_PERIODS.filter((p) => p !== "all" && starts[p] === starts.all);
    expect(shared).toEqual(sharesStartWith ? [sharesStartWith] : []);

    for (const period of PORTFOLIO_PL_PERIODS) {
      const snapshot = result!.byPeriod[period];
      expect(snapshot.volume).toBe(10);
      expect(snapshot.tradingCollateralNetOut).toBe(10);
      expect(snapshot.lpCollateralNetOut).toBe(1.5);
      expect(snapshot.capitalDeployed).toBe(10);
      // 20 tokens at 0.6, minus the 10 paid and the 1.5 put into the pool.
      expect(snapshot.pnl).toBeCloseTo(0.5, 10);

      const [bucket] = result!.byMarketPeriod![period].filter((b) => b.marketId === flat.id);
      expect(bucket).toMatchObject({ volume: 10, tradingCollateralNetOut: 10, lpCollateralNetOut: 1.5 });
      expect(bucket.pnl).toBeCloseTo(0.5, 10);
    }
  });

  it("values a trade two levels down through both parents, though the wallet holds neither", async () => {
    world.firstActivity = NOW - 90 * DAY;
    world.swaps = [buy(leaf, "40", NOW - 60), buy(flat, "10", NOW - 60)];

    const result = await compute();
    const { volumePriceForParentOutcome } = await import("./volumeCollateralPrice");
    const price =
      volumePriceForParentOutcome(root.payoutNumerators) * volumePriceForParentOutcome(middle.payoutNumerators);

    const [bucket] = result!.byMarketPeriod!.all.filter((b) => b.marketId === leaf.id);
    expect(bucket.volume).toBeCloseTo(40 * price, 10);
    expect(bucket.pnl).toBe(0);
    expect(result!.byPeriod.all.volume).toBeCloseTo(10 + 40 * price, 10);
    // The ancestors price the leaf; they are not markets this wallet traded.
    expect(result!.markets.map((m) => m.id).sort()).toEqual([flat.id, leaf.id]);
    expect(result!.byPeriod.all.marketCount).toBe(2);
  });
});
