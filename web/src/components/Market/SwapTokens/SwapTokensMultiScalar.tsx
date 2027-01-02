import { useBuyToPrice } from "@/hooks/trade/useBuyToPrice";
import { useCollateralUsd } from "@/hooks/trade/useCollateralUsd";
import useDebounce from "@/hooks/useDebounce";
import { useOutcomeColors } from "@/hooks/useOutcomeColors";
import { useTargetDraft } from "@/hooks/useTradeFormDraft";
import { NOT_ENOUGH_BALANCE_ERROR } from "@/lib/form-errors";
import { getOutcomeNoun } from "@/lib/seats";
import { buildSellToNumberPlan, getShortOutcomeName } from "@/lib/trade-widget";
import { displayNumber, parseAmount } from "@/lib/utils";
import { useMarketOdds, useTokenBalance } from "@seer-pm/react";
import {
  type Market,
  type Token,
  clampOutcomePoolPrice,
  getFillToEstimateCollateral,
  getMultiScalarEstimate,
  getPriceFromVolume,
  getVolumeUntilPrice,
  isInvalidOutcome,
  isOdd,
} from "@seer-pm/sdk";
import { type CSSProperties, useMemo, useState } from "react";
import { formatUnits } from "viem";
import { useAccount } from "wagmi";
import { BuyToPriceOrder } from "./BuyToPriceOrder";
import { FillToEstimateOrder } from "./FillToEstimateOrder";
import type { TradeSummary } from "./SwapTokensMarket";
import { ConditionNote, Loading, RangeField, SpendField, SummaryRow } from "./components/TradeFields";

/** The outcomes of a multi scalar market, likeliest first, with the number and the price the market gives each. */
export function MultiScalarOutcomes({
  market,
  outcomeIndex,
  collateralSymbol,
  onPick,
}: { market: Market; outcomeIndex: number; collateralSymbol: string; onPick: (outcomeIndex: number) => void }) {
  const { data: odds, isLoading } = useMarketOdds(market, true);
  const indexes = useMemo(
    () =>
      market.wrappedTokens
        .map((_, i) => i)
        .filter((i) => !isInvalidOutcome(market, i))
        .sort((a, b) => (odds?.[b] || 0) - (odds?.[a] || 0)),
    [market, odds],
  );
  const color = useOutcomeColors(market, indexes);

  return (
    <fieldset className="mk-tlist">
      <legend className="ef-sr-only">Outcome to trade</legend>
      <div className="mk-tfield-l">
        <span>Pick a {getOutcomeNoun(market)}</span>
        <span className="mk-tfield-a">Price in {collateralSymbol}</span>
      </div>
      {indexes.map((i) => {
        const odd = odds?.[i];
        const estimate = isOdd(odd) ? getMultiScalarEstimate(market, odd) : null;
        return (
          <button
            key={i}
            type="button"
            className="mk-tlist-o"
            aria-pressed={i === outcomeIndex}
            title={market.outcomes[i]}
            style={{ "--c": color(i) } as CSSProperties}
            onClick={() => onPick(i)}
          >
            <i />
            <span className="mk-tlist-n">{getShortOutcomeName(market.outcomes[i])}</span>
            {isLoading ? (
              <Loading />
            ) : (
              <>
                <span className="mk-tlist-e">{estimate && `~${estimate.value} ${estimate.unit}`}</span>
                <b>{isOdd(odd) ? (odd / 100).toFixed(3) : "—"}</b>
              </>
            )}
          </button>
        );
      })}
    </fieldset>
  );
}

/** What the shares pay if the outcome ends at a number the user can move. */
export function MultiScalarSummary({
  market,
  outcomeIndex,
  total,
  summary,
}: { market: Market; outcomeIndex: number; total: { value: number; unit: string }; summary: TradeSummary }) {
  const { data: odds } = useMarketOdds(market, true);
  const odd = odds?.[outcomeIndex];
  const expected = isOdd(odd) ? getMultiScalarEstimate(market, odd)?.value : undefined;
  const [guess, setGuess] = useState<number>();
  if (summary.swapType === "sell") return null;

  const value = Math.min(total.value, guess ?? expected ?? 0);
  const name = getShortOutcomeName(market.outcomes[outcomeIndex]);
  const payout = (summary.shares * summary.payoutPerShare * value) / total.value;
  const gain = payout - summary.collateral;
  return (
    <div className="mk-tcalcbox">
      <RangeField
        bare
        label={`If ${name} gets`}
        aside={`${value.toLocaleString("en-US")} of ${total.value.toLocaleString("en-US")} ${total.unit}`}
        inputLabel={`${total.unit} for ${name}`}
        min={0}
        max={total.value}
        step={getStep(total.value)}
        value={value}
        onChange={(next) => setGuess(Math.round(next))}
      />
      <p>
        {summary.isLoading ? (
          <Loading width={180} />
        ) : summary.hasQuote ? (
          <>
            you receive{" "}
            <b>
              {displayNumber(payout)} {summary.collateralSymbol}
            </b>
            , a {gain >= 0 ? "gain" : "loss"} of {displayNumber(Math.abs(gain))} {summary.collateralSymbol}.
          </>
        ) : (
          "Enter an amount to see what your shares would pay."
        )}
      </p>
      <p className="mk-tnote">
        Each share pays its {getOutcomeNoun(market)}'s {total.unit} ÷ the sum of every answer. This assumes they add up
        to {total.value.toLocaleString("en-US")}; if they add up to more, it pays less.
        {expected !== undefined && ` The market expects ~${expected}.`}
      </p>
      <ConditionNote condition={summary.condition} />
    </div>
  );
}

/** Totals are whole numbers, and a slider cannot stop at each of thousands of them. */
function getStep(total: number) {
  return Math.max(1, Math.round(total / 1000));
}

/**
 * Moves one outcome's number to the user's. Up buys it to the matching price; down sells the shares held and,
 * for the rest, mints full sets and keeps the other outcomes.
 */
export function SwapTokensNumber({
  market,
  outcomeIndex,
  total,
  fixedCollateral,
}: {
  market: Market;
  outcomeIndex: number;
  total: { value: number; unit: string };
  fixedCollateral: Token | undefined;
}) {
  const { address: account } = useAccount();
  const collateral = getFillToEstimateCollateral(market, fixedCollateral);
  const outcome = market.wrappedTokens[outcomeIndex];
  const name = getShortOutcomeName(market.outcomes[outcomeIndex]);
  const { data: odds, isLoading: isLoadingOdds } = useMarketOdds(market, true);
  const balanceQuery = useTokenBalance(account, collateral.address, market.chainId);
  const balance = balanceQuery.data;
  const heldQuery = useTokenBalance(account, outcome, market.chainId);
  // Without a wallet the plan shows what the typed amount would do
  const held = account ? heldQuery.data : 0n;
  const usdPerToken = useCollateralUsd(collateral, market.chainId);
  const { value, setValue, budget, setBudget, clearDraft } = useTargetDraft(market, outcome);

  const odd = odds?.[outcomeIndex];
  const current = isOdd(odd) ? getMultiScalarEstimate(market, odd)?.value : undefined;
  const target = value ?? Math.min(total.value, current ?? 0);
  // The plan follows the slider once it settles
  const settled = useDebounce(target, 300);
  const direction =
    value === undefined || current === undefined || settled === current ? "none" : settled > current ? "up" : "down";
  const price = clampOutcomePoolPrice(settled / total.value, isOdd(odd) ? odd / 100 : 0.5);

  const order = useBuyToPrice({
    market,
    outcomeIndex,
    targetPrice: direction === "up" ? price : undefined,
    budget,
    collateral,
    onTraded: clearDraft,
  });
  const { pool } = order;
  const maxCollateral = parseAmount(budget, collateral.decimals);
  const isOverBalance = !!account && balance !== undefined && maxCollateral > balance;

  const sharesToTarget = useMemo(
    () => (pool && direction === "down" ? getVolumeUntilPrice(pool.poolInfo, pool.ticks, price, outcome, "sell") : 0),
    [pool, direction, price, outcome],
  );
  const buildPlan = useMemo(() => {
    // Minting for shares the user may already hold would be a wrong order, so it waits for the balance
    if (
      !pool ||
      current === undefined ||
      sharesToTarget <= 0 ||
      held === undefined ||
      (account && balance === undefined)
    )
      return undefined;
    return (maxCollateralToUse: bigint) =>
      buildSellToNumberPlan({
        outcomeIndex,
        target: settled,
        current,
        sharesToTarget,
        held,
        budget: maxCollateralToUse,
        quoteSale: (shares) => {
          const priceAfter = getPriceFromVolume(pool.poolInfo, pool.ticks, shares, outcome, "sell");
          if (!priceAfter) return undefined;
          return {
            proceeds: getVolumeUntilPrice(pool.poolInfo, pool.ticks, 1 / priceAfter, collateral.address, "buy"),
            numberAfter: Math.round(priceAfter * total.value),
          };
        },
      });
  }, [
    pool,
    current,
    sharesToTarget,
    outcomeIndex,
    settled,
    account,
    held,
    balance === undefined,
    outcome,
    collateral.address,
    total.value,
  ]);
  const plan = useMemo(() => buildPlan?.(maxCollateral), [buildPlan, maxCollateral]);

  const units = (amount: bigint) =>
    `${displayNumber(Number(formatUnits(amount, collateral.decimals)))} ${collateral.symbol}`;
  const minted = plan?.legs.find((leg) => leg.kind === "split")?.amount ?? 0n;

  const renderPlan = () => {
    if (isLoadingOdds || order.isLoadingPool) return <Loading width={180} />;
    if (!pool || current === undefined) {
      return <p>{name} has no pool with liquidity yet, so there is nothing to trade against.</p>;
    }
    if (direction === "none") return <p>That is what the market expects now, so there is nothing to trade.</p>;
    if (direction === "up") {
      return (
        <>
          <p>
            You expect more than the market's ~{current}. Seer buys {name} until its price reaches {price.toFixed(3)}{" "}
            {collateral.symbol} ({settled} of {total.value}), then stops.
          </p>
          <SummaryRow label="Reaching it takes about">
            {displayNumber(order.costToTarget)} {collateral.symbol}
          </SummaryRow>
          {order.spend && (
            <>
              <SummaryRow label="Seer spends">
                {displayNumber(Number(order.spend))} {collateral.symbol}
              </SummaryRow>
              <SummaryRow label={`${name} shares`} isLoading={order.isQuoting}>
                {displayNumber(order.shares)}
              </SummaryRow>
              <SummaryRow label={`${name} after`} isLoading={order.isQuoting}>
                {order.priceAfter === undefined ? "—" : `~${Math.round(order.priceAfter * total.value)} ${total.unit}`}
              </SummaryRow>
            </>
          )}
          <p className="mk-tnote">
            It goes as one market order sized to stop there. The amount above is the most you will spend.
          </p>
        </>
      );
    }
    return (
      <>
        <p>
          You expect fewer than the market's ~{current}. Seer sells {name} until its price falls to {price.toFixed(3)}{" "}
          {collateral.symbol} ({settled} of {total.value}). For shares you do not hold it mints full sets, which leaves
          you the other outcomes.
        </p>
        <SummaryRow label="Shares to sell">{displayNumber(sharesToTarget)}</SummaryRow>
        {(held === undefined || (account && balance === undefined)) && (heldQuery.isError || balanceQuery.isError) && (
          <p>Your balances could not be read, so there is no order to plan yet.</p>
        )}
        {plan && (
          <>
            {minted > 0n && <SummaryRow label="Sets to mint">{units(minted)}</SummaryRow>}
            <SummaryRow label={`Sells ${name} for about`}>
              {units(plan.legEstimates[plan.legEstimates.length - 1].estimatedProceeds ?? 0n)}
            </SummaryRow>
            <SummaryRow label={`${name} after`}>
              ~{plan.achievableEstimate} {total.unit}
            </SummaryRow>
          </>
        )}
        {plan?.isTargetConstrained && (
          <p className="mk-tnote">The pool's liquidity runs out before your number, so the order stops there.</p>
        )}
        <p className="mk-tnote">The amount above is the most you will mint with.</p>
      </>
    );
  };

  return (
    <div className="mk-tw-form">
      <RangeField
        label={`How many ${total.unit} will ${name} get?`}
        inputLabel={`Your number of ${total.unit}`}
        aside={isLoadingOdds ? <Loading width={44} /> : `Market ${current === undefined ? "—" : `~${current}`}`}
        min={0}
        max={total.value}
        step={getStep(total.value)}
        value={target}
        onChange={(next) => setValue(Math.round(next))}
        unit={total.unit}
      />
      <p className="mk-tnote">
        Prices are read as {total.unit} assuming every answer adds up to {total.value.toLocaleString("en-US")}.
      </p>
      <SpendField
        amount={budget}
        onChange={setBudget}
        token={collateral}
        balance={balance ?? 0n}
        isFetchingBalance={balanceQuery.isFetching}
        usdPerToken={usdPerToken}
      />
      <div className="mk-tquote">{renderPlan()}</div>
      {direction === "down" ? (
        <FillToEstimateOrder
          market={market}
          collateral={collateral}
          limit={maxCollateral}
          buildPlan={plan && buildPlan}
          inputs={[outcomeIndex, target, budget]}
          isLoading={target !== settled || heldQuery.isLoading || balanceQuery.isLoading}
          unavailable={
            isOverBalance ? NOT_ENOUGH_BALANCE_ERROR : plan || maxCollateral > 0n ? undefined : "Enter an amount"
          }
          isPartial={!!plan?.isPartial}
          onTraded={clearDraft}
        />
      ) : (
        <BuyToPriceOrder
          order={{ ...order, isQuoting: order.isQuoting || target !== settled }}
          {...{ collateral, budget, target, balance }}
        />
      )}
    </div>
  );
}
