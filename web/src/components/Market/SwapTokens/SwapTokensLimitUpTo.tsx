import { pickPoolForVolume } from "@/hooks/liquidity/pickPoolForVolume";
import { usePriceFromVolume } from "@/hooks/liquidity/usePriceUntilVolume";
import { useTicksData } from "@/hooks/liquidity/useTicksData";
import { useVolumeUntilPrice } from "@/hooks/liquidity/useVolumeUntilPrice";
import { useTrade } from "@/hooks/trade/useTrade";
import { useTradeConditions } from "@/hooks/trade/useTradeConditions";
import useDebounce from "@/hooks/useDebounce";
import { useGlobalState } from "@/hooks/useGlobalState";
import { useReviewedOrder } from "@/hooks/useReviewedOrder";
import { useMarketTradeDraft, useOnTradeDraftCleared } from "@/hooks/useTradeFormDraft";
import { NOT_ENOUGH_BALANCE_ERROR } from "@/lib/form-errors";
import { QuestionIcon } from "@/lib/icons";
import { getQuoteErrorText, isSwapTooLarge } from "@/lib/trade-widget";
import { displayNumber, isTwoStringsEqual } from "@/lib/utils";
import { toDecimalPrice } from "@seer-pm/order-book/v4";
import { useQuoteTrade } from "@seer-pm/react";
import { isTradingCredits } from "@seer-pm/sdk";
import { Market } from "@seer-pm/sdk";
import { decimalToFraction, encodeSqrtRatioX96 } from "@seer-pm/sdk";
import { type Token, getCollateralPerShare, getOutcomeTokenVolume } from "@seer-pm/sdk";
import { getActivePrimaryCollateral } from "@seer-pm/sdk";
import { type CompleteSetQuoteResult, TradeType } from "@seer-pm/sdk";
import { getSqrtRatioAtTick } from "@seer-pm/sdk/tick-math";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { formatUnits, parseUnits } from "viem";
import { Alert } from "../../Alert";
import { BridgeWidget } from "../../BridgeWidget";
import Button from "../../Form/Button";
import Input from "../../Form/Input";
import { SwapTokensConfirmation } from "./SwapTokensConfirmation";
import { TokenImage, TokenSelector } from "./TokenSelector";
import { PotentialReturn } from "./components/PotentialReturn";
import SwapButtons from "./components/SwapButtons";
import { AmountInput, BalanceText, SlippageRow, TradeField } from "./components/TradeFields";

interface SwapFormValues {
  type: "buy" | "sell";
  amount: string;
  amountOut: string;
  limitPrice: string;
}

interface SwapTokensLimitUptoProps {
  market: Market;
  outcomeIndex: number;
  outcomeToken: Token;
  fixedCollateral: Token | undefined;
  collateralOptions?: Token[];
  onCollateralChange?: (collateral: Token) => void;
  outcomeImage?: string;
  isInvalidOutcome: boolean;
  /** How the token names what is traded */
  sideName: string;
}

export function SwapTokensLimitUpto({
  market,
  outcomeIndex,
  outcomeToken,
  fixedCollateral,
  collateralOptions,
  onCollateralChange,
  outcomeImage,
  isInvalidOutcome,
  sideName,
}: SwapTokensLimitUptoProps) {
  const id = useId();
  const limitPriceRef = useRef<HTMLInputElement | null>(null);
  const { getDraft, setOutcomeDraft, clearDraft } = useMarketTradeDraft(market);
  // Read once: only the target price is kept, the amounts below are derived from it.
  const [draft] = useState(() => getDraft()?.limit?.[outcomeToken.address]);
  const [swapType, setSwapType] = useState<"buy" | "sell">("buy");
  const [tradeType, setTradeType] = useState(TradeType.EXACT_INPUT);
  const [isUseMax, setUseMax] = useState(false);
  const primaryCollateral = getActivePrimaryCollateral(market.chainId);
  const setPreferredCollateral = useGlobalState((state) => state.setPreferredCollateral);

  const { data: ticksByPool } = useTicksData(
    market,
    market.wrappedTokens.findIndex((x) => isTwoStringsEqual(x, outcomeToken.address)),
    fixedCollateral?.address,
  );
  const poolInfo = ticksByPool && pickPoolForVolume(ticksByPool)?.poolInfo;
  const currentSqrtPriceX96 = poolInfo ? (poolInfo.sqrtPriceX96 ?? getSqrtRatioAtTick(poolInfo.tick)) : 0n;
  const useFormReturn = useForm<SwapFormValues>({
    mode: "all",
    defaultValues: {
      type: "buy",
      amount: "",
      amountOut: "",
      limitPrice: draft?.limitPrice ?? "",
    },
  });

  const {
    register,
    reset,
    resetField,
    formState: { dirtyFields, errors },
    handleSubmit,
    watch,
    setValue,
    trigger,
  } = useFormReturn;

  const [amount, amountOut, limitPrice] = watch(["amount", "amountOut", "limitPrice"]);

  const limitErrorMessage = limitPrice && errors.limitPrice?.message;

  const {
    maxSlippage,
    account,
    parentMarket,
    isFetching,
    sharesToAssets,
    assetsToShares,
    buyToken,
    sellToken,
    showBridgeLink,
    isSecondaryCollateral,
    isPsm3Collateral,
    isFetchingBalance,
    balance,
    selectedCollateral,
  } = useTradeConditions({
    market,
    fixedCollateral,
    outcomeToken,
    swapType,
    tradeType,
    errors,
  });

  const debouncedAmount = useDebounce(amount, 500);
  const debouncedAmountOut = useDebounce(amountOut, 500);
  const debounceLimitPrice = useDebounce(limitPrice, 500);

  const volume = useVolumeUntilPrice(
    market,
    outcomeToken.address,
    swapType,
    debounceLimitPrice ? Number(debounceLimitPrice) : undefined,
    selectedCollateral.address,
  );

  const isTradingCreditsCollateral = isTradingCredits(market.chainId, selectedCollateral.address);

  // The market without its outcome index quotes the direct swap only: a complete-set route moves other pools
  const {
    data: quoteData,
    isLoading: quoteIsLoading,
    fetchStatus: quoteFetchStatus,
    error: quoteError,
  } = useQuoteTrade(
    market.chainId,
    account,
    tradeType === TradeType.EXACT_INPUT ? debouncedAmount : debouncedAmountOut,
    outcomeToken,
    selectedCollateral,
    swapType,
    tradeType,
    maxSlippage,
    market,
  );
  const limitPriceFromVolume = usePriceFromVolume(
    market,
    outcomeToken.address,
    swapType,
    getOutcomeTokenVolume(quoteData, swapType),
    selectedCollateral.address,
  );
  // Explicit values: the defaults were seeded from the draft, so a bare reset()
  // would put the traded target price back instead of clearing the form.
  useOnTradeDraftCleared(
    market,
    "limit",
    () => reset({ type: "buy", amount: "", amountOut: "", limitPrice: "" }),
    outcomeToken.address,
  );

  const {
    tradeTokens,
    approvals: { data: missingApprovals = [], isLoading: isLoadingApprovals },
  } = useTrade(
    account,
    quoteData?.trade,
    isTradingCreditsCollateral,
    async () => {
      clearDraft("limit", outcomeToken.address);
      dialog.close();
    },
    market,
    quoteData?.psm3Leg,
  );

  // What the quote answers: the amount received for an exact input, the amount paid for an exact output
  const quotedAmount = quoteData && quoteData.value > 0n ? formatUnits(quoteData.value, quoteData.decimals) : "";
  const receivedAmount = Number(tradeType === TradeType.EXACT_INPUT ? quotedAmount : amountOut);
  const collateralPerShare = getCollateralPerShare(quoteData, swapType);

  // The price, the amount it takes and the quote of that amount settle one after another
  const isSettling =
    (!isUseMax && limitPrice !== debounceLimitPrice) ||
    (tradeType === TradeType.EXACT_INPUT ? amount !== debouncedAmount : amountOut !== debouncedAmountOut);

  // The price is what the user typed and the size follows the pool, so a quote only replaces one of its size
  const size = tradeType === TradeType.EXACT_INPUT ? debouncedAmount : debouncedAmountOut;
  const dialog = useReviewedOrder<{
    quote: CompleteSetQuoteResult;
    size: string;
    collateral: Token;
    isTradingCredits: boolean;
  }>(
    "confirm-swap-modal",
    [selectedCollateral.address, swapType, tradeType, isUseMax ? `max ${amount}` : limitPrice],
    tradeTokens.isPending,
    (order) => {
      if (isSettling || quoteIsLoading) return undefined;
      if (!quoteData || size !== order.size) return null;
      return { ...order, quote: quoteData };
    },
  );
  const reviewed = dialog.order;

  const outcomeText = market.outcomes[outcomeIndex];
  // These are worth the primary collateral's assets, not its shares, which is what an outcome redeems for
  const isAssetCollateral = isSecondaryCollateral || isPsm3Collateral;
  // check if current token price higher than 1 (primary) collateral per token
  const isPriceTooHigh =
    market.type === "Generic" &&
    collateralPerShare * (isAssetCollateral ? assetsToShares : 1) > 1 &&
    swapType === "buy";

  // The amount is derived from the pool, not typed: it is empty while the quote is in flight
  // and a small one can come back in exponential notation, neither of which parseUnits accepts.
  const parsedAmount = useMemo(() => {
    try {
      return parseUnits(amount || "0", sellToken.decimals);
    } catch {
      return 0n;
    }
  }, [amount, sellToken.decimals]);
  // Reaching the target price costs more than the user holds: the swap can only be done up to
  // the balance. With an empty balance there is nothing to sell, so there is no partial swap either.
  const usePartialSwap = parsedAmount > balance;
  const hasNothingToSell = usePartialSwap && !isFetchingBalance && balance === 0n;

  const isBusy =
    tradeTokens.isPending || isSettling || (!!quotedAmount && quoteIsLoading) || isFetching || isLoadingApprovals;
  const isUnavailable = !quoteData?.value || !account || isPriceTooHigh || hasNothingToSell;

  const swapMax = () => {
    setUseMax(true);
    setTradeType(TradeType.EXACT_INPUT);
    setValue("amount", formatUnits(balance, sellToken.decimals), {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const openReview = () => {
    // Enter submits the form whatever its button shows
    if (!quoteData || isBusy || isUnavailable) return;
    if (usePartialSwap) return swapMax();
    if (missingApprovals.length > 0) return;
    dialog.open({
      quote: quoteData,
      size,
      collateral: selectedCollateral,
      isTradingCredits: isTradingCreditsCollateral,
    });
  };

  const renderButtons = () => {
    if (limitErrorMessage && limitErrorMessage !== "This field is required." && !isUseMax) {
      return <Button variant="primary" className="w-full" type="button" disabled={true} text={limitErrorMessage} />;
    }
    if (quoteData?.trade) {
      return (
        <SwapButtons
          trade={quoteData.trade}
          isDisabled={isUnavailable}
          // The size to approve and review is the balance, which is quoted once the user takes it
          missingApprovals={usePartialSwap ? [] : missingApprovals}
          isLoading={isBusy}
          text={hasNothingToSell ? NOT_ENOUGH_BALANCE_ERROR : usePartialSwap ? "Use my whole balance" : "Review order"}
        />
      );
    }

    if (quoteIsLoading && quoteFetchStatus === "fetching") {
      return <Button variant="primary" type="button" className="w-full" disabled={true} isLoading={true} text="" />;
    }
    return <Button variant="primary" className="w-full" type="button" disabled={true} text="Enter target price" />;
  };

  const checkPriceDirection = (value: number) => {
    if (value > 1 || Number.isNaN(value) || value <= 0 || !poolInfo) return undefined;
    const isOutcomeToken0 = isTwoStringsEqual(poolInfo.token0, outcomeToken.address);
    const [num, den] = decimalToFraction(isOutcomeToken0 ? value : 1 / value);
    const targetSqrtPriceX96 = encodeSqrtRatioX96(num, den);
    const isBuy =
      (isOutcomeToken0 && targetSqrtPriceX96 > currentSqrtPriceX96) ||
      (!isOutcomeToken0 && targetSqrtPriceX96 < currentSqrtPriceX96);
    return isBuy ? "buy" : "sell";
  };

  // useEffects

  useEffect(() => {
    dirtyFields["amount"] && trigger("amount");
  }, [balance]);

  useEffect(() => {
    setOutcomeDraft("limit", outcomeToken.address, { limitPrice, collateral: selectedCollateral.address });
  }, [outcomeToken.address, selectedCollateral.address, limitPrice, setOutcomeDraft]);

  // Clear the inputs when the traded pair changes. On the first render that is only when the
  // restored price was typed in another collateral. defaultValue "" because the form defaults
  // were seeded from that same draft.
  const pairKey = selectedCollateral.address;
  const pairKeyRef = useRef<string>(draft?.collateral ?? pairKey);
  useEffect(() => {
    if (pairKeyRef.current === pairKey) {
      return;
    }
    pairKeyRef.current = pairKey;
    resetField("limitPrice", { defaultValue: "" });
    resetField("amount");
    resetField("amountOut");
  }, [pairKey]);

  useEffect(() => {
    setValue(tradeType === TradeType.EXACT_INPUT ? "amountOut" : "amount", quotedAmount, {
      shouldValidate: true,
      shouldDirty: true,
    });
  }, [quoteData?.value]);

  // Runs before the effect below: a restored price can have its volume on the first render, and it has to stay
  useEffect(() => {
    if (isUseMax) return;
    setTradeType(TradeType.EXACT_INPUT);
    resetField("amount");
    resetField("amountOut");
  }, [isUseMax]);

  useEffect(() => {
    if (isUseMax) return;
    if (volume) {
      setTradeType(swapType === "buy" ? TradeType.EXACT_OUTPUT : TradeType.EXACT_INPUT);
      setValue(swapType === "buy" ? "amountOut" : "amount", volume.toString(), {
        shouldValidate: true,
        shouldDirty: true,
      });
    } else {
      setTradeType(TradeType.EXACT_INPUT);
      resetField("amount");
      resetField("amountOut");
    }
  }, [volume]);

  useEffect(() => {
    const priceDirection = checkPriceDirection(Number(debounceLimitPrice));
    if (!priceDirection) return;
    setSwapType(priceDirection);
    // A price restored from the draft is there before the pool it is measured against
  }, [debounceLimitPrice, poolInfo]);

  return (
    <>
      {reviewed && (
        <dialog.Modal
          title="Confirm Swap"
          content={
            <SwapTokensConfirmation
              trade={reviewed.quote.trade}
              quoteData={reviewed.quote}
              closeModal={dialog.close}
              isLoading={tradeTokens.isPending}
              onSubmit={async (trade) => {
                await tradeTokens.mutateAsync({
                  trade,
                  account: account!,
                  isTradingCredits: reviewed.isTradingCredits,
                  psm3Leg: reviewed.quote.psm3Leg,
                });
              }}
              collateral={reviewed.collateral}
              isTradingCredits={reviewed.isTradingCredits}
              outcomeToken={outcomeToken}
            />
          }
        />
      )}
      {/* An amount over the balance fails validation, and is then cut down to it */}
      <form onSubmit={handleSubmit(openReview, openReview)} className="space-y-5">
        <TradeField label="Target price" htmlFor={`${id}-limitPrice`}>
          <div className="min-w-0 flex-1">
            <Input
              id={`${id}-limitPrice`}
              autoComplete="off"
              type="number"
              step="any"
              min="0"
              {...register("limitPrice", {
                required: "This field is required.",
                validate: (v) => {
                  if (Number.isNaN(Number(v)) || Number(v) < 0) {
                    return "Limit price must be greater than 0.";
                  }
                },
                onChange: (e) => {
                  setUseMax(false);
                  const formattedValue = toDecimalPrice(e.target.value);
                  if (formattedValue !== undefined) {
                    setValue("limitPrice", formattedValue, {
                      shouldValidate: true,
                      shouldDirty: true,
                    });
                  }
                },
              })}
              ref={(el) => {
                limitPriceRef.current = el;
                register("limitPrice").ref(el);
              }}
              onWheel={(event) => {
                event.currentTarget.blur();
                requestAnimationFrame(() => {
                  limitPriceRef.current?.focus({ preventScroll: true });
                });
              }}
              value={isUseMax ? (limitPriceFromVolume?.toFixed(8) ?? "") : limitPrice}
              className="mk-tamount"
              placeholder="0"
              useFormReturn={useFormReturn}
              errorClassName="hidden"
            />
          </div>
          <TokenImage token={fixedCollateral ?? primaryCollateral} />
        </TradeField>
        <TradeField
          label="You will sell"
          htmlFor={`${id}-amount`}
          footer={
            account &&
            usePartialSwap &&
            !isFetchingBalance && (
              <p className="mk-tview">
                {hasNothingToSell
                  ? `You have no ${swapType === "sell" ? `${sideName} shares` : sellToken.symbol} for this order.`
                  : "That is more than your balance. Use all of it and the order stops short of your price."}
              </p>
            )
          }
          aside={
            <>
              <BalanceText
                token={swapType === "sell" ? { ...sellToken, symbol: "shares" } : sellToken}
                balance={balance}
                isLoading={isFetchingBalance}
              />
              {balance > 0n && (
                <button type="button" className="mk-link ml-2" onClick={swapMax}>
                  Max
                </button>
              )}
            </>
          }
        >
          <AmountInput amount={amount} round={isUseMax ? "down" : "up"}>
            <Input
              id={`${id}-amount`}
              autoComplete="off"
              type="number"
              step="any"
              min="0"
              {...register("amount", {
                required: "This field is required.",
                validate: (v) => {
                  if (Number.isNaN(Number(v)) || Number(v) < 0) {
                    return "Amount must be greater than 0.";
                  }

                  const val = parseUnits(v, sellToken.decimals);

                  if (account && val > balance) {
                    return NOT_ENOUGH_BALANCE_ERROR;
                  }

                  return true;
                },

                onChange: () => {
                  setTradeType(TradeType.EXACT_INPUT);
                },
              })}
              disabled
              className="mk-tamount"
              placeholder="0"
              useFormReturn={useFormReturn}
              errorClassName="hidden"
            />
          </AmountInput>
          <TokenSelector
            type="sell"
            {...{
              sellToken,
              buyToken,
              selectedCollateral,
              market,
              fixedCollateral,
              setPreferredCollateral,
              collateralOptions,
              onCollateralChange,
              parentMarket,
              outcomeIndex,
              outcomeImage,
              isInvalidOutcome,
              outcomeText,
              sideName,
            }}
          />
        </TradeField>
        <TradeField label="To receive" htmlFor={`${id}-amountOut`}>
          <AmountInput amount={amountOut} round={"down"}>
            <Input
              id={`${id}-amountOut`}
              autoComplete="off"
              type="number"
              step="any"
              min="0"
              {...register("amountOut", {
                onChange: () => {
                  setTradeType(TradeType.EXACT_OUTPUT);
                },
              })}
              className="mk-tamount"
              placeholder="0"
              disabled
              useFormReturn={useFormReturn}
            />
          </AmountInput>
          <TokenSelector
            type="buy"
            {...{
              sellToken,
              buyToken,
              selectedCollateral,
              market,
              fixedCollateral,
              setPreferredCollateral,
              collateralOptions,
              onCollateralChange,
              parentMarket,
              outcomeIndex,
              outcomeImage,
              isInvalidOutcome,
              outcomeText,
              sideName,
            }}
          />
        </TradeField>
        {showBridgeLink && <BridgeWidget toChainId={market.chainId} />}
        <div className="mk-tquote">
          <div className="mk-trow">
            Avg price
            {quoteIsLoading || isFetching ? (
              <div className="shimmer-container ml-2 w-[100px]" />
            ) : (
              <div className="flex items-center gap-2">
                {displayNumber(collateralPerShare)} {selectedCollateral.symbol}
                {isAssetCollateral && (
                  <span className="tooltip">
                    <p className="tooltiptext">
                      {(collateralPerShare * assetsToShares).toFixed(3)} {primaryCollateral.symbol}
                    </p>
                    <QuestionIcon fill="#9747FF" />
                  </span>
                )}
              </div>
            )}
          </div>
          <PotentialReturn
            {...{
              swapType,
              isSecondaryCollateral: isAssetCollateral,
              selectedCollateral,
              sharesToAssets,
              assetsToShares,
              outcomeText,
              outcomeToken,
              market,
              quoteIsLoading,
              isFetching,
              amount,
              receivedAmount,
              collateralPerShare,
              tradeType,
            }}
          />
        </div>

        {isPsm3Collateral && (
          <Alert type="info">
            Limit orders are not available with {selectedCollateral.symbol}. Use market swap instead.
          </Alert>
        )}

        {isPriceTooHigh && (
          <Alert type="warning">
            Price exceeds 1 {isAssetCollateral ? primaryCollateral.symbol : selectedCollateral.symbol} per share. Try to
            reduce the input price.
          </Alert>
        )}
        {quoteError && (
          <Alert type="error">
            {quoteError.message === "No route found"
              ? swapType === "sell"
                ? `Not enough liquidity to sell ${outcomeText} right now.`
                : "Not enough liquidity. Try to reduce the input price."
              : isSwapTooLarge(quoteError)
                ? "This pool cannot reach that price in one order. Try one closer to the current price."
                : getQuoteErrorText(quoteError)}
          </Alert>
        )}

        <SlippageRow />
        {renderButtons()}
      </form>
    </>
  );
}
