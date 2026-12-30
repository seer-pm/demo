import { parseUnits } from "viem";
import type { Address } from "viem";
import { getActivePrimaryCollateral } from "./collateral";
import {
  getCurrentEstimateFromOdds,
  getPoolLegDirection,
  isEstimateReached,
  simulateEstimateFromPrices,
  targetOddsFromEstimate,
} from "./fill-to-estimate-math";
import { MarketTypes, getMarketType } from "./market";
import { getMarketEstimate, normalizeOdds } from "./market-odds";
import type { Market } from "./market-types";
import {
  type PoolTick,
  type PoolVolumeInfo,
  clampOutcomePoolPrice,
  getPriceFromVolume,
  getVolumeUntilPrice,
} from "./pool-volume";
import { isTwoStringsEqual } from "./quote-utils";
import type { Token } from "./tokens";

export type FillToEstimateLegKind = "split" | "sell" | "buy";

export interface FillToEstimateLeg {
  kind: FillToEstimateLegKind;
  outcomeIndex: number;
  amount: bigint;
}

export interface FillToEstimateLegEstimate {
  leg: FillToEstimateLeg;
  /** Collateral spent on split or buy legs. */
  estimatedSpend?: bigint;
  /** Collateral recovered from sell legs. */
  estimatedProceeds?: bigint;
}

export interface FillToEstimatePlan {
  targetEstimate: number;
  currentEstimate: number;
  achievableEstimate: number;
  /** Net collateral for the full target, whatever the budget. */
  idealNetSpend: bigint;
  /** Peak wallet use for the full target, whatever the budget (e.g. split lock). */
  idealPeakCollateralUse: bigint;
  /** Net collateral after scaling — what the user actually spends. */
  estimatedNetSpend: bigint;
  /** Peak wallet use after scaling. */
  estimatedPeakCollateralUse: bigint;
  /** Max collateral the user is willing to use from wallet. */
  userMaxCollateralToUse: bigint;
  /** True when max-use limit forces a smaller plan. */
  isBudgetConstrained: boolean;
  /** True when achievable estimate falls short of the target. */
  isTargetConstrained: boolean;
  isPartial: boolean;
  legs: FillToEstimateLeg[];
  legEstimates: FillToEstimateLegEstimate[];
  poolsTouched: number[];
  missingCollateralForInventory?: bigint;
  error?: string;
}

export interface FillToEstimateBalances {
  collateral: bigint;
  outcome0: bigint;
  outcome1: bigint;
}

export interface FillToEstimatePoolData {
  pool: PoolVolumeInfo;
  ticks: PoolTick[];
  outcomeAddress: Address;
}

export interface BuildFillToEstimatePlanParams {
  market: Market;
  targetEstimate: number;
  currentOdds: number[];
  balances: FillToEstimateBalances;
  /** Max collateral the user is willing to use from wallet (peak utilization). The balance caps it. */
  maxCollateralToUse?: bigint;
  pools: [FillToEstimatePoolData | undefined, FillToEstimatePoolData | undefined];
}

type FillToEstimatePools = BuildFillToEstimatePlanParams["pools"];

type DraftSwapLeg = {
  kind: "sell" | "buy";
  outcomeIndex: 0 | 1;
  volume: number;
  targetPrice: number;
};

const LEG_EXECUTION_ORDER: Record<FillToEstimateLegKind, number> = {
  split: 0,
  sell: 1,
  buy: 2,
};

function parseVolume(volume: number): bigint {
  if (volume <= 0 || !Number.isFinite(volume)) {
    return 0n;
  }
  return parseUnits(volume.toFixed(18), 18);
}

function getOutcomePrice(odds: number[], outcomeIndex: number): number {
  return odds[outcomeIndex] / 100;
}

function orderLegs(legs: FillToEstimateLeg[]): FillToEstimateLeg[] {
  return [...legs].sort((a, b) => LEG_EXECUTION_ORDER[a.kind] - LEG_EXECUTION_ORDER[b.kind]);
}

function buildDraftSwapLegs(
  market: Market,
  targetEstimate: number,
  currentOdds: number[],
  pools: FillToEstimatePools,
): { legs: DraftSwapLeg[]; targetPrices: [number, number]; error?: string } {
  const targetOddsResult = targetOddsFromEstimate(targetEstimate, market);
  if (!targetOddsResult.ok) {
    return { legs: [], targetPrices: [0, 0], error: targetOddsResult.reason };
  }

  const legs: DraftSwapLeg[] = [];
  const tradeableOutcomes: (0 | 1)[] = [0, 1];

  for (const outcomeIndex of tradeableOutcomes) {
    const pool = pools[outcomeIndex];
    if (!pool) {
      continue;
    }

    const currentPrice = getOutcomePrice(currentOdds, outcomeIndex);
    const targetPrice = clampOutcomePoolPrice(targetOddsResult.targetPrices[outcomeIndex], currentPrice);
    const direction = getPoolLegDirection(currentPrice, targetPrice);
    if (direction === "skip") {
      continue;
    }

    const volume = getVolumeUntilPrice(pool.pool, pool.ticks, targetPrice, pool.outcomeAddress, direction);
    if (volume <= 0) {
      continue;
    }

    legs.push({
      kind: direction,
      outcomeIndex,
      volume,
      targetPrice,
    });
  }

  return { legs, targetPrices: targetOddsResult.targetPrices };
}

function getInventoryCollateralCap(balances: FillToEstimateBalances, maxCollateralToUse?: bigint): bigint {
  if (maxCollateralToUse === undefined) {
    return balances.collateral;
  }
  return maxCollateralToUse < balances.collateral ? maxCollateralToUse : balances.collateral;
}

function appendInventoryLegs(
  draftLegs: DraftSwapLeg[],
  scale: number,
  balances: FillToEstimateBalances,
): FillToEstimateLeg[] {
  const legs: FillToEstimateLeg[] = [];
  for (const { kind, outcomeIndex, volume } of draftLegs) {
    const amount = parseVolume(volume * scale);
    if (amount <= 0n) continue;
    const held = outcomeIndex === 0 ? balances.outcome0 : balances.outcome1;
    if (kind === "sell" && amount > held) {
      legs.push({ kind: "split", outcomeIndex, amount: amount - held });
    }
    legs.push({ kind, outcomeIndex, amount });
  }
  return orderLegs(legs);
}

/**
 * What steps that run in order take from the wallet, from the collateral each one spends (negative when it
 * brings some back): the net of all of them, and the most that is out at any point.
 */
export function getCollateralDrawdown(spends: bigint[]): { net: bigint; peak: bigint } {
  let net = 0n;
  let peak = 0n;
  for (const spend of spends) {
    net += spend;
    if (net > peak) peak = net;
  }
  return { net, peak };
}

/** Collateral a swap moves along the pool's curve, before its fee. Without a pool, the volume at the current price. */
function estimateLegCollateral(
  leg: FillToEstimateLeg,
  currentOdds: number[],
  data: FillToEstimatePoolData | undefined,
): bigint {
  const volume = Number(leg.amount) / 1e18;
  if (data && leg.kind !== "split") {
    const { pool, ticks, outcomeAddress } = data;
    const priceAfter = getPriceFromVolume(pool, ticks, volume, outcomeAddress, leg.kind);
    if (priceAfter !== undefined) {
      const collateral = isTwoStringsEqual(pool.token0, outcomeAddress) ? pool.token1 : pool.token0;
      // Seen from the collateral, selling the outcome buys collateral until its own price rises to 1 / priceAfter
      const side = leg.kind === "sell" ? "buy" : "sell";
      return parseVolume(getVolumeUntilPrice(pool, ticks, 1 / priceAfter, collateral, side));
    }
  }
  return parseVolume(volume * getOutcomePrice(currentOdds, leg.outcomeIndex));
}

export function buildFillToEstimateLegEstimates(
  legs: FillToEstimateLeg[],
  currentOdds: number[],
  pools: FillToEstimatePools = [undefined, undefined],
): FillToEstimateLegEstimate[] {
  return orderLegs(legs).map((leg) => {
    if (leg.kind === "split") {
      return { leg, estimatedSpend: leg.amount };
    }
    const collateralAmount = estimateLegCollateral(leg, currentOdds, pools[leg.outcomeIndex]);
    return leg.kind === "sell"
      ? { leg, estimatedProceeds: collateralAmount }
      : { leg, estimatedSpend: collateralAmount };
  });
}

function estimateDrawdown(legEstimates: FillToEstimateLegEstimate[]): { net: bigint; peak: bigint } {
  const { net, peak } = getCollateralDrawdown(
    legEstimates.map(({ estimatedSpend = 0n, estimatedProceeds = 0n }) => estimatedSpend - estimatedProceeds),
  );
  return { net: net > 0n ? net : 0n, peak };
}

/** Peak wallet drawdown during split → sell → buy execution. The starting balance does not change it. */
export function estimatePeakCollateralUse(
  legs: FillToEstimateLeg[],
  currentOdds: number[],
  _startingBalance?: bigint,
): bigint {
  return estimateDrawdown(buildFillToEstimateLegEstimates(legs, currentOdds)).peak;
}

function getPoolsTouchedFromLegs(legs: FillToEstimateLeg[]): number[] {
  return [...new Set(legs.filter((leg) => leg.kind !== "split").map((leg) => leg.outcomeIndex))];
}

function simulateAchievableEstimate(
  market: Market,
  currentOdds: number[],
  legs: FillToEstimateLeg[],
  pools: FillToEstimatePools,
): number {
  const simulatedPrices: [number, number] = [getOutcomePrice(currentOdds, 0), getOutcomePrice(currentOdds, 1)];

  for (const leg of orderLegs(legs)) {
    if (leg.kind === "split") {
      continue;
    }

    const pool = pools[leg.outcomeIndex];
    if (!pool) {
      continue;
    }

    const volume = Number(leg.amount) / 1e18;
    if (volume <= 0) {
      continue;
    }

    const newPrice = getPriceFromVolume(pool.pool, pool.ticks, volume, pool.outcomeAddress, leg.kind);
    if (newPrice !== undefined) {
      simulatedPrices[leg.outcomeIndex] = newPrice;
    }
  }

  return simulateEstimateFromPrices(simulatedPrices, market);
}

export function getFillToEstimateCollateral(market: Market, fixedCollateral?: Token): Token {
  return fixedCollateral ?? getActivePrimaryCollateral(market.chainId);
}

export function isFillToEstimateEnabled(market: Market): boolean {
  return market.type === "Generic" && getMarketType(market) === MarketTypes.SCALAR;
}

export function buildFillToEstimatePlan(params: BuildFillToEstimatePlanParams): FillToEstimatePlan {
  const { market, targetEstimate, currentOdds, balances, pools, maxCollateralToUse } = params;

  const emptyPlan = (error: string): FillToEstimatePlan => ({
    targetEstimate,
    currentEstimate: 0,
    achievableEstimate: 0,
    idealNetSpend: 0n,
    idealPeakCollateralUse: 0n,
    estimatedNetSpend: 0n,
    estimatedPeakCollateralUse: 0n,
    userMaxCollateralToUse: maxCollateralToUse ?? 0n,
    isBudgetConstrained: false,
    isTargetConstrained: false,
    isPartial: false,
    legs: [],
    legEstimates: [],
    poolsTouched: [],
    error,
  });

  if (!isFillToEstimateEnabled(market)) {
    return emptyPlan("Fill-to-estimate is only available for Generic scalar markets");
  }

  const currentEstimate = getCurrentEstimateFromOdds(currentOdds, market);
  if (currentEstimate === null) {
    return emptyPlan("Current market estimate is unavailable");
  }

  if (isEstimateReached(currentEstimate, targetEstimate)) {
    return {
      targetEstimate,
      currentEstimate,
      achievableEstimate: currentEstimate,
      idealNetSpend: 0n,
      idealPeakCollateralUse: 0n,
      estimatedNetSpend: 0n,
      estimatedPeakCollateralUse: 0n,
      userMaxCollateralToUse: maxCollateralToUse ?? 0n,
      isBudgetConstrained: false,
      isTargetConstrained: false,
      isPartial: false,
      legs: [],
      legEstimates: [],
      poolsTouched: [],
    };
  }

  const { legs: draftLegs, error } = buildDraftSwapLegs(market, targetEstimate, currentOdds, pools);
  if (error) {
    return emptyPlan(error);
  }

  /** The same share of every swap, minting only for what the wallet does not hold. */
  const buildScaled = (scale: number) => {
    const legs = appendInventoryLegs(draftLegs, scale, balances);
    const legEstimates = buildFillToEstimateLegEstimates(legs, currentOdds, pools);
    return { legs, legEstimates, ...estimateDrawdown(legEstimates) };
  };
  const budget = getInventoryCollateralCap(balances, maxCollateralToUse);
  const ideal = buildScaled(1);
  const isScaled = ideal.peak > budget;
  let sized = ideal;
  if (isScaled) {
    // Along the curve a smaller sale gets a better price and a smaller buy pays one, so scaling the swaps in
    // proportion always fits the budget but leaves part of it unused. The largest scale that fits is above that.
    // The margin is for the rounding of prices.
    let low = (Number(budget) / Number(ideal.peak)) * (1 - 1e-6);
    sized = buildScaled(low);
    let high = sized.peak > 0n ? Math.min(1, (low * Number(budget)) / Number(sized.peak)) : 1;
    // What the sales bring back can pay for a scale many times the proportional one, so the search is geometric
    for (let i = 0; i < 14 && low > 0 && high / low > 1.01; i++) {
      const middle = Math.sqrt(low * high);
      const candidate = buildScaled(middle);
      if (candidate.peak <= budget) [low, sized] = [middle, candidate];
      else high = middle;
    }
  }
  const { legs, legEstimates } = sized;
  const minted = ideal.legs.reduce((total, leg) => (leg.kind === "split" ? total + leg.amount : total), 0n);
  const missingCollateralForInventory = minted > budget ? minted - budget : 0n;

  const achievableEstimate = simulateAchievableEstimate(market, currentOdds, legs, pools);
  const targetReached = isEstimateReached(achievableEstimate, targetEstimate);
  const isTargetConstrained = !targetReached || missingCollateralForInventory > 0n;
  const isBudgetConstrained = isScaled && !targetReached;

  return {
    targetEstimate,
    currentEstimate,
    achievableEstimate,
    idealNetSpend: ideal.net,
    idealPeakCollateralUse: ideal.peak,
    estimatedNetSpend: sized.net,
    estimatedPeakCollateralUse: sized.peak,
    userMaxCollateralToUse: maxCollateralToUse ?? ideal.peak,
    isBudgetConstrained,
    isTargetConstrained,
    isPartial: isBudgetConstrained || isTargetConstrained,
    legs,
    legEstimates,
    poolsTouched: getPoolsTouchedFromLegs(legs),
    missingCollateralForInventory: missingCollateralForInventory > 0n ? missingCollateralForInventory : undefined,
  };
}

export function getNormalizedTradeableOdds(currentOdds: number[]): number[] {
  return normalizeOdds([currentOdds[0] / 100, currentOdds[1] / 100]);
}

export function getEstimateFromNormalizedOdds(odds: number[], market: Market): number | null {
  const estimate = getMarketEstimate(odds, market);
  return typeof estimate === "number" ? estimate : null;
}
