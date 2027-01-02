import type { Address } from "viem";
import { formatUnits } from "viem";
import { decimalToFraction, encodeSqrtRatioX96, sqrtPriceX96ToPrice } from "./liquidity-utils";
import { isTwoStringsEqual } from "./quote-utils";
import { getSqrtRatioAtTick } from "./tick-math";

export type PoolVolumeInfo = {
  liquidity: bigint;
  tickSpacing: number;
  /** The pool's exact price. Without it, the price is the one at `tick`, up to 0.01% lower. */
  sqrtPriceX96?: bigint;
  tick: number;
  token0: Address;
  token1: Address;
};

export type PoolTick = {
  liquidityNet: string;
  tickIdx: string;
};

/** An outcome's price never gets to 0 or 1 in a pool, and the volume up to either has no value. */
export const MIN_OUTCOME_POOL_PRICE = 0.001;
export const MAX_OUTCOME_POOL_PRICE = 1 - MIN_OUTCOME_POOL_PRICE;

/** Holds a target price to what a pool can reach, without turning back from a price already past that. */
export function clampOutcomePoolPrice(targetPrice: number, currentPrice: number): number {
  if (targetPrice < MIN_OUTCOME_POOL_PRICE) return Math.min(MIN_OUTCOME_POOL_PRICE, currentPrice);
  if (targetPrice > MAX_OUTCOME_POOL_PRICE) return Math.max(MAX_OUTCOME_POOL_PRICE, currentPrice);
  return targetPrice;
}

function getVolumeWithinRange(
  currentSqrtPriceX96: bigint,
  targetSqrtPriceX96: bigint,
  liquidity: bigint,
  isOutcomeToken0: boolean,
  swapType: "buy" | "sell",
): number {
  if (swapType === "buy") {
    if (isOutcomeToken0) {
      const amount0 =
        (liquidity * (1n << 96n) * (targetSqrtPriceX96 - currentSqrtPriceX96)) /
        (targetSqrtPriceX96 * currentSqrtPriceX96);
      return Number(formatUnits(amount0, 18));
    }
    const amount1 = (liquidity * (currentSqrtPriceX96 - targetSqrtPriceX96)) / (1n << 96n);
    return Number(formatUnits(amount1, 18));
  }
  if (isOutcomeToken0) {
    const amount0 =
      (liquidity * (1n << 96n) * (currentSqrtPriceX96 - targetSqrtPriceX96)) /
      (targetSqrtPriceX96 * currentSqrtPriceX96);
    return Number(formatUnits(amount0, 18));
  }
  const amount1 = (liquidity * (targetSqrtPriceX96 - currentSqrtPriceX96)) / (1n << 96n);
  return Number(formatUnits(amount1, 18));
}

export function getVolumeUntilPrice(
  pool: PoolVolumeInfo,
  ticks: PoolTick[],
  targetPrice: number,
  outcome: Address,
  swapType: "buy" | "sell",
): number {
  const isOutcomeToken0 = isTwoStringsEqual(pool.token0, outcome);
  let currentSqrtPriceX96 = pool.sqrtPriceX96 ?? getSqrtRatioAtTick(pool.tick);
  const [num, den] = decimalToFraction(isOutcomeToken0 ? targetPrice : 1 / targetPrice);
  const targetSqrtPriceX96 = encodeSqrtRatioX96(num, den);

  const movingUp = (isOutcomeToken0 && swapType === "buy") || (!isOutcomeToken0 && swapType === "sell");
  if (movingUp && targetSqrtPriceX96 <= currentSqrtPriceX96) return 0;
  if (!movingUp && targetSqrtPriceX96 >= currentSqrtPriceX96) return 0;

  let relevantTicks: PoolTick[];
  if (movingUp) {
    relevantTicks = ticks
      .filter((tick) => Number(tick.tickIdx) > pool.tick)
      .sort((a, b) => Number(a.tickIdx) - Number(b.tickIdx));
  } else {
    // The pool's liquidity already counts the tick it is on, so going down crosses that one too
    relevantTicks = ticks
      .filter((tick) => Number(tick.tickIdx) <= pool.tick)
      .sort((a, b) => Number(b.tickIdx) - Number(a.tickIdx));
  }

  let volume = 0;
  let liquidity = pool.liquidity;
  let reachedTarget = false;

  for (let i = 0; i < relevantTicks.length; i++) {
    const tick = Number(relevantTicks[i].tickIdx);
    const sqrtAtTick = getSqrtRatioAtTick(tick);

    let targetWithinRange = false;
    if (movingUp) {
      targetWithinRange = targetSqrtPriceX96 <= sqrtAtTick;
    } else {
      targetWithinRange = targetSqrtPriceX96 >= sqrtAtTick;
    }

    if (targetWithinRange) {
      volume += getVolumeWithinRange(currentSqrtPriceX96, targetSqrtPriceX96, liquidity, isOutcomeToken0, swapType);
      reachedTarget = true;
      break;
    }

    volume += getVolumeWithinRange(currentSqrtPriceX96, sqrtAtTick, liquidity, isOutcomeToken0, swapType);
    currentSqrtPriceX96 = sqrtAtTick;
    liquidity += BigInt(relevantTicks[i].liquidityNet) * (movingUp ? 1n : -1n);
  }

  // Empty ticks, or target beyond the last initialized tick: remaining segment with current liquidity.
  if (!reachedTarget) {
    if (
      (movingUp && targetSqrtPriceX96 > currentSqrtPriceX96) ||
      (!movingUp && targetSqrtPriceX96 < currentSqrtPriceX96)
    ) {
      volume += getVolumeWithinRange(currentSqrtPriceX96, targetSqrtPriceX96, liquidity, isOutcomeToken0, swapType);
    }
  }

  return volume;
}

/**
 * The outcome's price after trading `targetVolume` of it: the first one that trades that much, since past the
 * end of the liquidity every price does. Undefined when the pool does not hold that volume.
 */
export function getPriceFromVolume(
  pool: PoolVolumeInfo,
  ticks: PoolTick[],
  targetVolume: number,
  outcome: Address,
  swapType: "buy" | "sell",
): number | undefined {
  const isOutcomeToken0 = isTwoStringsEqual(pool.token0, outcome);
  const sqrtPriceX96 = pool.sqrtPriceX96 ?? getSqrtRatioAtTick(pool.tick);
  const currentPrice = Number(sqrtPriceX96ToPrice(sqrtPriceX96, 18, true)[isOutcomeToken0 ? 0 : 1]);

  if (targetVolume <= 0) {
    return currentPrice;
  }

  // Search only on the side of the book the trade moves price toward.
  const low = swapType === "buy" ? currentPrice : MIN_OUTCOME_POOL_PRICE;
  const high = swapType === "buy" ? 1 : currentPrice;
  if (low >= high) {
    return currentPrice;
  }

  // Insufficient depth: hide rather than report the hard cap (e.g. 1.000). The volume at the solution cannot tell,
  // because prices round to a fraction and miss a small target by more than its own size.
  const depth = getVolumeUntilPrice(pool, ticks, swapType === "buy" ? high : low, outcome, swapType);
  if (depth * (1 + 1e-6) < targetVolume) {
    return undefined;
  }

  const volume = Math.min(targetVolume, depth);
  let searchLow = low;
  let searchHigh = high;
  let mid = currentPrice;

  // Each step halves the range, and past 40 it is finer than any price shown
  for (let i = 0; i < 40; i++) {
    mid = (searchLow + searchHigh) / 2;
    const vol = getVolumeUntilPrice(pool, ticks, mid, outcome, swapType);

    if (swapType === "buy") {
      if (vol < volume) searchLow = mid;
      else searchHigh = mid;
    } else {
      if (vol < volume) searchHigh = mid;
      else searchLow = mid;
    }
  }

  return mid;
}
