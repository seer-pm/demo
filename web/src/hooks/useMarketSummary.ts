import { useSortedOutcomes } from "@/hooks/useSortedOutcomes";
import { useWinningOutcomes } from "@/hooks/useWinningOutcomes";
import { formatPercent } from "@/lib/market-status";
import {
  INVALID_RESULT_OUTCOME_TEXT,
  type Market,
  MarketStatus,
  MarketTypes,
  displayScalarBound,
  getAnswerTextFromMarket,
  getMarketEstimate,
  getMarketStatus,
  getMarketType,
  getMarketUnit,
  isOdd,
  rescaleOdds,
} from "@seer-pm/sdk";

type Row = { i: number; name: string; odd: number | null };

/** What a reader learns from a market: its lead answer, the outcomes behind it and how to read them */
export function useMarketSummary(market: Market) {
  const status = getMarketStatus(market);
  const type = getMarketType(market);
  const odds = type === MarketTypes.MULTI_CATEGORICAL ? market.odds : rescaleOdds(market.odds);
  const { data: winning } = useWinningOutcomes(market, status);
  const { data: sorted } = useSortedOutcomes(odds, market, status);
  const closed = status === MarketStatus.CLOSED;

  const order = sorted ?? market.outcomes.map((_, i) => i);
  const rows: Row[] = order
    .filter((i) => market.outcomes[i] !== INVALID_RESULT_OUTCOME_TEXT || (closed && winning?.[i] === true))
    .map((i) => ({ i, name: market.outcomes[i], odd: isOdd(odds[i]) ? odds[i] : null }));
  const outcomesCount = market.outcomes.filter((o) => o !== INVALID_RESULT_OUTCOME_TEXT).length;
  const invalidIndex = market.outcomes.indexOf(INVALID_RESULT_OUTCOME_TEXT);
  /** The Invalid outcome, kept out of `rows`; its price is null without a pool */
  const invalid =
    invalidIndex === -1 ? null : { i: invalidIndex, odd: isOdd(odds[invalidIndex]) ? odds[invalidIndex] : null };
  const loading = market.odds.length === 0;

  const unit = getMarketUnit(market);
  const lower = displayScalarBound(market.lowerBound);
  const upper = displayScalarBound(market.upperBound);
  const estimate = type === MarketTypes.SCALAR ? getMarketEstimate(odds, market) : Number.NaN;
  const hasEstimate = typeof estimate === "number" && Number.isFinite(estimate);
  const yesNo = rows.length === 2 && rows.some((r) => r.name === "Yes") && rows.some((r) => r.name === "No");

  let prices = "chance of each answer";
  if (market.type === "Futarchy") prices = "price of each outcome";
  else if (type === MarketTypes.SCALAR) prices = `expected ${unit || "value"} in range ${lower}–${upper}`;
  else if (type === MarketTypes.MULTI_SCALAR) prices = "expected share of each";
  else if (yesNo) prices = "chance of Yes";

  const top = rows[0];
  let leadName = top?.name ?? "";
  let leadNum = top && top.odd !== null ? formatPercent(top.odd) : "";
  let leadUnit = "";
  let useIt =
    top && top.odd !== null ? `= ${type === MarketTypes.MULTI_SCALAR ? "share" : "chance"} of ${top.name}` : "";

  if (closed) {
    const winners = market.outcomes.filter((_, i) => winning?.[i] === true);
    leadName =
      type === MarketTypes.CATEGORICAL || type === MarketTypes.SCALAR
        ? getAnswerTextFromMarket(market.questions[0], market)
        : winners.length > 1
          ? `${winners[0]} and ${winners.length - 1} more`
          : (winners[0] ?? "See results");
    leadNum = "";
    useIt = `${leadName} won`;
  } else if (type === MarketTypes.SCALAR) {
    leadName = "expected";
    leadNum = hasEstimate ? `≈${Number(estimate).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "–";
    leadUnit = unit;
    useIt = hasEstimate ? "= market estimate" : "";
  }

  return { status, type, rows, invalid, outcomesCount, loading, prices, leadName, leadNum, leadUnit, useIt, closed };
}
