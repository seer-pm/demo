import { MarketCard } from "@/components/Market/MarketCard";
import MarketsPagination from "@/components/Market/MarketsPagination";
import { MarketsToolbar } from "@/components/Market/MarketsToolbar";
import useMarketsSearchParams from "@/hooks/useMarketsSearchParams";
import { useSortAndFilterResults } from "@/hooks/useSortAndFilterResults";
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
import { useEffect } from "react";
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

function PageContent({ params }: { params: UseMarketsProps }) {
  const results = useMarkets(params);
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
    preLoadNextPage(params, queryClient);
  }, [params.page, queryClient]);

  return (
    <div className="if-main mk">
      <header className="mk-head">
        <h1 className="mk-h1">Markets</h1>
        <p className="mk-lede">Every question on Seer, priced by people with money on the line.</p>
      </header>
      <MarketsToolbar count={results.data?.count} />

      {isPending && (
        <div className="mk-grid" aria-hidden>
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="shimmer-container h-[300px] rounded-card" />
          ))}
        </div>
      )}

      {!isPending && data.markets.length === 0 && (
        <div className="mk-empty">
          <p className="mk-empty-t">No markets match</p>
          <p>
            Try fewer filters, or <a href="/create-market">ask the question yourself</a>.
          </p>
        </div>
      )}

      <div className="mk-grid mb-8">
        {data.markets.map((market) => (
          <MarketCard key={`${market.id}_${market.chainId}`} market={market} />
        ))}
      </div>
      <MarketsPagination pageCount={pageCount} handlePageClick={handlePageClick} page={page} />
    </div>
  );
}

function Markets() {
  const params = useMarketsSearchParams();
  return <PageContent params={params} />;
}

export default Markets;
