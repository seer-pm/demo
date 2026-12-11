import { SUPPORTED_CHAINS, sepolia } from "@/lib/chains";
import { type LiveFeed, buildFeed } from "@/lib/live-feed";
import { MARKETS_MAP_MIN_LIQUIDITY } from "@/lib/markets-map";
import type { SupportedChain } from "@seer-pm/sdk";
import { CORS_HEADERS } from "./utils/common";
import { searchAllMarkets } from "./utils/markets";

/** The Live pane's "For you" tab, from the markets the home charts */
const MAX_EVENTS = 150;
const MAX_LATEST = 30;

export default async () => {
  const chainIds =
    process.env.VITE_TESTNET_WEBSITE === "1"
      ? [sepolia.id]
      : (Object.keys(SUPPORTED_CHAINS)
          .filter((chain) => chain !== "31337")
          .map((chain) => Number(chain)) as SupportedChain[]);

  try {
    // Automated batches create many markets nobody funds; the chart's floor keeps the feed to markets with money
    const { markets } = await searchAllMarkets({ chainIds, minMaxLiquidity: MARKETS_MAP_MIN_LIQUIDITY });
    const now = Date.now();
    const { events, latest } = buildFeed(markets, now);
    const body: LiveFeed = {
      generatedAt: Math.floor(now / 1000),
      events: events.slice(0, MAX_EVENTS),
      latest: latest.slice(0, MAX_LATEST),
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
