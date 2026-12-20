"use client";

import { Alert } from "@/components/Alert";
import Button from "@/components/Form/Button";
import Input from "@/components/Form/Input";
import { CollateralDropdown } from "@/components/Market/CollateralDropdown";
import { useFullSusdsRate, useSusdsPoolQuote, useSusdsPoolStatus, useSusdsPoolSwap } from "@/hooks/useSusdsPoolSwap";
import { optimism } from "@/lib/chains";
import { paths } from "@/lib/paths";
import {
  MIN_RECEIVED_BPS,
  OPTIMISM_SUSDS,
  OPTIMISM_USDC,
  SwapDirection,
  formatPriceImpact,
  formatTokenAmount,
  getSwapDirection,
  getSwapTokens,
} from "@/lib/susds-uniswap-pool";
import { displayBalance } from "@/lib/utils";
import { useTokenBalance } from "@seer-pm/react";
import { Token } from "@seer-pm/sdk";
import clsx from "clsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { formatUnits, parseUnits } from "viem";
import { useAccount } from "wagmi";

const TOKENS: Token[] = [OPTIMISM_USDC, OPTIMISM_SUSDS];

/**
 * The other way in and out of sUSDS on Optimism: Sky's native bridge with Ethereum. No limit, but slower.
 * `forLargerAmount` when the pool works, just not for an amount this large.
 */
function NativeBridgeNote({ direction, forLargerAmount }: { direction: SwapDirection; forLargerAmount: boolean }) {
  const isBuy = direction === "buySUSDS";
  const lead = forLargerAmount ? "For a larger amount:" : "Prefer to bridge?";
  const link = (
    <a
      href={paths.superbridgeSUSDS(isBuy ? "toOptimism" : "toEthereum")}
      target="_blank"
      rel="noopener noreferrer"
      className="text-purple-primary"
    >
      native bridge
    </a>
  );
  return (
    <p className="text-[14px] text-base-content/70">
      {isBuy ? (
        <>
          {lead} {forLargerAmount ? "convert" : "Convert"} to sUSDS on Ethereum (connect to Ethereum on this page), then
          move it here through the {link}.
        </>
      ) : (
        <>
          {lead} {forLargerAmount ? "move" : "Move"} your sUSDS to Ethereum through the {link} (about 7 days), then
          convert it on this page.
        </>
      )}
    </p>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-base-content/70">{label}</dt>
      <dd className="font-semibold text-right">{value}</dd>
    </div>
  );
}

/** USDC <-> sUSDS on Optimism, through the Uniswap pool. */
export function OptimismSwapWidget() {
  const chainId = optimism.id;
  const [direction, setDirection] = useState<SwapDirection>("buySUSDS");
  const { tokenIn, tokenOut } = getSwapTokens(direction);

  const { address } = useAccount();
  const {
    data: knownBalance,
    isFetching: isFetchingPayBalance,
    isError: isBalanceError,
    refetch: refetchBalance,
  } = useTokenBalance(address, tokenIn.address, chainId);
  const payBalance = knownBalance ?? 0n;

  const useFormReturn = useForm<{ amount: string; amountOut: string }>({
    mode: "all",
    defaultValues: { amount: "", amountOut: "" },
  });
  const { register, watch, setValue, getValues } = useFormReturn;
  const amountStr = watch("amount");

  const amountIn = useMemo(() => {
    if (!amountStr) return undefined;
    try {
      const parsed = parseUnits(amountStr, tokenIn.decimals);
      return parsed > 0n ? parsed : undefined;
    } catch {
      return undefined;
    }
  }, [amountStr, tokenIn]);

  const { data: rate, isError: isRateError } = useFullSusdsRate();
  const { data: status, isError: isStatusError, dataUpdatedAt: statusUpdatedAt } = useSusdsPoolStatus(rate);
  // After a failed refresh the last answer is still in the cache, but it must not be shown as the current one.
  const isUnavailable = !isStatusError && status?.available === false;
  const isSideEmpty = !isStatusError && status?.available === true && status.maxAmountIn[direction] === 0n;

  const {
    data: lastQuote,
    isError: isQuoteError,
    isLoading: isQuoteLoading,
  } = useSusdsPoolQuote(direction, status?.available && !isSideEmpty ? amountIn : undefined, rate);
  const quote = isStatusError || isQuoteError ? undefined : lastQuote;
  const order = quote?.type === "ok" ? quote : undefined;

  const isBalanceUnknown = !!address && knownBalance === undefined;
  const isReadError = (!rate && isRateError) || isStatusError || isQuoteError || (isBalanceUnknown && isBalanceError);
  const isLoadingPool = !isReadError && !status;

  // The bridge is only brought up when the pool can't do the job. An amount is too large once its quote says so.
  // While the next amount is being quoted, that stays if it is still over the limit that quote gave, so the note
  // doesn't come and go with each keystroke.
  const lastTooLarge = useRef<{ direction: SwapDirection; maxAmountIn: bigint }>();
  if (quote) {
    lastTooLarge.current = quote.type === "tooLarge" ? quote : undefined;
  } else if (
    isStatusError ||
    isQuoteError ||
    !amountIn ||
    lastTooLarge.current?.direction !== direction ||
    amountIn <= lastTooLarge.current.maxAmountIn
  ) {
    lastTooLarge.current = undefined;
  }
  const tooLarge = lastTooLarge.current;
  const showBridgeNote = isUnavailable || isSideEmpty || !!tooLarge;
  // A limit of 0 means the pool can't help with any amount, for example because its price is off.
  const isForLargerAmount = !isUnavailable && !isSideEmpty && !!tooLarge?.maxAmountIn;

  const swap = useSusdsPoolSwap();
  const isBalanceShort = !!address && !!amountIn && !isBalanceUnknown && !isFetchingPayBalance && amountIn > payBalance;

  // The pool is read again every 30 seconds, the balance is not. When it failed, try it again along with the pool.
  useEffect(() => {
    if (isBalanceError) refetchBalance();
  }, [statusUpdatedAt]);

  useEffect(() => {
    // Six decimals fit next to the token button, 18 do not.
    const unit = 10n ** BigInt(tokenOut.decimals - 6);
    setValue("amountOut", order ? formatUnits(order.amountOut - (order.amountOut % unit), tokenOut.decimals) : "");
  }, [order, tokenOut, setValue]);

  const setAmountIn = (amount: bigint) => setValue("amount", formatUnits(amount, tokenIn.decimals));

  return (
    <div className="rounded-2xl border border-[#2222220d] dark:border-neutral bg-base-100 p-5 space-y-5 max-w-[480px]">
      <form className="space-y-5" onSubmit={(e) => e.preventDefault()}>
        <div className={clsx("rounded-[12px] p-4 space-y-2 min-h-[120px]", "border border-[#2222220d] bg-base-200/80")}>
          <p className="text-base-content/70">You pay</p>
          <div className="flex justify-between items-start">
            <Input
              autoComplete="off"
              type="number"
              step="any"
              min="0"
              {...register("amount")}
              className="w-full min-w-[50px] p-0 h-auto text-[24px] !bg-transparent [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none border-0 focus:outline-transparent focus:ring-0"
              placeholder="0"
              useFormReturn={useFormReturn}
            />
            <CollateralDropdown
              selectedCollateral={tokenIn}
              setSelectedCollateral={(token) => setDirection(getSwapDirection(token.address))}
              collateralTokens={TOKENS}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div>
              {isFetchingPayBalance ? (
                <div className="shimmer-container w-[80px] h-[13px]" />
              ) : (
                <p className="text-[14px] font-semibold text-base-content/70">
                  {isBalanceUnknown
                    ? "Balance unavailable"
                    : `${displayBalance(payBalance, tokenIn.decimals)} ${tokenIn.symbol}`}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1">
              {([25, 50, 100] as const).map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setAmountIn((payBalance * BigInt(pct)) / 100n)}
                  disabled={!payBalance}
                  className="text-[12px] font-semibold text-base-content/70 rounded-lg border border-[#2222220d] dark:border-neutral py-1.5 px-2.5 bg-base-200/80 hover:bg-base-300/60 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={clsx("rounded-[12px] p-4 space-y-2 min-h-[120px]", "border border-[#2222220d] bg-base-200/80")}>
          <p className="text-base-content/70">You will get</p>
          <div className="flex justify-between items-start">
            <Input
              autoComplete="off"
              type="number"
              step="any"
              min="0"
              readOnly
              {...register("amountOut")}
              className="w-full min-w-[50px] p-0 h-auto text-[24px] !bg-transparent [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none border-0 focus:outline-transparent focus:ring-0"
              placeholder="0"
              useFormReturn={useFormReturn}
            />
            <CollateralDropdown
              selectedCollateral={tokenOut}
              setSelectedCollateral={(token) =>
                setDirection(getSwapDirection(token.address) === "buySUSDS" ? "sellSUSDS" : "buySUSDS")
              }
              collateralTokens={TOKENS}
            />
          </div>
        </div>

        {order && (
          <dl className="text-[14px] space-y-1">
            <DetailRow
              label="Minimum received"
              value={`${formatTokenAmount(order.minAmountOut, tokenOut.decimals, 4)} ${tokenOut.symbol}`}
            />
            <DetailRow label="Price impact (fee included)" value={formatPriceImpact(order.priceImpactBps)} />
            <DetailRow label="Max slippage" value={`${Number(MIN_RECEIVED_BPS) / 100}%`} />
          </dl>
        )}

        {isReadError && <Alert type="warning">Can't read the pool right now. Please try again in a moment.</Alert>}
        {isUnavailable && (
          <Alert type="info" title="Not available yet">
            Swapping USDC and sUSDS on Optimism isn't open yet. You can use the native bridge below.
          </Alert>
        )}
        {isSideEmpty && (
          <Alert type="info" title={`No ${tokenOut.symbol} in the pool right now`}>
            You can still swap {tokenOut.symbol} to {tokenIn.symbol}, or try again later.
          </Alert>
        )}
        {quote?.type === "tooLarge" && !isSideEmpty && (
          <Alert type="warning" title="Too large for the pool right now">
            {quote.maxAmountIn > 0n ? (
              <>
                The largest amount that works now is {formatTokenAmount(quote.maxAmountIn, tokenIn.decimals)}{" "}
                {tokenIn.symbol}.{" "}
                <button
                  type="button"
                  className="text-purple-primary font-semibold"
                  onClick={() => setAmountIn(quote.maxAmountIn)}
                >
                  Use this amount
                </button>
              </>
            ) : (
              "Please try again later."
            )}
          </Alert>
        )}
        {quote?.type === "tooSmall" && <Alert type="warning">This amount is too small to swap.</Alert>}
        {showBridgeNote && <NativeBridgeNote direction={direction} forLargerAmount={isForLargerAmount} />}

        <Button
          variant="primary"
          type="button"
          className="w-full"
          disabled={!address || !order || isBalanceUnknown || isFetchingPayBalance || isBalanceShort || swap.isPending}
          isLoading={swap.isPending || isLoadingPool || isQuoteLoading}
          text={isUnavailable ? "Not available yet" : isBalanceShort ? `Not enough ${tokenIn.symbol}` : "Swap"}
          onClick={() => {
            if (!order || !rate) return;
            swap
              .mutateAsync({ order, rate })
              .then(() => {
                // Keep an amount typed while the swap was running.
                if (getValues("amount") === amountStr) setValue("amount", "");
              })
              .catch(() => {
                // errors are already shown as a toast
              });
          }}
        />
      </form>
    </div>
  );
}
