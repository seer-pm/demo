import { useFillToEstimatePlan } from "@/hooks/fill-to-estimate/useFillToEstimatePlan";
import { useCollateralUsd } from "@/hooks/trade/useCollateralUsd";
import useDebounce from "@/hooks/useDebounce";
import { useGlobalState } from "@/hooks/useGlobalState";
import { formatFillToEstimateLegPreview } from "@/lib/fill-to-estimate-display";
import { NOT_ENOUGH_BALANCE_ERROR } from "@/lib/form-errors";
import { displayNumber, parseAmount } from "@/lib/utils";
import { useTokenBalance } from "@seer-pm/react";
import { type Market, type Token, getFillToEstimateCollateral, isTradingCredits } from "@seer-pm/sdk";
import { type ReactNode, useMemo } from "react";
import { formatUnits } from "viem";
import { useAccount } from "wagmi";
import { FillToEstimateOrder } from "./FillToEstimateOrder";
import { Loading, SpendField, SummaryRow } from "./components/TradeFields";

/** Moves a scalar market's estimate to the user's number, trading both outcomes. */
export function SwapTokensFillToEstimate({
  market,
  fixedCollateral,
  target,
  budget,
  onBudgetChange,
  onTraded,
  formatEstimate,
  children,
}: {
  market: Market;
  fixedCollateral: Token | undefined;
  /** Undefined while the user's number is the market's */
  target: number | undefined;
  budget: string;
  onBudgetChange: (budget: string) => void;
  onTraded: () => void;
  formatEstimate: (value: number) => string;
  /** The number itself, above the budget */
  children: ReactNode;
}) {
  const { address: account } = useAccount();
  const collateral = getFillToEstimateCollateral(market, fixedCollateral);
  const { data: balance = 0n, isFetching: isFetchingBalance } = useTokenBalance(
    account,
    collateral.address,
    market.chainId,
  );
  const usdPerToken = useCollateralUsd(collateral, market.chainId);
  const maxCollateralToUse = parseAmount(budget, collateral.decimals);
  const maxSlippage = useGlobalState((state) => state.maxSlippage);
  const settledTarget = useDebounce(target, 300);
  const { buildPlan, isLoading, isBalanceError } = useFillToEstimatePlan({
    market,
    targetEstimate: settledTarget,
    collateralToken: collateral,
  });
  const plan = useMemo(() => buildPlan?.(maxCollateralToUse), [buildPlan, maxCollateralToUse]);

  if (isTradingCredits(market.chainId, collateral.address)) {
    return <p className="mk-tnote">Moving the estimate does not work with Seer Credits.</p>;
  }

  const format = (amount: bigint) =>
    `${displayNumber(Number(formatUnits(amount, collateral.decimals)))} ${collateral.symbol}`;
  const isMoving = target !== undefined && !!plan;
  // The order fits the budget at its worst prices, so reaching the number takes room for the slippage and the fees
  const necessary =
    ((plan?.idealPeakCollateralUse ?? 0n) * BigInt(10_200 + Math.round(Number(maxSlippage) * 100))) / 10_000n;
  const isOverBalance = !!account && maxCollateralToUse > balance;
  // Prices that add up to less than 1 weigh each side on its own, so a small part of the sales alone can move the
  // estimate the wrong way
  const movesCloser =
    isMoving &&
    Math.abs(plan.achievableEstimate - plan.targetEstimate) < Math.abs(plan.currentEstimate - plan.targetEstimate);
  const hasTrades = isMoving && !plan.error && plan.legs.length > 0 && maxCollateralToUse > 0n;
  const hasOrder = hasTrades && movesCloser;

  const renderPlan = () => {
    if (target === undefined) return <p>Your number matches the estimate, so there is nothing to trade.</p>;
    if (isBalanceError) return <p>Your balances could not be read, so there is no order to plan yet.</p>;
    if (isLoading) return <Loading width={180} />;
    if (!plan) return <p>The pools have no price to move from yet.</p>;
    if (plan.error) return <p>{plan.error}</p>;
    return (
      <>
        <p>
          Seer trades both sides until the estimate {target > plan.currentEstimate ? "reaches" : "falls to"}{" "}
          {formatEstimate(target)}
          {maxCollateralToUse > 0n && `, spending at most ${format(maxCollateralToUse)}`}.
        </p>
        {hasTrades && !movesCloser && (
          <p>That amount is too small to move the estimate toward your number. Raise it to trade.</p>
        )}
        {hasOrder && (
          <>
            <SummaryRow label="It gets the estimate to">{formatEstimate(plan.achievableEstimate)}</SummaryRow>
            <SummaryRow label="Net spend">{format(plan.estimatedNetSpend)}</SummaryRow>
            {plan.legEstimates.map((legEstimate, index) => (
              <p key={`${legEstimate.leg.kind}-${legEstimate.leg.outcomeIndex}`} className="mk-tnote">
                {formatFillToEstimateLegPreview(legEstimate, index, market, collateral)}
              </p>
            ))}
            {plan.isBudgetConstrained ? (
              <p className="mk-tnote">The amount above stops it short of your number. Raise it to get all the way.</p>
            ) : (
              plan.isTargetConstrained && (
                <p className="mk-tnote">The pools may not reach your exact number: their liquidity runs out first.</p>
              )
            )}
          </>
        )}
      </>
    );
  };

  return (
    <div className="mk-tw-form">
      {children}
      <SpendField
        amount={budget}
        onChange={onBudgetChange}
        token={collateral}
        balance={balance}
        isFetchingBalance={isFetchingBalance}
        usdPerToken={usdPerToken}
      >
        {isMoving && maxCollateralToUse > 0n && maxCollateralToUse < necessary && (
          <button
            type="button"
            className="mk-link mk-tcalc"
            onClick={() =>
              onBudgetChange(formatUnits(account && necessary > balance ? balance : necessary, collateral.decimals))
            }
          >
            Spend {format(necessary)} to reach your number
          </button>
        )}
      </SpendField>
      <div className="mk-tquote">{renderPlan()}</div>
      <FillToEstimateOrder
        market={market}
        collateral={collateral}
        limit={maxCollateralToUse}
        buildPlan={hasOrder ? buildPlan : undefined}
        inputs={[target, budget]}
        isLoading={target !== undefined && maxCollateralToUse > 0n && (target !== settledTarget || isLoading)}
        unavailable={
          maxCollateralToUse === 0n ? "Enter an amount" : isOverBalance ? NOT_ENOUGH_BALANCE_ERROR : undefined
        }
        isPartial={hasOrder && plan.isPartial}
        onTraded={onTraded}
      />
    </div>
  );
}
