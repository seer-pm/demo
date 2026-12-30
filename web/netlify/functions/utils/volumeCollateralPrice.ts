import type { Token } from "@seer-pm/sdk";
import type { Market } from "@seer-pm/sdk/market-types";
import { isRootMarket } from "./marketParentChain";
import type { CollateralPriceByMarketId } from "./netPrimaryCollateralSwapFlow";

/**
 * Primary-collateral price of one parent outcome token for volume (not P/L). Always 1/N, where N counts
 * the parent's outcomes without Invalid.
 *
 * A full set is worth 1. Invalid, the last token of every Generic market, pays only when the question
 * cannot be answered, so it is normally worth little and the other outcomes share the unit.
 */
export function volumePriceForParentOutcome(payoutNumerators: readonly bigint[]): number {
  const n = payoutNumerators.length - 1;
  return n > 0 ? 1 / n : 0;
}

/**
 * What one unit of `market`'s collateral token is worth in primary collateral, for volume.
 *
 * A root market is collateralised in primary: 1. The collateral of a conditional market is an outcome
 * token of its parent, worth its 1/N share of a full set, and a full set costs one unit of the parent's
 * own collateral. That one can be an outcome token too, so the shares multiply all the way to the root.
 *
 * `undefined` when the links do not lead to a root in primary collateral: an ancestor is missing from
 * `marketsById`, has no outcomes, is not the market that issued the token, or the links loop. Pricing only
 * the levels that are known would overstate the volume by the size of every level left out.
 */
export function volumePriceOfMarketCollateral(
  market: Market,
  marketsById: ReadonlyMap<string, Market>,
  primaryCollateral: Token,
): number | undefined {
  const seen = new Set<string>();
  let price = 1;
  let current = market;

  while (!isRootMarket(current)) {
    seen.add(current.id.toLowerCase());
    const collateral = current.collateralToken.toLowerCase();
    const parent = marketsById.get(current.parentMarket.id.toLowerCase());
    if (!parent || seen.has(parent.id.toLowerCase())) return undefined;
    if (!parent.wrappedTokens.some((token) => token.toLowerCase() === collateral)) return undefined;
    price *= volumePriceForParentOutcome(parent.payoutNumerators);
    current = parent;
  }

  const rootIsPrimary = current.collateralToken.toLowerCase() === primaryCollateral.address.toLowerCase();
  return rootIsPrimary && price > 0 ? price : undefined;
}

/**
 * `volumePriceOfMarketCollateral` for every market in `markets`, keyed by market id (what a mapped swap
 * carries). `markets` has to include the ancestors.
 *
 * A market with an unknown price has no entry: its swaps still count the market as traded and add
 * nothing to the volume.
 */
export function collateralPricesByMarketId(markets: Market[], primaryCollateral: Token): CollateralPriceByMarketId {
  const marketsById = new Map(markets.map((market) => [market.id.toLowerCase(), market]));
  const prices: CollateralPriceByMarketId = new Map();
  const unpriced: string[] = [];

  for (const [id, market] of marketsById) {
    const price = volumePriceOfMarketCollateral(market, marketsById, primaryCollateral);
    if (price !== undefined) {
      prices.set(id, price);
    } else if (!isRootMarket(market)) {
      unpriced.push(id);
    }
  }

  if (unpriced.length > 0) {
    console.warn("portfolio-pl: conditional markets without a volume price", unpriced);
  }
  return prices;
}
