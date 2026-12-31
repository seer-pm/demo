import {
  type FillToEstimatePoolData,
  buildFillToEstimateLegEstimates,
  buildFillToEstimatePlan,
  estimateFromOdds,
  getLiquidityPair,
  getPoolLegDirection,
  getPriceFromVolume,
  getVolumeUntilPrice,
  isFillToEstimateEnabled,
  targetOddsFromEstimate,
  tickToPrice,
} from "@seer-pm/sdk";
import { REALITY_TEMPLATE_SINGLE_SELECT, REALITY_TEMPLATE_UINT } from "@seer-pm/sdk";
import type { Market } from "@seer-pm/sdk";
import { getSqrtRatioAtTick } from "@seer-pm/sdk/tick-math";
import { Address, parseUnits, zeroAddress } from "viem";
import { describe, expect, it } from "vitest";

const createMinimalMarket = (overrides: Partial<Market> = {}): Market => ({
  id: zeroAddress,
  type: "Generic",
  marketName: "Test scalar",
  outcomes: ["DOWN", "UP", "Invalid"],
  collateralToken: "0x0000000000000000000000000000000000000001",
  collateralToken1: zeroAddress,
  collateralToken2: zeroAddress,
  wrappedTokens: [
    "0x00000000000000000000000000000000000000aa",
    "0x00000000000000000000000000000000000000bb",
    "0x00000000000000000000000000000000000000cc",
  ],
  parentMarket: {
    id: zeroAddress,
    conditionId: "0x0",
    payoutReported: false,
    payoutNumerators: [],
  },
  parentOutcome: 0n,
  parentCollectionId: "0x0",
  conditionId: "0x0",
  questionId: "0x0",
  templateId: BigInt(REALITY_TEMPLATE_UINT),
  questions: [],
  openingTs: 0,
  finalizeTs: 0,
  encodedQuestions: [],
  lowerBound: 0n,
  upperBound: 100n,
  payoutReported: false,
  payoutNumerators: [],
  chainId: 100,
  outcomesSupply: 0n,
  liquidityUSD: 0,
  openInterestUSD: 0,
  volumeUSD: 0,
  volumeNotionalUSD: 0,
  maxLiquidity: 0,
  incentive: 0,
  hasLiquidity: true,
  categories: ["misc"],
  poolBalance: [],
  odds: [50, 50, 0],
  url: "",
  verification: undefined,
  ...overrides,
});

function createScalarTestPools(market: Market): [FillToEstimatePoolData, FillToEstimatePoolData] {
  const liquidity = parseUnits("1000000", 18);
  const ticks = [
    { tickIdx: "600", liquidityNet: liquidity.toString() },
    { tickIdx: "-600", liquidityNet: (-liquidity).toString() },
  ];

  const makePool = (outcomeIndex: 0 | 1): FillToEstimatePoolData => {
    const pair = getLiquidityPair(market, outcomeIndex);
    return {
      pool: {
        liquidity,
        tickSpacing: 60,
        tick: 0,
        token0: pair.token0,
        token1: pair.token1,
      },
      ticks,
      outcomeAddress: market.wrappedTokens[outcomeIndex] as Address,
    };
  };

  return [makePool(0), makePool(1)];
}

describe("fill-to-estimate math", () => {
  const market = createMinimalMarket();

  it("round-trips target odds and estimate", () => {
    const targetEstimate = 42;
    const oddsResult = targetOddsFromEstimate(targetEstimate, market);
    expect(oddsResult.ok).toBe(true);
    if (!oddsResult.ok) {
      return;
    }

    const estimate = estimateFromOdds(oddsResult.odds0, oddsResult.odds1, market);
    expect(estimate).toBeCloseTo(targetEstimate, 5);
  });

  it("rejects target outside bounds", () => {
    const result = targetOddsFromEstimate(150, market);
    expect(result.ok).toBe(false);
  });

  it("selects buy/sell/skip leg direction", () => {
    expect(getPoolLegDirection(0.4, 0.6)).toBe("buy");
    expect(getPoolLegDirection(0.6, 0.4)).toBe("sell");
    expect(getPoolLegDirection(0.5, 0.5005)).toBe("skip");
  });
});

describe("fill-to-estimate plan", () => {
  const market = createMinimalMarket();

  it("enables only for Generic scalar markets", () => {
    expect(isFillToEstimateEnabled(market)).toBe(true);
    expect(isFillToEstimateEnabled({ ...market, type: "Futarchy" })).toBe(false);
    expect(
      isFillToEstimateEnabled({
        ...market,
        templateId: BigInt(REALITY_TEMPLATE_SINGLE_SELECT),
        lowerBound: 0n,
        upperBound: 0n,
      }),
    ).toBe(false);
  });

  it("returns no-op when target equals current estimate", () => {
    const plan = buildFillToEstimatePlan({
      market,
      targetEstimate: 50,
      currentOdds: [50, 50],
      balances: { collateral: 0n, outcome0: 0n, outcome1: 0n },
      pools: [undefined, undefined],
    });

    expect(plan.legs).toEqual([]);
    expect(plan.currentEstimate).toBe(50);
    expect(plan.achievableEstimate).toBe(50);
  });

  it("limits plan when max collateral to use is below ideal peak", () => {
    const pools = createScalarTestPools(market);
    const plan = buildFillToEstimatePlan({
      market,
      targetEstimate: 60,
      currentOdds: [50, 50],
      balances: { collateral: parseUnits("100", 18), outcome0: 0n, outcome1: 0n },
      maxCollateralToUse: parseUnits("3", 18),
      pools,
    });

    expect(plan.legs.length).toBeGreaterThan(0);
    expect(plan.userMaxCollateralToUse).toBe(parseUnits("3", 18));
    expect(plan.estimatedPeakCollateralUse).toBeLessThanOrEqual(parseUnits("3", 18));

    const unconstrained = buildFillToEstimatePlan({
      market,
      targetEstimate: 60,
      currentOdds: [50, 50],
      balances: { collateral: parseUnits("100", 18), outcome0: 0n, outcome1: 0n },
      pools,
    });
    expect(unconstrained.idealPeakCollateralUse).toBeGreaterThan(parseUnits("3", 18));
  });

  it("does not mark budget constrained when max collateral to use exceeds ideal peak use", () => {
    const plan = buildFillToEstimatePlan({
      market,
      targetEstimate: 9,
      currentOdds: [50, 50],
      balances: { collateral: parseUnits("10", 18), outcome0: 0n, outcome1: 0n },
      maxCollateralToUse: parseUnits("10", 18),
      pools: [undefined, undefined],
    });

    expect(plan.isBudgetConstrained).toBe(false);
    if (plan.idealPeakCollateralUse > 0n) {
      expect(plan.idealPeakCollateralUse).toBeLessThanOrEqual(parseUnits("10", 18));
    }
  });

  it("treats maxCollateralToUse 0n as zero budget, not unlimited", () => {
    const plan = buildFillToEstimatePlan({
      market,
      targetEstimate: 70,
      currentOdds: [30, 70],
      balances: { collateral: parseUnits("100", 18), outcome0: 0n, outcome1: 0n },
      maxCollateralToUse: 0n,
      pools: [undefined, undefined],
    });

    expect(plan.userMaxCollateralToUse).toBe(0n);
    expect(plan.estimatedPeakCollateralUse).toBeLessThanOrEqual(0n);
  });

  it("derives poolsTouched from returned legs", () => {
    const plan = buildFillToEstimatePlan({
      market,
      targetEstimate: 70,
      currentOdds: [30, 70],
      balances: { collateral: parseUnits("100", 18), outcome0: 0n, outcome1: 0n },
      maxCollateralToUse: parseUnits("3", 18),
      pools: [undefined, undefined],
    });

    const expectedPoolsTouched = [
      ...new Set(plan.legs.filter((leg) => leg.kind !== "split").map((leg) => leg.outcomeIndex)),
    ];
    expect(plan.poolsTouched).toEqual(expectedPoolsTouched);
  });

  it("estimates sell proceeds from current odds", () => {
    const estimates = buildFillToEstimateLegEstimates(
      [
        { kind: "split", outcomeIndex: 0, amount: parseUnits("10", 18) },
        { kind: "sell", outcomeIndex: 0, amount: parseUnits("10", 18) },
        { kind: "buy", outcomeIndex: 1, amount: parseUnits("5", 18) },
      ],
      [40, 60],
    );

    expect(estimates[0].estimatedSpend).toBe(parseUnits("10", 18));
    expect(estimates[1].estimatedProceeds).toBe(parseUnits("4", 18));
    expect(estimates[2].estimatedSpend).toBe(parseUnits("3", 18));
  });
});

describe("pool-volume", () => {
  const token0: Address = "0x00000000000000000000000000000000000000aa";
  const token1: Address = "0x00000000000000000000000000000000000000bb";

  it("returns current price when target volume is non-positive", () => {
    const pool = {
      liquidity: 10n ** 18n,
      tickSpacing: 60,
      tick: 0,
      token0,
      token1,
    };
    const currentPrice = Number(tickToPrice(0, 18, true)[0]);

    expect(getPriceFromVolume(pool, [], 0, token0, "buy")).toBe(currentPrice);
    expect(getPriceFromVolume(pool, [], -1, token0, "sell")).toBe(currentPrice);
  });

  it("with empty ticks and small buy volume, does not converge to 1", () => {
    // tick -8000 ≈ 0.449 outcome price (token0)
    const pool = {
      liquidity: 10n ** 20n,
      tickSpacing: 60,
      tick: -8000,
      token0,
      token1,
    };
    const currentPrice = Number(tickToPrice(-8000, 18, true)[0]);
    const volumeToSlightlyHigher = getVolumeUntilPrice(pool, [], currentPrice * 1.01, token0, "buy");
    expect(volumeToSlightlyHigher).toBeGreaterThan(0);

    const priceAfter = getPriceFromVolume(pool, [], volumeToSlightlyHigher * 0.1, token0, "buy");
    expect(priceAfter).toBeDefined();
    expect(priceAfter!).toBeGreaterThan(currentPrice);
    expect(priceAfter!).toBeLessThan(currentPrice * 1.01);
    expect(priceAfter!).toBeLessThan(0.5);
  });

  it("returns undefined when liquidity is zero (insufficient depth)", () => {
    const pool = {
      liquidity: 0n,
      tickSpacing: 60,
      tick: -8000,
      token0,
      token1,
    };
    expect(getPriceFromVolume(pool, [], 0.001, token0, "buy")).toBeUndefined();
  });

  it("crosses the tick the pool is on when the price goes down", () => {
    const liquidity = 10n ** 20n;
    // All the liquidity starts at the pool's own tick, so none of it is below
    const pool = { liquidity, tickSpacing: 60, tick: -8040, token0, token1 };
    const ticks = [
      { tickIdx: "-8040", liquidityNet: String(liquidity) },
      { tickIdx: "-6000", liquidityNet: String(-liquidity) },
    ];
    expect(getVolumeUntilPrice(pool, ticks, 0.1, token0, "sell")).toBe(0);
    expect(getVolumeUntilPrice(pool, ticks, 0.5, token0, "buy")).toBeGreaterThan(0);

    // Half way into the tick, what is left is L * (1 / sqrt(p at the tick) - 1 / sqrt(p now))
    const [atTick, atNextTick] = [getSqrtRatioAtTick(-8040), getSqrtRatioAtTick(-8039)];
    const sqrtPriceX96 = (atTick + atNextTick) / 2n;
    const inverse = (sqrt: bigint) => 2 ** 96 / Number(sqrt);
    expect(getVolumeUntilPrice({ ...pool, sqrtPriceX96 }, ticks, 0.1, token0, "sell")).toBeCloseTo(
      100 * (inverse(atTick) - inverse(sqrtPriceX96)),
      8,
    );
  });

  it("includes final segment when target is beyond the last initialized tick", () => {
    const pool = {
      liquidity: 10n ** 20n,
      tickSpacing: 60,
      tick: -8000,
      token0,
      token1,
    };
    // One tick above current; target price further above that tick.
    const ticks = [{ tickIdx: "-7900", liquidityNet: "0" }];
    const currentPrice = Number(tickToPrice(-8000, 18, true)[0]);
    const priceAtTick = Number(tickToPrice(-7900, 18, true)[0]);
    const targetBeyond = priceAtTick * 1.05;

    const volumeToTickOnly = getVolumeUntilPrice(pool, ticks, priceAtTick, token0, "buy");
    const volumeBeyond = getVolumeUntilPrice(pool, ticks, targetBeyond, token0, "buy");

    expect(volumeToTickOnly).toBeGreaterThan(0);
    expect(volumeBeyond).toBeGreaterThan(volumeToTickOnly);
    expect(currentPrice).toBeLessThan(priceAtTick);
  });
});
