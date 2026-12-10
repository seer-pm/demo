import { SEER_APPS } from "@/lib/apps";
import { SUPPORTED_CHAINS, sepolia } from "@/lib/chains";
import type { MarketsMap, MarketsMapApp, MarketsMapPoint } from "@/types/markets-map";
import type { SupportedChain } from "@seer-pm/sdk";
import { getMarketStatus, isInvalidOutcome } from "@seer-pm/sdk/market";
import type { Market } from "@seer-pm/sdk/market-types";
import { CORS_HEADERS } from "./utils/common";
import { searchAllMarkets, searchMarkets } from "./utils/markets";

/**
 * The home's "Every market on one chart". A market whose pools never held this much is noise on a
 * money axis, and drawing all of them would ship every market Seer holds to each visitor.
 */
const MIN_MAX_LIQUIDITY = 100;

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

function toPoint(market: Market): MarketsMapPoint {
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

export default async () => {
  const chainIds =
    process.env.VITE_TESTNET_WEBSITE === "1"
      ? [sepolia.id]
      : (Object.keys(SUPPORTED_CHAINS)
          .filter((chain) => chain !== "31337")
          .map((chain) => Number(chain)) as SupportedChain[]);

  try {
    const [{ markets }, counts] = await Promise.all([
      searchAllMarkets({ chainIds, minMaxLiquidity: MIN_MAX_LIQUIDITY }),
      // The tally beside the chart counts every market, charted or not
      Promise.all(chainIds.map((chainId) => searchMarkets({ chainIds: [chainId], limit: 1, page: 1 }))),
    ]);

    const body: MarketsMap = {
      minMaxLiquidity: MIN_MAX_LIQUIDITY,
      byChain: Object.fromEntries(chainIds.map((chainId, i) => [chainId, counts[i].count])),
      markets: markets.map(toPoint),
    };

    return new Response(JSON.stringify(body), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=300",
        "Netlify-CDN-Cache-Control": "public, durable, max-age=600, stale-while-revalidate=3600",
        ...CORS_HEADERS,
      },
    });
  } catch (e) {
    console.log(e);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...CORS_HEADERS },
    });
  }
};
