import {
  type FillToEstimateOrder as Order,
  useFillToEstimateTrade,
} from "@/hooks/fill-to-estimate/useFillToEstimateTrade";
import { useReviewedOrder } from "@/hooks/useReviewedOrder";
import { getQuoteErrorText, isSwapTooLarge } from "@/lib/trade-widget";
import type { FillToEstimatePlan, Market, Token } from "@seer-pm/sdk";
import { useEffect, useRef } from "react";
import { useAccount } from "wagmi";
import Button from "../../Form/Button";
import { SwitchChainButtonWrapper } from "../../Form/SwitchChainButtonWrapper";
import { FillToEstimateConfirmation } from "./FillToEstimateConfirmation";
import { SlippageRow } from "./components/TradeFields";

/** The slippage, the review button and the confirmation of an order that mints, sells and buys in several steps. */
export function FillToEstimateOrder({
  market,
  collateral,
  limit,
  buildPlan,
  inputs,
  isLoading,
  unavailable,
  isPartial,
  onTraded,
}: {
  market: Market;
  collateral: Token;
  /** The most the order may have out of the wallet at any point */
  limit: bigint;
  /** Undefined while there is no order to review */
  buildPlan: ((maxCollateralToUse: bigint) => FillToEstimatePlan | undefined) | undefined;
  /** What the user typed; a change makes it another order */
  inputs: (string | number | undefined)[];
  isLoading: boolean;
  /** Why the order cannot be reviewed, in place of the button's text */
  unavailable: string | undefined;
  isPartial: boolean;
  onTraded: () => void;
}) {
  const { address: account } = useAccount();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { review, trade, legExecutionStatuses, clear } = useFillToEstimateTrade(() => {
    dialog.close();
    clear();
    onTraded();
  });
  const dialog = useReviewedOrder<Order>("fill-to-estimate-confirm", [collateral.address, ...inputs], trade.isPending);

  // An error or a failed order says nothing about the next one
  useEffect(() => {
    if (!trade.isPending) clear();
  }, [dialog.key]);

  const openReview = async () => {
    if (!buildPlan || !account) return;
    const { key } = dialog;
    const order = await review
      .mutateAsync({ market, account, collateralToken: collateral, limit, buildPlan })
      .catch(() => undefined); // shown below
    if (order) dialog.open(order, key);
  };

  return (
    <>
      {dialog.order && (
        <dialog.Modal
          title="Check your order"
          content={
            <FillToEstimateConfirmation
              closeModal={() => {
                dialog.close();
                clear();
                // The button lost the focus while it was disabled to quote, so the dialog cannot give it back
                buttonRef.current?.focus();
              }}
              order={dialog.order}
              isLoading={trade.isPending}
              isFailed={trade.isError}
              legExecutionStatuses={legExecutionStatuses}
              onSubmit={() => trade.mutate(dialog.order!)}
            />
          }
        />
      )}
      {review.error && (
        <p className="mk-twarn" role="alert">
          {review.error.message === "No route found"
            ? "Not enough liquidity in the pools for that amount."
            : isSwapTooLarge(review.error)
              ? "The pools cannot take that much in one order. Try a smaller amount."
              : getQuoteErrorText(review.error)}
        </p>
      )}
      <SlippageRow />
      <SwitchChainButtonWrapper chainId={market.chainId}>
        <Button
          ref={buttonRef}
          className="w-full"
          text={unavailable ?? (isPartial ? "Review order: part of the way" : "Review order")}
          disabled={!!unavailable || !buildPlan || !account}
          isLoading={isLoading || review.isPending || trade.isPending}
          onClick={openReview}
        />
      </SwitchChainButtonWrapper>
    </>
  );
}
