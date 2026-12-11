import { SEER_APPS } from "@/lib/apps";
import type { MarketsMapApp, MarketsMapPoint } from "@/types/markets-map";
import { getMarketStatus, isInvalidOutcome } from "@seer-pm/sdk/market";
import type { Market } from "@seer-pm/sdk/market-types";

/**
 * "Every market on one chart" draws the markets whose pools ever held this much, in USD. One that never
 * did is noise on a money axis, and drawing every market would ship all of them to each visitor.
 */
export const MARKETS_MAP_MIN_LIQUIDITY = 100;

function appIds(app: (typeof SEER_APPS)[keyof typeof SEER_APPS]) {
  return new Set(app.markets.flatMap((m) => (m.marketId ? [m.marketId] : m.marketIds)).map((id) => id.toLowerCase()));
}

const DEEP = appIds(SEER_APPS.deepfund);
const OPPORTUNITY = appIds(SEER_APPS.opportunity);

/** An app's markets are its registered ones and their children (an Opportunity call's later levels) */
function appOf(market: Market): MarketsMapApp {
  if (market.type === "Futarchy") return "futarchy";
  const ids = [market.id.toLowerCase(), market.parentMarket.id.toLowerCase()];
  if (ids.some((id) => DEEP.has(id))) return "deep";
  if (ids.some((id) => OPPORTUNITY.has(id))) return "opportunity";
  return "seer";
}

function leadOf(market: Market): MarketsMapPoint["lead"] {
  let best: MarketsMapPoint["lead"] = null;
  market.odds.forEach((odds, i) => {
    if (odds === null || !Number.isFinite(odds) || isInvalidOutcome(market, i)) return;
    if (!best || odds > best.odds) best = { name: market.outcomes[i], odds };
  });
  return best;
}

/** A market as the "Every market on one chart" view draws it */
export function toMarketsMapPoint(market: Market): MarketsMapPoint {
  return {
    id: market.id,
    chainId: market.chainId,
    url: market.url ?? "",
    name: market.marketName,
    status: getMarketStatus(market),
    resolved: market.payoutReported,
    liquidityUSD: market.liquidityUSD,
    maxLiquidityUSD: market.maxLiquidity,
    volumeUSD: market.volumeUSD,
    opensAt: market.openingTs,
    createdAt: market.blockTimestamp ?? 0,
    app: appOf(market),
    lead: leadOf(market),
  };
}
