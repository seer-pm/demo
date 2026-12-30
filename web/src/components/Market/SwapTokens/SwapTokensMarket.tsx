import { useTrade } from "@/hooks/trade/useTrade";
import useDebounce from "@/hooks/useDebounce";
import { useModal } from "@/hooks/useModal";

import { usePriceFromVolume } from "@/hooks/liquidity/usePriceUntilVolume";
import { useCollateralUsd } from "@/hooks/trade/useCollateralUsd";
import { useMintToCover } from "@/hooks/trade/useMintToCover";
import { useTradeConditions } from "@/hooks/trade/useTradeConditions";
import { useGlobalState } from "@/hooks/useGlobalState";
import { useMarketTradeDraft, useOnTradeDraftCleared } from "@/hooks/useTradeFormDraft";
import { NOT_ENOUGH_BALANCE_ERROR } from "@/lib/form-errors";
import { QuestionIcon, SwapIcon } from "@/lib/icons";
import { formatLeftoverList, summarizeLeftovers } from "@/lib/leftovers";
import { isDraftForOutcome } from "@/lib/trade-draft";
import { displayNumber, isUndefined } from "@/lib/utils";
import { useQuoteTrade } from "@seer-pm/react";
import { isMintToCoverEligible, isTradingCredits } from "@seer-pm/sdk";
import { Market } from "@seer-pm/sdk";
import { type Token, getCollateralPerShare, getOutcomeTokenVolume } from "@seer-pm/sdk";
import { getActivePrimaryCollateral } from "@seer-pm/sdk";
import { type AmmTrade, TradeType } from "@seer-pm/sdk";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { formatUnits, parseUnits, zeroAddress } from "viem";
import { Alert } from "../../Alert";
import { BridgeWidget } from "../../BridgeWidget";
import Button from "../../Form/Button";
import Input from "../../Form/Input";
import { SwapTokensConfirmation } from "./SwapTokensConfirmation";
import { TokenSelector } from "./TokenSelector";
import { MintToCoverNotice } from "./components/MintToCoverNotice";
import { PotentialReturn } from "./components/PotentialReturn";
import SwapButtons from "./components/SwapButtons";
import { AmountInput, BalanceText, QuickAmounts, SlippageRow, TradeField } from "./components/TradeFields";

interface SwapFormValues {
  type: "buy" | "sell";
  amount: string;
  amountOut: string;
}

interface SwapTokensMarketProps {
  market: Market;
  outcomeIndex: number;
  outcomeToken: Token;
  fixedCollateral: Token | undefined;
  collateralOptions?: Token[];
  onCollateralChange?: (collateral: Token) => void;
  outcomeImage?: string;
  isInvalidOutcome: boolean;
  /** How the review button names what is traded */
  sideName: string;
  /** What to trade, above the amounts */
  renderTop?: (side: { swapType: "buy" | "sell"; setSwapType: (swapType: "buy" | "sell") => void }) => ReactNode;
  /** What the trade pays, in place of the potential return */
  renderSummary?: (summary: TradeSummary) => ReactNode;
}

/** What the current amounts trade, for the summary each kind of market writes under them. */
export interface TradeSummary {
  swapType: "buy" | "sell";
  shares: number;
  /** Paid on a buy, received on a sell */
  collateral: number;
  collateralSymbol: string;
  /** What a share that wins everything pays, in the collateral of the trade */
  payoutPerShare: number;
  hasQuote: boolean;
  isLoading: boolean;
  /** On a child market, what has to happen in the markets above it for the shares to pay at all */
  condition: string | undefined;
}

function getParentCondition(market: Market, parentMarkets: Market[] | undefined): string | undefined {
  if (market.type !== "Generic" || market.parentMarket.id === zeroAddress) return undefined;
  const outcome = parentMarkets?.[0]?.outcomes[Number(market.parentOutcome)];
  const parent = outcome ? `the parent market resolves to ${outcome}` : "the parent market resolves to this branch";
  return (parentMarkets?.length ?? 0) > 1 ? `${parent}, and so on up to the first market` : parent;
}

export function SwapTokensMarket({
  market,
  outcomeIndex,
  outcomeToken,
  fixedCollateral,
  collateralOptions,
  onCollateralChange,
  outcomeImage,
  isInvalidOutcome,
  sideName,
  renderTop,
  renderSummary,
}: SwapTokensMarketProps) {
  const id = useId();
  const amountRef = useRef<HTMLInputElement | null>(null);
  const amountOutRef = useRef<HTMLInputElement | null>(null);
  const { getDraft, setDraft, clearDraft } = useMarketTradeDraft(market);
  // Read once: from here on this panel owns the values and writes them back to the draft.
  // A draft typed against another outcome is ignored: the amounts would not mean the same thing.
  const [draft] = useState(() => {
    const marketDraft = getDraft()?.market;
    return isDraftForOutcome(marketDraft, outcomeToken.address) ? marketDraft : undefined;
  });
  const [tradeType, setTradeType] = useState(draft?.tradeType ?? TradeType.EXACT_INPUT);
  const [swapType, setSwapType] = useState<"buy" | "sell">(draft?.swapType ?? "buy");
  const setPreferredCollateral = useGlobalState((state) => state.setPreferredCollateral);
  const primaryCollateral = getActivePrimaryCollateral(market.chainId);
  const useFormReturn = useForm<SwapFormValues>({
    mode: "all",
    defaultValues: {
      type: draft?.swapType ?? "buy",
      amount: draft?.amount ?? "",
      amountOut: draft?.amountOut ?? "",
    },
  });

  const {
    register,
    reset,
    formState: { isValid, dirtyFields, errors },
    handleSubmit,
    watch,
    setValue,
    trigger,
    setFocus,
    resetField,
  } = useFormReturn;

  const [amount, amountOut] = watch(["amount", "amountOut"]);

  // Explicit values: the defaults were seeded from the draft, so a bare reset()
  // would put the traded amount back instead of clearing the form.
  useOnTradeDraftCleared(market, "market", () => reset({ type: swapType, amount: "", amountOut: "" }));

  const {
    Modal: ConfirmSwapModal,
    openModal: openConfirmSwapModal,
    closeModal: closeConfirmSwapModal,
  } = useModal("confirm-swap-modal");

  const {
    maxSlippage,
    account,
    parentMarket,
    parentMarkets,
    isFetching,
    sharesToAssets,
    assetsToShares,
    buyToken,
    sellToken,
    showBridgeLink,
    isSecondaryCollateral,
    isPsm3Collateral,
    amountErrorMessage,
    isFetchingBalance,
    balance,
    collateralBalance,
    selectedCollateral,
  } = useTradeConditions({
    market,
    fixedCollateral,
    outcomeToken,
    swapType,
    tradeType,
    errors,
  });

  const usdPerCollateral = useCollateralUsd(selectedCollateral, market.chainId);

  const debouncedAmount = useDebounce(amount, 500);
  const debouncedAmountOut = useDebounce(amountOut, 500);

  const isTradingCreditsCollateral = isTradingCredits(market.chainId, selectedCollateral.address);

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
    outcomeIndex,
  );

  const mintToCover = useMintToCover({
    market,
    parentMarkets,
    outcomeIndex,
    selectedCollateral,
    outcomeToken,
    swapType,
    tradeType,
    account,
    amount,
    balance,
    collateralBalance,
    quoteData,
  });
  const isMintToCover = mintToCover.kind === "ready";
  const mintToCoverLeftovers =
    mintToCover.kind === "ready" ? (mintToCover.quote.completeSetLeg?.leftoverTokens ?? []) : [];
  // Everything downstream of the quote (trade, approvals, confirmation) must see the composite
  // route, not the plain sell it was derived from.
  const effectiveQuote = mintToCover.kind === "ready" ? mintToCover.quote : quoteData;

  const parsedAmount = useMemo(() => {
    try {
      return parseUnits(amount || "0", sellToken.decimals);
    } catch {
      return 0n;
    }
  }, [amount, sellToken.decimals]);
  const hasShortfall = parsedAmount > balance;

  // Whether a shortfall could be minted, decided without waiting for a quote so that
  // react-hook-form can answer synchronously while the quote is still in flight.
  const canMintShortfall =
    hasShortfall &&
    collateralBalance >= parsedAmount - balance &&
    isMintToCoverEligible({ market, parentMarkets, outcomeIndex, selectedCollateral, swapType, tradeType, account });
  const canMintShortfallRef = useRef(canMintShortfall);
  canMintShortfallRef.current = canMintShortfall;

  const {
    tradeTokens,
    approvals: { data: missingApprovals = [], isLoading: isLoadingApprovals },
  } = useTrade(
    account,
    effectiveQuote?.trade,
    isTradingCreditsCollateral,
    async () => {
      clearDraft("market", outcomeToken.address);
      closeConfirmSwapModal();
    },
    market,
    effectiveQuote?.psm3Leg,
    effectiveQuote?.completeSetLeg,
  );

  const onSubmit = async (trade: AmmTrade) => {
    await tradeTokens.mutateAsync({
      trade,
      account: account!,
      isTradingCredits: isTradingCreditsCollateral,
      psm3Leg: effectiveQuote?.psm3Leg,
      completeSetLeg: effectiveQuote?.completeSetLeg,
    });
  };

  // calculate price per share
  const receivedAmount =
    tradeType === TradeType.EXACT_INPUT
      ? quoteData
        ? Number(formatUnits(quoteData.value, quoteData.decimals))
        : 0
      : Number(amountOut);

  const collateralPerShare = useMemo(() => {
    if (!quoteData) {
      return 0;
    }
    if (quoteData.route === "mintSell" && swapType === "buy") {
      const tokensOut = Number(formatUnits(quoteData.value, quoteData.decimals));
      return tokensOut > 0 ? Number(quoteData.sellAmount) / tokensOut : 0;
    }
    if (quoteData.route === "buyMerge" && swapType === "sell") {
      const tokensIn = Number(quoteData.sellAmount);
      const collateralOut = Number(formatUnits(quoteData.value, quoteData.decimals));
      return tokensIn > 0 ? collateralOut / tokensIn : 0;
    }
    return getCollateralPerShare(quoteData, swapType);
  }, [quoteData, swapType]);

  // The quote answers the debounced amount, so it is not the order on screen until that catches up
  const isSettling =
    tradeType === TradeType.EXACT_INPUT ? amount !== debouncedAmount : amountOut !== debouncedAmountOut;

  const outcomeText = market.outcomes[outcomeIndex];
  // check if current token price higher than 1 (primary) collateral per token
  const isPriceTooHigh =
    market.type === "Generic" &&
    collateralPerShare * (isSecondaryCollateral ? assetsToShares : 1) > 1 &&
    swapType === "buy";

  const limitPriceFromVolume = usePriceFromVolume(
    market,
    outcomeToken.address,
    swapType,
    getOutcomeTokenVolume(quoteData, swapType),
    selectedCollateral.address,
  );
  const resetInputs = () => {
    // defaultValue "": the form defaults were seeded from the draft, so resetting a
    // field to its default would bring the restored amount back instead of clearing it.
    resetField("amount", { defaultValue: "" });
    resetField("amountOut", { defaultValue: "" });
  };

  const shares = swapType === "buy" ? receivedAmount : Number(amount) || 0;
  const summary: TradeSummary = {
    swapType,
    shares,
    // The pool quotes a PSM3 token's trade in the primary collateral, so its price is not in the token paid
    collateral: swapType === "sell" ? receivedAmount : isPsm3Collateral ? Number(amount) : collateralPerShare * shares,
    collateralSymbol: selectedCollateral.symbol,
    payoutPerShare: isSecondaryCollateral || isPsm3Collateral ? sharesToAssets : 1,
    hasQuote: !!quoteData && quoteData.value > 0n && Number(amount) > 0,
    isLoading: quoteIsLoading || isFetching,
    condition: getParentCondition(market, parentMarkets),
  };

  const renderButtons = () => {
    if (amountErrorMessage && amountErrorMessage !== "This field is required.") {
      return <Button variant="primary" className="w-full" type="button" disabled={true} text={amountErrorMessage} />;
    }
    if (effectiveQuote?.trade) {
      return (
        <SwapButtons
          account={account}
          trade={effectiveQuote.trade}
          isDisabled={
            isUndefined(effectiveQuote?.value) ||
            effectiveQuote?.value === 0n ||
            !account ||
            !isValid ||
            tradeTokens.isPending ||
            isPriceTooHigh ||
            (hasShortfall && !isMintToCover)
          }
          text={`Review order: ${isMintToCover ? "mint and sell" : swapType} ${sideName}`}
          missingApprovals={missingApprovals}
          isLoading={
            tradeTokens.isPending ||
            isSettling ||
            (!isUndefined(quoteData?.value) && quoteData.value > 0n && quoteIsLoading) ||
            isFetching ||
            isLoadingApprovals
          }
        />
      );
    }

    if (quoteIsLoading && quoteFetchStatus === "fetching") {
      return <Button variant="primary" type="button" className="w-full" disabled={true} isLoading={true} text="" />;
    }
    return <Button variant="primary" className="w-full" type="button" disabled={true} text="Enter an amount" />;
  };

  // useEffects

  useEffect(() => {
    // Re-validate once the balance is known. An amount restored from the draft was
    // never typed, so it is not dirty: check the value itself, or the Swap button
    // would stay disabled until the user touches the field.
    if (!isFetchingBalance && (dirtyFields["amount"] || amount)) {
      trigger("amount");
    }
  }, [balance, isFetchingBalance, collateralBalance, canMintShortfall]);

  useEffect(() => {
    setDraft({ market: { outcomeToken: outcomeToken.address, swapType, tradeType, amount, amountOut } });
  }, [outcomeToken.address, swapType, tradeType, amount, amountOut, setDraft]);

  // Clear the inputs when the traded pair changes, but never on the first render:
  // that would throw away the draft we just restored.
  const pairKey = `${swapType}-${selectedCollateral.address}-${outcomeToken.address}`;
  const pairKeyRef = useRef(pairKey);
  useEffect(() => {
    if (pairKeyRef.current === pairKey) {
      return;
    }
    pairKeyRef.current = pairKey;
    resetInputs();
  }, [pairKey]);

  const hasQuotedRef = useRef(false);
  useEffect(() => {
    // Before the first quote lands there is nothing to derive from: leave the restored
    // draft alone instead of blanking it out.
    if (!hasQuotedRef.current && isUndefined(quoteData?.value)) {
      return;
    }
    hasQuotedRef.current = true;
    if (tradeType === TradeType.EXACT_INPUT) {
      setValue("amountOut", receivedAmount ? receivedAmount.toString() : "", {
        shouldValidate: true,
        shouldDirty: true,
      });
    } else {
      setValue("amount", quoteData ? formatUnits(quoteData.value, quoteData.decimals) : "", {
        shouldValidate: true,
        shouldDirty: true,
      });
    }
  }, [quoteData?.value]);

  return (
    <>
      <ConfirmSwapModal
        title="Confirm Swap"
        content={
          <SwapTokensConfirmation
            trade={effectiveQuote?.trade}
            quoteData={effectiveQuote}
            closeModal={closeConfirmSwapModal}
            reset={() => reset()}
            isLoading={tradeTokens.isPending}
            onSubmit={onSubmit}
            collateral={selectedCollateral}
            originalAmount={amount}
            isTradingCredits={isTradingCreditsCollateral}
            outcomeToken={outcomeToken}
          />
        }
      />
      <form onSubmit={handleSubmit(() => !isSettling && openConfirmSwapModal())} className="space-y-5">
        {renderTop?.({ swapType, setSwapType })}
        <div>
          <TradeField
            label="You pay"
            htmlFor={`${id}-amount`}
            aside={<BalanceText token={sellToken} balance={balance} isLoading={isFetchingBalance} />}
            onBoxClick={() => setFocus("amount")}
            footer={
              <QuickAmounts
                amount={amount}
                onChange={(value) => {
                  setTradeType(TradeType.EXACT_INPUT);
                  setValue("amount", value, { shouldValidate: true, shouldDirty: true });
                  requestAnimationFrame(() => {
                    if (amountRef.current) {
                      amountRef.current.scrollLeft = 0;
                    }
                  });
                }}
                token={sellToken}
                balance={balance}
                usdPerToken={swapType === "buy" ? usdPerCollateral : undefined}
              />
            }
          >
            <AmountInput amount={amount} round={tradeType === TradeType.EXACT_OUTPUT ? "up" : undefined}>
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

                    if (account && val > balance && !canMintShortfallRef.current) {
                      return NOT_ENOUGH_BALANCE_ERROR;
                    }

                    return true;
                  },
                })}
                ref={(el) => {
                  amountRef.current = el;
                  register("amount").ref(el);
                }}
                onWheel={(event) => {
                  event.currentTarget.blur();
                  requestAnimationFrame(() => {
                    amountRef.current?.focus({ preventScroll: true });
                  });
                }}
                onChange={(e) => {
                  setTradeType(TradeType.EXACT_INPUT);
                  register("amount").onChange(e);
                }}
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
              }}
            />
          </TradeField>
          <div className="mk-tflip-row">
            <button
              type="button"
              onClick={() => {
                setSwapType((state) => (state === "buy" ? "sell" : "buy"));
                setFocus("amount");
              }}
              className="mk-tflip"
              aria-label="Switch between buy and sell"
            >
              <SwapIcon />
            </button>
          </div>
          <TradeField
            label="You will get"
            htmlFor={`${id}-amountOut`}
            aside="≈"
            onBoxClick={() => setFocus("amountOut")}
            footer={
              isMintToCover &&
              mintToCoverLeftovers.length > 0 && (
                // One summary line: the full breakdown is in the notice below and in the confirmation
                <p className="mk-tview truncate" title={formatLeftoverList(mintToCoverLeftovers)}>
                  + {summarizeLeftovers(mintToCoverLeftovers, market.id)}
                </p>
              )
            }
          >
            <AmountInput amount={amountOut} round={tradeType === TradeType.EXACT_INPUT ? "down" : undefined}>
              <Input
                id={`${id}-amountOut`}
                autoComplete="off"
                type="number"
                step="any"
                min="0"
                {...register("amountOut")}
                onChange={(e) => {
                  setTradeType(TradeType.EXACT_OUTPUT);
                  register("amountOut").onChange(e);
                }}
                ref={(el) => {
                  amountOutRef.current = el;
                  register("amountOut").ref(el);
                }}
                onWheel={(event) => {
                  event.currentTarget.blur();
                  requestAnimationFrame(() => {
                    amountOutRef.current?.focus({ preventScroll: true });
                  });
                }}
                className="mk-tamount"
                placeholder="0"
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
              }}
            />
          </TradeField>
        </div>
        {showBridgeLink && <BridgeWidget toChainId={market.chainId} />}
        <div className="mk-tquote">
          <div className="mk-trow">
            Avg price
            {quoteIsLoading || isFetching ? (
              <div className="shimmer-container ml-2 w-[100px]" />
            ) : (
              <div className="flex items-center gap-2">
                {displayNumber(collateralPerShare, 3)} {selectedCollateral.symbol}
                {isSecondaryCollateral && (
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

          {!!limitPriceFromVolume && (
            <div className="mk-trow">
              Price after {swapType}
              {quoteIsLoading || isFetching ? (
                <div className="shimmer-container ml-2 w-[100px]" />
              ) : (
                <div className="flex items-center gap-2">
                  {(isSecondaryCollateral ? limitPriceFromVolume * sharesToAssets : limitPriceFromVolume).toFixed(3)}{" "}
                  {selectedCollateral.symbol}
                  {isSecondaryCollateral && (
                    <span className="tooltip">
                      <p className="tooltiptext">
                        {limitPriceFromVolume.toFixed(3)} {primaryCollateral.symbol}
                      </p>
                      <QuestionIcon fill="#9747FF" />
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {renderSummary ? (
            renderSummary(summary)
          ) : (
            <PotentialReturn
              {...{
                swapType,
                isSecondaryCollateral,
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
          )}
        </div>

        <MintToCoverNotice status={mintToCover} collateral={selectedCollateral} outcomeText={outcomeText} />
        {isPriceTooHigh && (
          <Alert type="warning">
            Price exceeds 1 {isSecondaryCollateral ? primaryCollateral.symbol : selectedCollateral.symbol} per share.
            Try to reduce the input amount.
          </Alert>
        )}
        {quoteError && (
          <Alert type="error">
            {quoteError.message
              ? quoteError.message === "No route found"
                ? swapType === "sell"
                  ? `Not enough liquidity to sell ${outcomeText} right now.`
                  : "Not enough liquidity. Try to reduce the input amount."
                : quoteError.message
              : "Error when quoting price"}
          </Alert>
        )}

        <SlippageRow />
        {renderButtons()}
      </form>
    </>
  );
}
