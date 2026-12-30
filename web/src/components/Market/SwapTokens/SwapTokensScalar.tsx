import { getSliderStep } from "@/lib/trade-widget";
import { displayNumber } from "@/lib/utils";
import { useMarketOdds } from "@seer-pm/react";
import { type Market, displayScalarBound, getMarketEstimate, getMarketUnit, isOdd } from "@seer-pm/sdk";
import type { TradeSummary } from "./SwapTokensMarket";
import { getScalarReturnPerToken } from "./components/PotentialReturn/utils";
import { ConditionNote, Loading, RangeField, SidePicker, SummaryRow } from "./components/TradeFields";

const [DOWN, UP] = [0, 1];

export function formatScalar(market: Market, value: number): string {
  const unit = getMarketUnit(market);
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}${unit && ` ${unit}`}`;
}

export function useScalarEstimate(market: Market) {
  const { data: odds = [], isLoading } = useMarketOdds(market, true);
  const estimate = getMarketEstimate(odds, market);
  return { odds, isLoading, estimate: typeof estimate === "number" ? estimate : undefined };
}

/** The two sides of a scalar market with the price of a share of each. */
export function ScalarSides({
  market,
  outcomeIndex,
  collateralSymbol,
  onPick,
}: { market: Market; outcomeIndex: number; collateralSymbol: string; onPick: (outcomeIndex: number) => void }) {
  const { odds, isLoading } = useScalarEstimate(market);
  const price = (i: number) =>
    isLoading ? (
      <Loading />
    ) : isOdd(odds[i]) ? (
      `${(odds[i] / 100).toFixed(3)} ${collateralSymbol} a share`
    ) : (
      "No price yet"
    );
  return (
    <SidePicker
      label="Side"
      value={outcomeIndex === UP ? "up" : outcomeIndex === DOWN ? "down" : undefined}
      onChange={(side) => onPick(side === "up" ? UP : DOWN)}
      up={{ label: "Higher", price: price(UP) }}
      down={{ label: "Lower", price: price(DOWN) }}
    />
  );
}

/** Whether the side on sale or for sale fits the user's number. */
function getSideNote(market: Market, guess: number, estimate: number, outcomeIndex: number, swapType: "buy" | "sell") {
  const isAbove = guess > estimate;
  const fits = isAbove === (outcomeIndex === UP);
  const [side, otherSide] = outcomeIndex === UP ? ["Higher", "Lower"] : ["Lower", "Higher"];
  const view = `You think it lands ${isAbove ? "above" : "below"} the market's ${formatScalar(market, estimate)}`;
  if (swapType === "sell") {
    return fits
      ? `${view}, so your ${side} shares are worth more to you than they sell for.`
      : `${view}, so selling ${side} fits your view.`;
  }
  return fits ? `${view}, so ${side} is your side.` : `${view}, so ${otherSide} fits your view better than ${side}.`;
}

/** Where the user thinks the answer lands. It starts at the market's estimate. */
export function ScalarGuess({
  market,
  guess,
  onChange,
  outcomeIndex,
  swapType,
}: {
  market: Market;
  guess: number | undefined;
  onChange: (guess: number) => void;
  /** The side to weigh against the guess; without it, the note names the side that fits */
  outcomeIndex?: number;
  swapType: "buy" | "sell";
}) {
  const { estimate, isLoading } = useScalarEstimate(market);
  const [min, max] = [displayScalarBound(market.lowerBound), displayScalarBound(market.upperBound)];
  const value = guess ?? estimate ?? (min + max) / 2;
  const isSame = guess === undefined || guess === estimate;
  return (
    <RangeField
      label="Where do you think it lands?"
      inputLabel="Your number"
      aside={
        isLoading ? <Loading width={60} /> : `Market ${estimate === undefined ? "—" : formatScalar(market, estimate)}`
      }
      min={min}
      max={max}
      step={getSliderStep(min, max)}
      value={Math.min(max, Math.max(min, value))}
      onChange={onChange}
      unit={getMarketUnit(market)}
      note={
        estimate !== undefined &&
        (isSame
          ? "That is the market's estimate, so there is no edge to trade."
          : getSideNote(market, value, estimate, outcomeIndex ?? (value > estimate ? UP : DOWN), swapType))
      }
    />
  );
}

/** What the shares pay at the user's number, at the market's, and at both ends of the range. */
export function ScalarSummary({
  market,
  outcomeIndex,
  guess,
  summary,
}: { market: Market; outcomeIndex: number; guess: number | undefined; summary: TradeSummary }) {
  const { estimate } = useScalarEstimate(market);
  const [min, max] = [displayScalarBound(market.lowerBound), displayScalarBound(market.upperBound)];
  const payout = (value: number) =>
    summary.shares * summary.payoutPerShare * getScalarReturnPerToken(market, outcomeIndex, value);
  const show = (value: number) =>
    summary.hasQuote ? `${displayNumber(payout(value))} ${summary.collateralSymbol}` : "—";
  const yours = guess ?? estimate;

  if (summary.swapType === "sell") {
    return yours === undefined ? null : (
      <>
        <SummaryRow label={`If kept, at your ${formatScalar(market, yours)}`} isLoading={summary.isLoading}>
          {show(yours)}
        </SummaryRow>
        <ConditionNote condition={summary.condition} />
      </>
    );
  }
  const percent =
    yours !== undefined && summary.hasQuote && summary.collateral > 0
      ? (payout(yours) / summary.collateral - 1) * 100
      : undefined;
  const bounds = [
    { label: `At ${formatScalar(market, min)} or below`, value: min },
    { label: `At ${formatScalar(market, max)} or above`, value: max },
  ];
  return (
    <>
      {yours !== undefined && (
        <SummaryRow label={`At your ${formatScalar(market, yours)}`} isLoading={summary.isLoading}>
          {show(yours)}
          {percent !== undefined && ` (${percent >= 0 ? "+" : ""}${percent.toFixed(2)}%)`}
        </SummaryRow>
      )}
      {estimate !== undefined && guess !== undefined && guess !== estimate && (
        <SummaryRow label={`At the market's ${formatScalar(market, estimate)}`} isLoading={summary.isLoading}>
          {show(estimate)}
        </SummaryRow>
      )}
      {(outcomeIndex === UP ? bounds : bounds.reverse()).map(({ label, value }) => (
        <SummaryRow key={label} label={label} isLoading={summary.isLoading}>
          {show(value)}
        </SummaryRow>
      ))}
      <ConditionNote condition={summary.condition} />
    </>
  );
}
