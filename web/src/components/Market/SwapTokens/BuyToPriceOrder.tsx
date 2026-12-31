import type { useBuyToPrice } from "@/hooks/trade/useBuyToPrice";
import { useReviewedOrder } from "@/hooks/useReviewedOrder";
import { NOT_ENOUGH_BALANCE_ERROR } from "@/lib/form-errors";
import { getQuoteErrorText, isSwapTooLarge } from "@/lib/trade-widget";
import { parseAmount } from "@/lib/utils";
import type { AmmTrade, Token } from "@seer-pm/sdk";
import { useAccount } from "wagmi";
import Button from "../../Form/Button";
import { SwapTokensConfirmation } from "./SwapTokensConfirmation";
import SwapButtons from "./components/SwapButtons";
import { SlippageRow } from "./components/TradeFields";

/** The slippage, the review button and the confirmation of a `useBuyToPrice` order. */
export function BuyToPriceOrder({
  order,
  collateral,
  budget,
  target,
  balance,
}: {
  order: ReturnType<typeof useBuyToPrice>;
  collateral: Token;
  budget: string;
  /** The number the user typed */
  target: number;
  /** Undefined while it is not known */
  balance: bigint | undefined;
}) {
  const { address: account } = useAccount();
  const { quote, tradeTokens, isQuoting } = order;
  // The outcome is an input too: a yes/no market buys the other side when its price crosses the target
  const {
    Modal,
    order: reviewed,
    open,
    close,
  } = useReviewedOrder<{ trade: AmmTrade; spend: string; outcomeToken: Token; collateral: Token }>(
    "confirm-target-modal",
    [collateral.address, order.outcomeToken.address, target, budget],
    tradeTokens.isPending,
    (current) => {
      if (isQuoting) return undefined;
      // The spend follows the pool, so the same number and budget can come to another purchase, or to none
      if (!quote || order.error || order.spend !== current.spend) return null;
      return { ...current, trade: quote.trade };
    },
  );
  const isOverBalance = !!account && balance !== undefined && parseAmount(budget, collateral.decimals) > balance;

  const renderButton = () => {
    if (isOverBalance) return <Button className="w-full" disabled text={NOT_ENOUGH_BALANCE_ERROR} />;
    if (quote?.trade) {
      return (
        <SwapButtons
          trade={quote.trade}
          isDisabled={!account || balance === undefined || quote.value === 0n}
          isLoading={tradeTokens.isPending || isQuoting || order.isLoadingApprovals}
          missingApprovals={order.missingApprovals}
          text={order.isPartial ? "Review order: part of the way" : "Review order"}
        />
      );
    }
    if (order.spend && isQuoting) return <Button className="w-full" disabled isLoading text="" />;
    return <Button className="w-full" disabled text={Number(budget) > 0 ? "Review order" : "Enter an amount"} />;
  };

  return (
    <>
      {reviewed && (
        <Modal
          title="Check your order"
          content={
            <SwapTokensConfirmation
              trade={reviewed.trade}
              closeModal={close}
              isLoading={tradeTokens.isPending}
              onSubmit={async (trade) => {
                await tradeTokens.mutateAsync({ trade, account: account!, isTradingCredits: false });
                close();
              }}
              collateral={reviewed.collateral}
              isTradingCredits={false}
              outcomeToken={reviewed.outcomeToken}
            />
          }
        />
      )}
      {order.error && (
        <p className="mk-twarn" role="alert">
          {order.error.message === "No route found"
            ? "Not enough liquidity in this pool for that amount."
            : isSwapTooLarge(order.error)
              ? "This pool cannot take that much in one order. Try a smaller amount."
              : getQuoteErrorText(order.error)}
        </p>
      )}
      <SlippageRow />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (quote?.trade && !isQuoting && !isOverBalance) {
            open({ trade: quote.trade, spend: order.spend, outcomeToken: order.outcomeToken, collateral });
          }
        }}
      >
        {renderButton()}
      </form>
    </>
  );
}
