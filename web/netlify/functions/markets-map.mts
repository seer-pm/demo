import { SUPPORTED_CHAINS, sepolia } from "@/lib/chains";
import { MARKETS_MAP_MIN_LIQUIDITY, toMarketsMapPoint } from "@/lib/markets-map";
import type { MarketsMap } from "@/types/markets-map";
import type { SupportedChain } from "@seer-pm/sdk";
import { CORS_HEADERS } from "./utils/common";
import { searchAllMarkets, searchMarkets } from "./utils/markets";

/** The home's "Every market on one chart" */
export default async () => {
  const chainIds =
    process.env.VITE_TESTNET_WEBSITE === "1"
      ? [sepolia.id]
      : (Object.keys(SUPPORTED_CHAINS)
          .filter((chain) => chain !== "31337")
          .map((chain) => Number(chain)) as SupportedChain[]);

  try {
    const [{ markets }, counts] = await Promise.all([
      searchAllMarkets({ chainIds, minMaxLiquidity: MARKETS_MAP_MIN_LIQUIDITY }),
      // The tally beside the chart counts every market, charted or not
      Promise.all(chainIds.map((chainId) => searchMarkets({ chainIds: [chainId], limit: 1, page: 1 }))),
    ]);

    const body: MarketsMap = {
      minMaxLiquidity: MARKETS_MAP_MIN_LIQUIDITY,
      byChain: Object.fromEntries(chainIds.map((chainId, i) => [chainId, counts[i].count])),
      markets: markets.map(toMarketsMapPoint),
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
