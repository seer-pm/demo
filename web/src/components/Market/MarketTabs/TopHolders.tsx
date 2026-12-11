import { Alert } from "@/components/Alert";
import { DisplayName } from "@/components/DisplayName";
import { Link } from "@/components/Link";
import MarketsPagination from "@/components/Market/MarketsPagination";
import { TokenTransactionsResponse, useMarketHolders } from "@/hooks/useMarketHolders";
import { SUPPORTED_CHAINS } from "@/lib/chains";
import { ExternalLinkIcon } from "@/lib/icons";
import { paths } from "@/lib/paths";
import { displayBalance } from "@/lib/utils";
import { useComputedPoolAddresses } from "@seer-pm/react";
import { Market } from "@seer-pm/sdk";
import { useMemo, useState } from "react";

/** Display cap per outcome; full holder lists come from the API. */
const TOP_HOLDERS_COUNT = 10;
/** Up to this many outcomes fit on one page, so the search box and pagination stay hidden. */
const MAX_OUTCOMES_WITHOUT_PAGINATION = 10;
/** Three rows of the two-column grid. */
const OUTCOMES_PER_PAGE = 6;

interface TopHoldersProps {
  market: Market;
}

function filterTopHolders(
  topHolders: TokenTransactionsResponse["topHolders"],
  poolAddresses: string[],
): TokenTransactionsResponse["topHolders"] {
  if (!topHolders) return {};
  if (!poolAddresses || poolAddresses.length === 0) return topHolders;

  const poolSet = new Set(poolAddresses.map((a) => a.toLowerCase()));
  const filtered: TokenTransactionsResponse["topHolders"] = {};

  for (const [tokenId, holders] of Object.entries(topHolders)) {
    filtered[tokenId] = holders.filter((holder) => !poolSet.has(holder.address.toLowerCase()));
  }

  return filtered;
}

export default function TopHolders({ market }: TopHoldersProps) {
  const { data, isLoading, error } = useMarketHolders(market);
  const { data: poolAddresses = [] } = useComputedPoolAddresses(market);
  const topHolders = useMemo(() => filterTopHolders(data?.topHolders ?? {}, poolAddresses), [data, poolAddresses]);
  const [page, setPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");

  const paginated = market.wrappedTokens.length > MAX_OUTCOMES_WITHOUT_PAGINATION;
  const outcomeIndexes = useMemo(() => {
    const indexes = market.wrappedTokens.map((_, index) => index);
    const term = searchTerm.trim().toLowerCase();
    if (!paginated || !term) return indexes;
    return indexes.filter((index) => (market.outcomes[index] ?? "").toLowerCase().includes(term));
  }, [market, paginated, searchTerm]);
  const pageCount = Math.ceil(outcomeIndexes.length / OUTCOMES_PER_PAGE);
  const currentPage = Math.min(page, Math.max(pageCount, 1));
  const visibleIndexes = paginated
    ? outcomeIndexes.slice((currentPage - 1) * OUTCOMES_PER_PAGE, currentPage * OUTCOMES_PER_PAGE)
    : outcomeIndexes;

  if (isLoading) {
    return <div className="shimmer-container w-full h-[160px] rounded-card" />;
  }

  if (error) {
    return <Alert type="warning">Error loading holders: {error.message}</Alert>;
  }

  if (!data || !data.topHolders || Object.keys(data.topHolders).length === 0) {
    return (
      <div className="ef-empty">
        <p className="ef-empty-title">No holders yet</p>
      </div>
    );
  }

  const blockExplorerUrl = SUPPORTED_CHAINS?.[market.chainId]?.blockExplorers?.default?.url;

  return (
    <>
      {paginated && (
        <div className="mk-panel-tools">
          <label htmlFor="holders-outcome-search" className="ef-sr-only">
            Find an outcome
          </label>
          <input
            id="holders-outcome-search"
            type="search"
            placeholder="Find an outcome"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            className="ef-input mk-hsearch"
          />
        </div>
      )}
      {outcomeIndexes.length === 0 && (
        <div className="ef-empty">
          <p className="ef-empty-title">No outcome matches that search</p>
        </div>
      )}
      <div className="mk-holders">
        {visibleIndexes.map((tokenIndex) => {
          const tokenId = market.wrappedTokens[tokenIndex];
          const holders = topHolders[tokenId.toLowerCase()] ?? [];
          return (
            <div key={tokenId} className="ef-table-wrap">
              <table className="ef-table ef-table--dense mk-htable">
                <thead>
                  <tr>
                    <th scope="col">
                      <a
                        href={blockExplorerUrl && `${blockExplorerUrl}/address/${tokenId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {market.outcomes[tokenIndex]}
                      </a>
                    </th>
                    <th scope="col" className="num">
                      Balance
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {holders.length === 0 ? (
                    <tr>
                      <td colSpan={2} className="muted">
                        No holders
                      </td>
                    </tr>
                  ) : (
                    holders.slice(0, TOP_HOLDERS_COUNT).map((holder) => (
                      <tr key={holder.address}>
                        <td>
                          <span className="mk-who">
                            <Link to={paths.portfolio(holder.address, holder.username)}>
                              <DisplayName address={holder.address} username={holder.username} />
                            </Link>
                            <a
                              href={blockExplorerUrl && `${blockExplorerUrl}/address/${holder.address}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label="Account on the block explorer"
                            >
                              <ExternalLinkIcon />
                            </a>
                          </span>
                        </td>
                        <td className="num">{displayBalance(BigInt(holder.balance), 18, true)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
      {pageCount > 1 && (
        <MarketsPagination
          pageCount={pageCount}
          page={currentPage}
          handlePageClick={({ selected }) => setPage(selected + 1)}
        />
      )}
    </>
  );
}
