import { useMarketSummary } from "@/hooks/useMarketSummary";
import { formatPercent, formatUsd, statusBadge } from "@/lib/market-status";
import { paths } from "@/lib/paths";
import { shortenAddress } from "@/lib/utils";
import type { Market } from "@seer-pm/sdk";
import { CHAINS, EfIcon } from "@seer-pm/ui-kit";
import clsx from "clsx";
import MarketFavorite from "./Header/MarketFavorite";

export function MarketCard({ market, answer = false }: { market: Market; answer?: boolean }) {
  const s = useMarketSummary(market);
  const badge = statusBadge(s.status, market.hasLiquidity);
  const chain = CHAINS[market.chainId];
  const href = paths.market(market);
  const isConditional = market.parentMarket.id !== "0x0000000000000000000000000000000000000000";

  return (
    <article className={clsx("if-mcard", answer && "if-mcard--answer")} data-status={s.status}>
      <div className="if-mcard-top">
        <span className="if-mcard-badges">
          <span className="if-chain" data-chain={market.chainId}>
            {chain?.name ?? `Chain ${market.chainId}`}
          </span>
          <span className={clsx("ef-badge", badge.tone && `ef-badge--${badge.tone}`)} title={badge.tip}>
            {badge.label}
          </span>
          {market.verification?.status === "verified" && (
            <span className="ef-badge ef-badge--violet" title="Listed in Seer's verified markets registry">
              <EfIcon name="check" size={14} />
              Verified
            </span>
          )}
          {isConditional && (
            <span className="ef-badge" title="This market only resolves if its parent market's outcome happens">
              Conditional
            </span>
          )}
          {market.incentive > 0 && (
            <span className="ef-badge ef-badge--pos" title={`Liquidity rewards: ${market.incentive} SEER/day`}>
              Rewards
            </span>
          )}
        </span>
        {market.id !== "0x000" && <MarketFavorite market={market} />}
      </div>

      <h3 className="if-mcard-q">
        <a className="if-stretch" href={href} title={market.marketName}>
          {market.marketName}
        </a>
      </h3>

      {s.loading ? (
        <div className="grid gap-2" aria-hidden>
          <div className="shimmer-container h-7 w-24 rounded-row" />
          <div className="shimmer-container h-3 w-full rounded-row" />
          <div className="shimmer-container h-3 w-4/5 rounded-row" />
        </div>
      ) : (
        <>
          <span className="if-mc-lead">
            <span className="if-mc-name" title={s.leadName}>
              {s.leadName}
            </span>
            {s.leadNum && (
              <span className="if-mc-num">
                {s.leadNum}
                {s.leadUnit && <small> {s.leadUnit}</small>}
              </span>
            )}
            {s.closed && (
              <span className="ef-badge ef-badge--pos">
                <EfIcon name="check" size={14} />
                Settled
              </span>
            )}
          </span>
          {!s.closed && (
            <ul className="if-mbars">
              {s.rows.slice(0, answer ? 2 : 3).map((r, n) => (
                <li key={r.i} style={{ "--c": n === 0 ? "var(--violet)" : "var(--text-3)" } as React.CSSProperties}>
                  <span className="if-mbar-name" title={r.name}>
                    {r.name}
                  </span>
                  <span className="if-mbar-num">{r.odd === null ? "–" : formatPercent(r.odd)}</span>
                  <span className="if-mbar">
                    <i style={{ width: `${Math.max(1, Math.min(100, r.odd ?? 0))}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <dl className="if-key">
        <div className="if-key-i" data-k="asked">
          <dt>Asked by</dt>
          <dd>
            {market.creator ? (
              <span className="if-asked" title={market.creator}>
                <span className="if-addr">{shortenAddress(market.creator)}</span>
              </span>
            ) : (
              "–"
            )}
          </dd>
        </div>
        <div className="if-key-i" data-k="prices">
          <dt>Prices</dt>
          <dd title={s.prices}>{s.prices}</dd>
        </div>
        {s.useIt && (
          <div className="if-key-i" data-k="use">
            <dt>Use it</dt>
            <dd title={`${s.leadNum} ${s.useIt}`}>
              {s.leadNum && !s.closed && <b className="if-key-num">{s.leadNum}</b>} {s.useIt}
            </dd>
          </div>
        )}
      </dl>
      <p className="if-mcard-foot">
        <span>
          {formatUsd(market.liquidityUSD)} in pools · {s.outcomesCount} outcomes
        </span>
      </p>
    </article>
  );
}
