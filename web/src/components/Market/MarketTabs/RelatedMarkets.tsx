import MarketsPagination from "@/components/Market/MarketsPagination";
import { useRelatedMarkets } from "@/hooks/useRelatedMarkets";
import { getGraphMarketQueryFn, getUseGraphMarketKey, useMarket } from "@seer-pm/react";
import { Market } from "@seer-pm/sdk";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { zeroAddress } from "viem";
import { MarketCard } from "../MarketCard";

interface RelatedMarketsProps {
  market: Market;
}

interface UseFilterRelatedMarketsParams {
  markets: Market[];
  currentMarket: Market;
  searchTerm: string;
}

function useFilterRelatedMarkets({ markets, currentMarket, searchTerm }: UseFilterRelatedMarketsParams) {
  const queryClient = useQueryClient();

  // Fetch parent market if current market has a parent
  const hasParent = currentMarket.parentMarket.id !== zeroAddress;
  const { data: parentMarket } = useMarket(
    hasParent ? currentMarket.parentMarket.id : zeroAddress,
    currentMarket.chainId,
  );

  // Get unique parent market IDs from related markets
  const uniqueParentMarketIds = useMemo(() => {
    const parentIds = new Set<string>();
    for (const m of markets) {
      if (m.parentMarket.id !== zeroAddress) {
        parentIds.add(m.parentMarket.id.toLowerCase());
      }
    }
    return Array.from(parentIds);
  }, [markets]);

  // Fetch all unique parent markets in parallel
  const parentMarketQueries = useQueries({
    queries: uniqueParentMarketIds.map((parentId) => ({
      queryKey: getUseGraphMarketKey(parentId, currentMarket.chainId),
      queryFn: () => getGraphMarketQueryFn(queryClient, parentId, currentMarket.chainId),
      enabled: parentId !== zeroAddress.toLowerCase(),
    })),
  });

  // Create a map of parent market ID to market data for quick lookup
  const parentMarketsMap = useMemo(() => {
    const map = new Map<string, Market>();
    for (let index = 0; index < parentMarketQueries.length; index++) {
      const query = parentMarketQueries[index];
      if (query.data) {
        map.set(uniqueParentMarketIds[index].toLowerCase(), query.data);
      }
    }
    // Also add the current market's parent if it exists
    if (parentMarket) {
      map.set(currentMarket.parentMarket.id.toLowerCase(), parentMarket);
    }
    // Add the current market itself (in case related markets are its children)
    map.set(currentMarket.id.toLowerCase(), currentMarket);
    return map;
  }, [parentMarketQueries, uniqueParentMarketIds, parentMarket, currentMarket]);

  // Filter markets by outcome search term (case insensitive)
  const filteredMarkets = useMemo(() => {
    return markets.filter((m) => {
      if (!searchTerm.trim()) {
        return true;
      }

      // Get the outcome text for this market
      let outcomeText = "";

      if (m.parentMarket.id !== zeroAddress) {
        // This is a child market, get the outcome from its parent
        const parentMarketData = parentMarketsMap.get(m.parentMarket.id.toLowerCase());
        if (parentMarketData) {
          const parentOutcomeIndex = Number(m.parentOutcome);
          outcomeText = parentMarketData.outcomes[parentOutcomeIndex] || "";
        }
      }

      // Case insensitive search
      return outcomeText.toLowerCase().includes(searchTerm.toLowerCase());
    });
  }, [markets, searchTerm, parentMarketsMap]);
  return {
    filteredMarkets,
  };
}

export function RelatedMarkets({
  market,
  setRelatedMarketsCount,
}: RelatedMarketsProps & { setRelatedMarketsCount: (count: number) => void }) {
  const { data: markets = [], isPending } = useRelatedMarkets(market);
  const [page, setPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const ITEMS_PER_PAGE = 5;

  const { filteredMarkets } = useFilterRelatedMarkets({
    markets,
    currentMarket: market,
    searchTerm,
  });

  const pageCount = Math.ceil(filteredMarkets.length / ITEMS_PER_PAGE);
  const start = (page - 1) * ITEMS_PER_PAGE;
  const end = start + ITEMS_PER_PAGE;
  const pagedMarkets = filteredMarkets.slice(start, end);

  useEffect(() => {
    // Reset or clamp page when markets list changes
    if (page > pageCount) {
      setPage(1);
    }
  }, [filteredMarkets, page, pageCount]);

  useEffect(() => {
    setRelatedMarketsCount(filteredMarkets.length);
  }, [filteredMarkets.length]);

  useEffect(() => {
    // Reset to first page when search term changes
    setPage(1);
  }, [searchTerm]);

  if (isPending) {
    return <div className="shimmer-container w-full h-40"></div>;
  }

  if (markets.length === 0) {
    return (
      <div className="ef-empty">
        <p className="ef-empty-title">No related markets</p>
        <p>Markets conditioned on one of this market's outcomes show here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="mk-panel-tools">
        <label htmlFor="outcome-search" className="ef-sr-only">
          Find by outcome
        </label>
        <input
          id="outcome-search"
          type="search"
          placeholder="Find by outcome"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="ef-input mk-hsearch"
        />
      </div>

      {filteredMarkets.length === 0 ? (
        <div className="ef-empty">
          <p className="ef-empty-title">No related market matches that outcome</p>
        </div>
      ) : (
        <>
          <div className="mk-rel-grid">
            {pagedMarkets.map((market) => (
              <MarketCard market={market} key={market.id} />
            ))}
          </div>

          {filteredMarkets.length > ITEMS_PER_PAGE && (
            <MarketsPagination
              pageCount={pageCount}
              page={page}
              handlePageClick={({ selected }) => setPage(selected + 1)}
            />
          )}
        </>
      )}
    </div>
  );
}
