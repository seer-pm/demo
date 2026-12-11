import { MarketCard } from "@/components/Market/MarketCard";
import MarketsPagination from "@/components/Market/MarketsPagination";
import { MarketsTable } from "@/components/Market/MarketsTable";
import { MarketsToolbar } from "@/components/Market/MarketsToolbar";
import { MarketsMapChart } from "@/components/MarketsMapChart";
import useMarketsSearchParams, { type MarketsView } from "@/hooks/useMarketsSearchParams";
import { useSortAndFilterResults } from "@/hooks/useSortAndFilterResults";
import { MARKETS_MAP_MIN_LIQUIDITY, toMarketsMapPoint } from "@/lib/markets-map";
import { getAppUrl } from "@/lib/utils";
import {
  UseMarketsProps,
  getUseGraphMarketsKey,
  getUsePoolHourDataSetsKey,
  useGraphMarketsQueryFn,
  useMarkets,
} from "@seer-pm/react";
import type { FetchMarketParams, Market, PoolHourDatasSets } from "@seer-pm/sdk";
import { QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Address } from "viem";

async function fetchCharts(markets: Market[]): Promise<Record<Address, PoolHourDatasSets>> {
  const response = await fetch(
    `${getAppUrl()}/.netlify/functions/markets-charts?ids=${markets.map((m) => m.id).join(",")}`,
  );
  if (!response.ok) {
    console.log(`Failed to fetch charts: ${response.status} ${response.statusText}`);
    return {};
  }
  return await response.json();
}

async function preLoadMarkets(markets: Market[], queryClient: QueryClient) {
  if (markets.length > 0) {
    try {
      // Filter markets that don't have data in cache
      const marketsToFetch = markets.filter((market) => {
        const queryKey = getUsePoolHourDataSetsKey(market.chainId, market.id);
        const cachedData = queryClient.getQueryData(queryKey);
        return !cachedData;
      });

      // Only fetch if there are markets without cached data
      if (marketsToFetch.length > 0) {
        const chartsData = await fetchCharts(marketsToFetch);
        // Update queryClient for each individual market
        for (const market of marketsToFetch) {
          const marketChartData = chartsData[market.id];
          if (marketChartData) {
            queryClient.setQueryData(getUsePoolHourDataSetsKey(market.chainId, market.id), marketChartData);
          }
        }
      }
    } catch (error) {
      console.error(error);
    }
  }
}

function convertToGraphMarketsParams(params: UseMarketsProps): FetchMarketParams {
  return {
    chainsList: params.chainsList || [],
    type: params.type || "",
    marketName: params.marketName || "",
    categoryList: params.categoryList || [],
    marketStatusList: params.marketStatusList || [],
    verificationStatusList: params.verificationStatusList || [],
    showConditionalMarkets: params.showConditionalMarkets,
    showMarketsWithRewards: params.showMarketsWithRewards,
    minLiquidity: params.minLiquidity,
    creator: params.creator || "",
    participant: params.participant || "",
    orderBy: params.orderBy,
    orderDirection: params.orderDirection,
    marketIds: params.marketIds,
    disabled: params.disabled,
    limit: params.limit,
    page: params.page,
  };
}

async function preLoadNextPage(params: UseMarketsProps, queryClient: QueryClient) {
  try {
    const nextPageParams = convertToGraphMarketsParams({ ...params, page: (params.page || 1) + 1 });
    const queryKey = getUseGraphMarketsKey(nextPageParams);

    // Check if next page data is already cached
    const cachedData = queryClient.getQueryData(queryKey);
    if (!cachedData) {
      // Prefetch next page data
      await queryClient.prefetchQuery({
        queryKey,
        queryFn: () => useGraphMarketsQueryFn(queryClient, nextPageParams),
      });
    }
  } catch (error) {
    console.error("Failed to prefetch next page:", error);
  }
}

/** Grid or list carries over between visits; the chart opens only from the switch or ?view=chart */
const VIEW_KEY = "markets.view";

/** More than every market that ever held the chart's minimum, so the chart draws all the matches */
const CHART_LIMIT = 1000;

/** The chart view: every market matching the filters whose pools ever held the chart's minimum */
function MarketsChartView({ results: { data, isPending } }: { results: ReturnType<typeof useMarkets> }) {
  const points = useMemo(() => (data?.markets ?? []).map(toMarketsMapPoint), [data?.markets]);
  if (isPending) return <div className="shimmer-container w-full h-[560px] rounded-card" aria-hidden />;
  if (points.length === 0) {
    return (
      <div className="mk-empty">
        <p className="mk-empty-t">No market to chart</p>
        <p>
          The chart draws the markets whose pools ever held ${MARKETS_MAP_MIN_LIQUIDITY} or more. Try fewer filters, or
          the grid.
        </p>
      </div>
    );
  }
  return <MarketsMapChart markets={points} minMaxLiquidity={MARKETS_MAP_MIN_LIQUIDITY} />;
}

function PageContent({
  params,
  view,
  onViewChange,
}: { params: UseMarketsProps; view: MarketsView; onViewChange: (view: MarketsView) => void }) {
  const chart = view === "chart";
  // `disabled` stays out of the grid's query key, as in the next page's prefetch, so that prefetch is the one used
  const results = useMarkets({ ...params, disabled: chart || undefined });
  const chartResults = useMarkets({
    ...params,
    minMaxLiquidity: MARKETS_MAP_MIN_LIQUIDITY,
    orderBy: undefined,
    orderDirection: undefined,
    limit: CHART_LIMIT,
    page: 1,
    disabled: !chart,
  });
  const {
    data,
    isPending,
    pagination: { pageCount, handlePageClick, page },
  } = useSortAndFilterResults(results);

  const queryClient = useQueryClient();

  useEffect(() => {
    preLoadMarkets(data.markets, queryClient);
  }, [data.markets, queryClient]);

  useEffect(() => {
    if (!chart) preLoadNextPage(params, queryClient);
  }, [params.page, queryClient, chart]);

  return (
    <div className="if-main mk">
      <header className="mk-head">
        <h1 className="mk-h1">Markets</h1>
        <p className="mk-lede">Every question on Seer, priced by people with money on the line.</p>
      </header>
      <MarketsToolbar count={(chart ? chartResults : results).data?.count} view={view} onViewChange={onViewChange} />

      {chart && <MarketsChartView results={chartResults} />}

      {!chart && isPending && (
        <div className="mk-grid" aria-hidden>
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="shimmer-container h-[300px] rounded-card" />
          ))}
        </div>
      )}

      {!chart && !isPending && data.markets.length === 0 && (
        <div className="mk-empty">
          <p className="mk-empty-t">No markets match</p>
          <p>
            Try fewer filters, or <a href="/create-market">ask the question yourself</a>.
          </p>
        </div>
      )}

      {view === "grid" && (
        <div className="mk-grid mb-8">
          {data.markets.map((market) => (
            <MarketCard key={`${market.id}_${market.chainId}`} market={market} />
          ))}
        </div>
      )}
      {view === "list" && data.markets.length > 0 && (
        <div className="mb-8">
          <MarketsTable markets={data.markets} />
        </div>
      )}
      {!chart && <MarketsPagination pageCount={pageCount} handlePageClick={handlePageClick} page={page} />}
    </div>
  );
}

function Markets() {
  const params = useMarketsSearchParams();
  // Read after hydration: the server renders the grid, which has no stored choice to know about
  const [stored, setStored] = useState<MarketsView | undefined>();
  useEffect(() => {
    const v = localStorage.getItem(VIEW_KEY);
    if (v === "grid" || v === "list") setStored(v);
  }, []);
  const view = params.view ?? stored ?? "grid";
  const onViewChange = (v: MarketsView) => {
    if (v !== "chart") localStorage.setItem(VIEW_KEY, v);
    params.setView(v);
  };
  return <PageContent params={params} view={view} onViewChange={onViewChange} />;
}

export default Markets;
