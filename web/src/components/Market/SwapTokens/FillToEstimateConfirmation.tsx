import type { FillToEstimateOrder } from "@/hooks/fill-to-estimate/useFillToEstimateTrade";
import { useCheck7702Support } from "@/hooks/useCheck7702Support";
import { formatFillToEstimateLegPreview } from "@/lib/fill-to-estimate-display";
import { CheckCircleIcon, CloseCircleOutlineIcon, ExclamationCircleIcon, LoadingIcon } from "@/lib/icons";
import { getMultiScalarTotal } from "@/lib/trade-widget";
import { displayNumber, roundAmount } from "@/lib/utils";
import { type FillToEstimateLegExecutionStatus, getMarketUnit } from "@seer-pm/sdk";
import type { Market } from "@seer-pm/sdk";
import { formatUnits } from "viem";
import { Alert } from "../../Alert";
import Button from "../../Form/Button";

interface FillToEstimateConfirmationProps {
  closeModal: () => void;
  order: FillToEstimateOrder;
  isLoading: boolean;
  /** The order was sent and stopped before its last step. It cannot be sent again: part of it may be done. */
  isFailed: boolean;
  legExecutionStatuses: FillToEstimateLegExecutionStatus[] | null;
  onSubmit: () => void;
}

function formatEstimate(value: number, market: Market): string {
  const unit = getMultiScalarTotal(market)?.unit ?? getMarketUnit(market);
  const formatted = Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
  return unit ? `${formatted} ${unit}` : formatted;
}

function LegExecutionStatusIcon({ status }: { status: FillToEstimateLegExecutionStatus }) {
  switch (status) {
    case "complete":
      return (
        <div className="text-success-primary">
          <CheckCircleIcon width={20} height={20} />
        </div>
      );
    case "awaiting_wallet":
      return (
        <div className="text-warning-primary">
          <ExclamationCircleIcon width={20} height={20} />
        </div>
      );
    case "confirming":
      return (
        <div className="text-purple-primary">
          <LoadingIcon />
        </div>
      );
    case "failed":
      return (
        <div className="text-error-primary">
          <CloseCircleOutlineIcon width={20} height={20} />
        </div>
      );
    default:
      return <div className="w-5 h-5 rounded-full border-2 border-base-300" />;
  }
}

function getLegStatusLabel(status: FillToEstimateLegExecutionStatus): string | undefined {
  switch (status) {
    case "awaiting_wallet":
      return "Approve in your wallet";
    case "confirming":
      return "Confirming on chain...";
    case "failed":
      return "Failed";
    default:
      return undefined;
  }
}

/** What a stopped order leaves behind, and how to go on from there. */
function FailedOrderAlert({
  order: { plan, collateralToken },
  statuses,
}: {
  order: FillToEstimateOrder;
  /** Null for an order sent as one batch, which leaves nothing done when it fails */
  statuses: FillToEstimateLegExecutionStatus[] | null;
}) {
  const isDone = (index: number) => statuses?.[index] === "complete";
  const keepsMintedSets = plan.legs.some(
    (leg, index) =>
      leg.kind === "split" &&
      isDone(index) &&
      !plan.legs.some((other, i) => other.kind === "sell" && other.outcomeIndex === leg.outcomeIndex && isDone(i)),
  );
  return (
    <Alert type="error">
      The order stopped before it finished.{" "}
      {!statuses?.includes("complete")
        ? "None of its steps was confirmed."
        : "The steps that were confirmed stay done."}
      {keepsMintedSets &&
        ` The full sets it minted are in your wallet: Merge turns them back into ${collateralToken.symbol}, and a new order sells from them before it mints more.`}{" "}
      Close this and review a new order to go on from your current balance.
    </Alert>
  );
}

export function FillToEstimateConfirmation({
  closeModal,
  order,
  isLoading,
  isFailed,
  legExecutionStatuses,
  onSubmit,
}: FillToEstimateConfirmationProps) {
  const { market, plan, collateralToken: collateral, maxNetSpend, maxPeakCollateralUse } = order;
  const format = (amount: bigint) =>
    `${displayNumber(Number(formatUnits(amount, collateral.decimals)), 4)} ${collateral.symbol}`;
  /** A guarantee, rounded so the order never does worse than what is shown. */
  const formatBound = (amount: bigint, direction: "up" | "down") =>
    `${roundAmount(formatUnits(amount, collateral.decimals), direction)} ${collateral.symbol}`;
  const isExecuting = legExecutionStatuses !== null;
  const supports7702 = useCheck7702Support();

  return (
    <div className="space-y-5 sm:min-w-[400px]">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-[14px]">
          <span>Current estimate</span>
          <span>{formatEstimate(plan.currentEstimate, market)}</span>
        </div>
        <div className="flex items-center justify-between gap-2 text-[14px]">
          <span>Target estimate</span>
          <span>{formatEstimate(plan.targetEstimate, market)}</span>
        </div>
        <div className="flex items-center justify-between gap-2 text-[14px] font-semibold">
          <span>Achievable estimate</span>
          <span>{formatEstimate(plan.achievableEstimate, market)}</span>
        </div>
        <div className="flex items-center justify-between gap-2 text-[14px] font-semibold">
          <span>Estimated net spend</span>
          <span>{format(plan.estimatedNetSpend)}</span>
        </div>
        <div className="flex items-center justify-between gap-2 text-[14px]">
          <span>{maxNetSpend < 0n ? "Net received, at least" : "Net spend, at most"}</span>
          <span>{maxNetSpend < 0n ? formatBound(-maxNetSpend, "down") : formatBound(maxNetSpend, "up")}</span>
        </div>
        <div className="flex items-center justify-between gap-2 text-[14px]">
          <span>Out of your wallet at once, at most</span>
          <span>{formatBound(maxPeakCollateralUse, "up")}</span>
        </div>
        <div className="flex items-center justify-between gap-2 text-[14px] text-black-secondary">
          <span>Your limit</span>
          <span>{format(plan.userMaxCollateralToUse)}</span>
        </div>
      </div>

      {plan.isBudgetConstrained && (
        <Alert type="warning">
          Sized to stay within your limit at the worst prices it accepts. Raise the limit to reach your number.
        </Alert>
      )}

      {plan.isTargetConstrained && !plan.isBudgetConstrained && (
        <Alert type="info">The pools may not reach your exact number: their liquidity runs out first.</Alert>
      )}

      {plan.legEstimates.length > 0 && (
        <div className="space-y-2 text-[14px]">
          {isLoading && isExecuting && (
            <p className="text-[13px] text-black-secondary">
              Each step runs one at a time. Wait for confirmation before approving the next transaction in your wallet.
            </p>
          )}
          {plan.legEstimates.map((legEstimate, index) => {
            const status = legExecutionStatuses?.[index];
            const statusLabel = status ? getLegStatusLabel(status) : undefined;

            if (isExecuting && status) {
              return (
                <div
                  key={`${legEstimate.leg.kind}-${legEstimate.leg.outcomeIndex}-${index}`}
                  className="flex items-start gap-3 p-2 rounded bg-gray-50"
                >
                  <div className="flex-shrink-0 mt-0.5">
                    <LegExecutionStatusIcon status={status} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium">
                      {formatFillToEstimateLegPreview(legEstimate, index, market, collateral)}
                    </p>
                    {statusLabel && <p className="text-[12px] text-black-secondary mt-0.5">{statusLabel}</p>}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={`${legEstimate.leg.kind}-${legEstimate.leg.outcomeIndex}-${index}`}
                className="flex items-start justify-between gap-2"
              >
                <span>{formatFillToEstimateLegPreview(legEstimate, index, market, collateral)}</span>
              </div>
            );
          })}
        </div>
      )}

      {!isExecuting && plan.legs.length > 1 && (
        <Alert type="warning">
          {supports7702
            ? "The steps go through together. If one fails, none of them happens."
            : "The steps run in order. If one fails, the ones before it stay done and the rest do not run."}
        </Alert>
      )}

      {isFailed ? (
        <>
          <FailedOrderAlert order={order} statuses={legExecutionStatuses} />
          <div className="flex justify-end">
            <Button type="button" variant="secondary" text="Close" onClick={closeModal} />
          </div>
        </>
      ) : (
        <div className="flex gap-3 justify-end">
          <Button type="button" variant="secondary" text="Cancel" onClick={closeModal} disabled={isLoading} />
          <Button
            type="button"
            text={isLoading ? "Confirming..." : "Confirm"}
            disabled={isLoading || plan.legs.length === 0}
            isLoading={isLoading}
            onClick={onSubmit}
          />
        </div>
      )}
    </div>
  );
}
