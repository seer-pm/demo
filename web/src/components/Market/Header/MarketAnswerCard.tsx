import { useMarketSummary } from "@/hooks/useMarketSummary";
import { usePoolTokensInfo } from "@/hooks/usePoolTokensInfo";
import { SUPPORTED_CHAINS } from "@/lib/chains";
import { isVerificationEnabled } from "@/lib/config";
import { getChallengeRemainingTime } from "@/lib/date";
import { formatUsd } from "@/lib/market-status";
import { statusBadge } from "@/lib/market-status";
import { paths } from "@/lib/paths";
import { displayBalance, formatBigNumbers, shortenAddress } from "@/lib/utils";
import { useMarketOdds, useTokenInfo } from "@seer-pm/react";
import { type Market, type MarketStatus, MarketTypes } from "@seer-pm/sdk";
import { CHAINS, EfIcon } from "@seer-pm/ui-kit";
import clsx from "clsx";
import { type CSSProperties, type MouseEvent, useId, useState } from "react";
import { formatUnits, zeroAddress } from "viem";
import { useAccount } from "wagmi";
import { AnswerSplit } from "./AnswerSplit";
import { MarketPnL } from "./MarketHeader";
import { MarketInfo } from "./MarketInfo";

const VERIFICATION = {
  verified: { label: "Verified", tone: "violet", tip: "Listed in Seer's verified markets registry" },
  verifying: { label: "Verifying", tone: "info", tip: "Under review for the verified markets registry" },
  challenged: { label: "Challenged", tone: "warn", tip: "Someone challenged this market's verification" },
  not_verified: { label: "Verify it", tone: "", tip: "Not verified yet: submit it to the registry" },
} as const;

/** What each outcome's pool holds: a generic market's outcome token and its collateral, a futarchy pool's pair */
function PoolsTable({ market, status }: { market: Market; status: MarketStatus }) {
  const pools = usePoolTokensInfo(market, status, "default");
  const futarchy = market.type === "Futarchy";
  if (pools.length === 0) return <p>No pools yet.</p>;
  return (
    <div className="ef-table-wrap" data-max-h style={{ "--max-h": "320px" } as CSSProperties}>
      <table className="ef-table ef-table--dense mk-dtable">
        <caption className="ef-sr-only">Tokens in each outcome's pool</caption>
        <thead>
          <tr>
            <th scope="col">Outcome</th>
            <th scope="col" className="num">
              {futarchy ? "Token 1" : "Outcome token"}
            </th>
            <th scope="col" className="num">
              {futarchy ? "Token 2" : "Collateral"}
            </th>
          </tr>
        </thead>
        <tbody>
          {pools.map((pool) => (
            <tr key={pool.outcome}>
              <th scope="row">{pool.outcome}</th>
              <td className="num">
                {formatBigNumbers(pool.token0.balance)} <span className="muted">{pool.token0.symbol}</span>
              </td>
              <td className="num">
                {formatBigNumbers(pool.token1.balance)} <span className="muted">{pool.token1.symbol}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** "+N more" opens the Outcomes tab, which lists every outcome, and scrolls to it */
function showOutcomes(e: MouseEvent<HTMLAnchorElement>) {
  e.preventDefault();
  const tab = document.getElementById("mk-t-outcomes");
  tab?.click();
  // The tab, not its panel: a panel that was hidden until this click has no position to scroll to yet
  tab?.scrollIntoView({ behavior: "smooth", block: "center" });
}

/** The market page's answer card (the design's if-card): what the market says, how to read it and how it resolves */
export function MarketAnswerCard({ market }: { market: Market }) {
  const { data: prices, isPending: isLoadingPrices } = useMarketOdds(market, true);
  const s = useMarketSummary(market, prices);
  const showsScale = s.isScaled && !s.closed && s.type !== MarketTypes.SCALAR && market.type !== "Futarchy";
  const hasUnknownLiquidity =
    market.liquidityUSD <= 0 &&
    (Number(formatUnits(market.outcomesSupply, 18)) > 0.01 ||
      market.poolBalance.some((pool) => (pool?.token0.balance ?? 0) > 0.01 || (pool?.token1.balance ?? 0) > 0.01));
  const explorer = SUPPORTED_CHAINS[market.chainId]?.blockExplorers?.default;
  const badge = statusBadge(s.status, market.hasLiquidity);
  const { address } = useAccount();
  const isConditional = market.parentMarket.id !== zeroAddress;
  const { data: collateral } = useTokenInfo(market.collateralToken, market.chainId);
  const [open, setOpen] = useState(false);
  const drawerId = useId();

  const others = s.rows.slice(1, 4);
  const more = s.rows.length - 1 - others.length;
  const pctNum = s.leadNum.endsWith("%") ? s.leadNum.slice(0, -1) : "";
  const verification = market.verification && isVerificationEnabled(market.chainId) ? market.verification : undefined;
  const v = verification ? VERIFICATION[verification.status as keyof typeof VERIFICATION] : undefined;

  return (
    <article className="if-card mk-answer" data-status={s.status}>
      <div className="if-card-meta">
        <span className="if-card-meta-l">
          <span className="if-chain" data-chain={market.chainId}>
            {CHAINS[market.chainId]?.name ?? `Chain ${market.chainId}`}
          </span>
          <span className={clsx("ef-badge", badge.tone && `ef-badge--${badge.tone}`)} title={badge.tip}>
            {badge.label}
          </span>
          {verification && v && (
            <a
              className={clsx("ef-badge", v.tone && `ef-badge--${v.tone}`)}
              title={
                verification.status === "verifying"
                  ? `${v.tip}. Ends in ${getChallengeRemainingTime(market) ?? "–"}`
                  : v.tip
              }
              href={
                verification.status === "not_verified"
                  ? paths.verifyMarket(market.id, market.chainId)
                  : paths.curateVerifiedList(market.chainId, verification.itemID)
              }
              {...(verification.status === "not_verified" ? {} : { target: "_blank", rel: "noopener noreferrer" })}
            >
              {verification.status === "verified" && <EfIcon name="check" size={14} />}
              {v.label}
            </a>
          )}
          {market.incentive > 0 && (
            <span className="ef-badge ef-badge--pos" title="Liquidity providers earn SEER rewards">
              {market.incentive.toLocaleString(undefined, { maximumFractionDigits: 2 })} SEER/day
            </span>
          )}
          {market.index !== undefined && <span>#{market.index}</span>}
        </span>
      </div>

      <h1 className="if-card-q">{market.marketName}</h1>

      <dl className="if-key if-key--head">
        <div className="if-key-i" data-k="asked">
          <dt>Asked by</dt>
          <dd>
            <span className="if-asked" title={market.creator ?? ""}>
              <span className="if-addr">{market.creator ? shortenAddress(market.creator) : "–"}</span>
            </span>
          </dd>
        </div>
        <div className="if-key-i" data-k="prices">
          <dt>Prices</dt>
          <dd title={s.prices}>{s.prices}</dd>
        </div>
        {s.useIt && (
          <div className="if-key-i" data-k="use">
            <dt>Use it</dt>
            <dd>
              {s.leadNum && !s.closed && <b className="if-key-num">{s.leadNum}</b>} {s.useIt}
            </dd>
          </div>
        )}
      </dl>

      {isLoadingPrices && !s.closed ? (
        <div className="shimmer-container h-[120px] rounded-card" aria-hidden />
      ) : (
        <div className="if-answer">
          <AnswerSplit conditional={isConditional} />
          <div className="if-row is-lead" data-branch="lead">
            <span className="if-row-name">
              <span>{s.leadName}</span>
            </span>
            {s.leadNum && (
              <span className="if-row-num">
                {pctNum ? (
                  <>
                    {pctNum}
                    <span className="if-unit if-unit--pct">%</span>
                  </>
                ) : (
                  <>
                    {s.leadNum}
                    {s.leadUnit && <span className="if-unit"> {s.leadUnit}</span>}
                  </>
                )}
              </span>
            )}
            {s.closed && (
              <span className="ef-badge ef-badge--pos">
                <EfIcon name="check" size={14} />
                Settled
              </span>
            )}
          </div>
          {!s.closed &&
            s.type !== MarketTypes.SCALAR &&
            others.map((r) => (
              <div key={r.i} className="if-row" data-branch="branch">
                <span className="if-row-name">
                  <span title={r.name}>{r.name}</span>
                </span>
                <span className="if-row-num">{r.odd === null ? "–" : `${r.odd.toFixed(1)}%`}</span>
              </div>
            ))}
          {!s.closed && s.type !== MarketTypes.SCALAR && more > 0 && (
            <div className="if-row" data-branch="more">
              <a className="if-more" href="#mk-p-outcomes" onClick={showOutcomes}>
                +{more} more
              </a>
            </div>
          )}
          {!s.closed && s.invalid && (
            <div className="if-row is-invalid" data-branch="invalid">
              <span className="if-row-name">
                <span className="ef-hatch" aria-hidden="true" />
                <span title="Invalid outcome tokens can be redeemed for the underlying tokens when the question is resolved to invalid.">
                  Invalid
                </span>
              </span>
              <span className="if-row-num">{s.invalid.odd === null ? "no pool" : `${s.invalid.odd.toFixed(1)}%`}</span>
            </div>
          )}
        </div>
      )}

      {showsScale && (
        <p className="if-means">
          These are the outcome prices, scaled to add up to 100%. The outcomes list has the price each one trades at.
        </p>
      )}

      <p className="if-quiet">
        {hasUnknownLiquidity ? (
          <span title="The pools hold tokens whose value in USD is not known">? in pools</span>
        ) : (
          <span>{formatUsd(market.liquidityUSD)} in pools</span>
        )}
        <span>{formatUsd(market.volumeUSD)} traded</span>
        <span>
          {s.outcomesCount} {s.outcomesCount === 1 ? "outcome" : "outcomes"}
        </span>
        {!isConditional && address && (
          <span className="inline-flex items-center">
            Your PnL <MarketPnL account={address} chainId={market.chainId} marketId={market.id} />
          </span>
        )}
      </p>

      <div className="ef-acc t-acc if-drawer" data-open={open}>
        <button
          type="button"
          className="ef-acc-head t-acc-head"
          aria-controls={drawerId}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span>Pools and resolution</span>
          <span className="t-acc-chevron">
            <EfIcon name="chevron-down" />
          </span>
        </button>
        {/* React 18 types lack inert; a closed panel keeps its links out of the tab order */}
        <div className="t-acc-panel" id={drawerId} {...((open ? {} : { inert: "" }) as Record<string, string>)}>
          <div className="t-acc-panel-inner">
            <div className="if-drawer-body">
              <div className="if-drawer-row">
                <b>Resolves</b>
                <MarketInfo market={market} marketStatus={s.status} isPreview={false} variant="table" />
              </div>
              <div className="if-drawer-row">
                <b>Pools</b>
                <PoolsTable market={market} status={s.status} />
              </div>
              <div className="if-drawer-row">
                <b>Open interest</b>
                <p>
                  {displayBalance(market.outcomesSupply, 18, true)} {collateral?.symbol} (
                  {formatUsd(market.openInterestUSD)})
                </p>
              </div>
              <div className="if-drawer-row">
                <b>Volume</b>
                <p>
                  {formatUsd(market.volumeUSD)} traded, {formatUsd(market.volumeNotionalUSD)} notional
                </p>
              </div>
              {explorer && (
                <div className="if-drawer-row">
                  <b>Contract</b>
                  <p>
                    <a
                      className="mk-link"
                      href={`${explorer.url}/address/${market.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {shortenAddress(market.id)} on {explorer.name} ↗
                    </a>
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
