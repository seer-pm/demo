import { useMarketSummary } from "@/hooks/useMarketSummary";
import { formatUsd, statusBadge } from "@/lib/market-status";
import { paths } from "@/lib/paths";
import { shortenAddress } from "@/lib/utils";
import type { Market } from "@seer-pm/sdk";
import { CHAINS } from "@seer-pm/ui-kit";
import { zeroAddress } from "viem";
import MarketFavorite from "./Header/MarketFavorite";
import { MarketCondition } from "./MarketCondition";

function MarketRow({ market }: { market: Market }) {
  const s = useMarketSummary(market);
  const use = s.useIt ? `${s.leadNum && !s.closed ? `${s.leadNum} ` : ""}${s.useIt}` : "";
  return (
    <tr>
      <th scope="row">
        <a href={paths.market(market)} title={market.marketName}>
          {market.marketName}
        </a>
        {market.parentMarket.id !== zeroAddress && <MarketCondition market={market} />}
      </th>
      <td className="mk-asked">
        {market.creator ? (
          <span className="if-asked" title={market.creator}>
            <span className="if-addr">{shortenAddress(market.creator)}</span>
          </span>
        ) : (
          "–"
        )}
      </td>
      <td className="mk-cut" title={s.prices}>
        {s.prices || "–"}
      </td>
      <td className="mk-cut" title={use}>
        {s.useIt ? (
          <>
            {s.leadNum && !s.closed && <b className="if-key-num">{s.leadNum}</b>} {s.useIt}
          </>
        ) : (
          "–"
        )}
      </td>
      <td className="num">{formatUsd(market.liquidityUSD)}</td>
      <td>{statusBadge(s.status, market.hasLiquidity).label}</td>
      <td>
        <span className="if-chain" data-chain={market.chainId}>
          {CHAINS[market.chainId]?.name ?? `Chain ${market.chainId}`}
        </span>
      </td>
      <td>{market.id !== "0x000" && <MarketFavorite market={market} />}</td>
    </tr>
  );
}

/** The design's list view of the markets: one row per market, the card's facts in columns */
export function MarketsTable({ markets }: { markets: Market[] }) {
  return (
    <div className="ef-table-wrap">
      <table className="ef-table mk-table">
        <caption className="ef-sr-only">Markets</caption>
        <thead>
          <tr>
            <th scope="col">Question</th>
            <th scope="col">Asked by</th>
            <th scope="col">Prices</th>
            <th scope="col">Use it</th>
            <th scope="col" className="num">
              In pools
            </th>
            <th scope="col">Status</th>
            <th scope="col">Chain</th>
            <th scope="col">
              <span className="ef-sr-only">Follow</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {markets.map((market) => (
            <MarketRow key={`${market.id}_${market.chainId}`} market={market} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
