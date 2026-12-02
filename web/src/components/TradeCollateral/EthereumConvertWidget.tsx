"use client";

import { Alert } from "@/components/Alert";
import Button from "@/components/Form/Button";
import Input from "@/components/Form/Input";
import { CollateralDropdown } from "@/components/Market/CollateralDropdown";
import { useSkyMainnetConvert, useSkyMainnetLiquidity, useSkyMainnetQuote } from "@/hooks/useSkyMainnetConvert";
import { mainnet } from "@/lib/chains";
import { displayBalance } from "@/lib/utils";
import { useTokenBalance } from "@seer-pm/react";
import { SKY_MAINNET_TOKENS, Token, exceedsSkyMainnetLiquidity } from "@seer-pm/sdk";
import clsx from "clsx";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { formatUnits, parseUnits } from "viem";
import { useAccount } from "wagmi";

const TOKENS: Token[] = [SKY_MAINNET_TOKENS.sUSDS, SKY_MAINNET_TOKENS.USDC, SKY_MAINNET_TOKENS.USDS];

/**
 * sUSDS <-> USDC / USDS on Ethereum, through the sUSDS vault and Sky's USDC LitePSM.
 * Every pair is offered, so a user who stopped halfway through sUSDS -> USDC (and holds USDS) can finish.
 */
export function EthereumConvertWidget() {
  const chainId = mainnet.id;
  const [payToken, setPayTokenState] = useState<Token>(SKY_MAINNET_TOKENS.sUSDS);
  const [getToken, setGetToken] = useState<Token>(SKY_MAINNET_TOKENS.USDC);
  const getOptions = useMemo(() => TOKENS.filter((t) => t.address !== payToken.address), [payToken]);

  const setPayToken = (token: Token) => {
    setPayTokenState(token);
    if (token.address === getToken.address) {
      setGetToken(
        token.address === SKY_MAINNET_TOKENS.sUSDS.address ? SKY_MAINNET_TOKENS.USDC : SKY_MAINNET_TOKENS.sUSDS,
      );
    }
  };

  const { address } = useAccount();
  const { data: payBalance = 0n, isFetching: isFetchingPayBalance } = useTokenBalance(
    address,
    payToken.address,
    chainId,
  );

  const useFormReturn = useForm<{ amount: string; amountOut: string }>({
    mode: "all",
    defaultValues: { amount: "", amountOut: "" },
  });
  const { register, watch, setValue } = useFormReturn;
  const amountStr = watch("amount");

  const amountIn = useMemo(() => {
    if (!amountStr) return undefined;
    try {
      const parsed = parseUnits(amountStr, payToken.decimals);
      return parsed > 0n ? parsed : undefined;
    } catch {
      return undefined;
    }
  }, [amountStr, payToken]);

  const {
    data: quote,
    error: quoteError,
    isLoading: isQuoteLoading,
    isFetching: isQuoteFetching,
  } = useSkyMainnetQuote(payToken.address, getToken.address, amountIn);
  // A quote kept from an earlier amount or pair must not be offered.
  const currentQuote =
    quote && quote.amountIn === amountIn && amountIn !== undefined && !isQuoteFetching ? quote : undefined;

  const { data: liquidity } = useSkyMainnetLiquidity();
  const liquidityError =
    currentQuote && liquidity && exceedsSkyMainnetLiquidity(currentQuote, liquidity)
      ? `Sky's USDC PSM can't pay this much ${getToken.symbol} right now. Try a smaller amount.`
      : undefined;

  const convert = useSkyMainnetConvert();

  useEffect(() => {
    if (!amountIn) {
      setValue("amountOut", "");
      return;
    }
    if (currentQuote) {
      setValue("amountOut", formatUnits(currentQuote.amountOut, getToken.decimals));
    }
  }, [currentQuote, amountIn, getToken, setValue]);

  const stepCount = currentQuote?.usdcAmount !== undefined && currentQuote.usdsAmount !== undefined ? 2 : 1;

  return (
    <div className="rounded-2xl border border-[#2222220d] dark:border-neutral bg-base-100 p-5 space-y-5 max-w-[480px]">
      <form className="space-y-5">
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
              selectedCollateral={payToken}
              setSelectedCollateral={setPayToken}
              collateralTokens={TOKENS}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div>
              {isFetchingPayBalance ? (
                <div className="shimmer-container w-[80px] h-[13px]" />
              ) : (
                <p className="text-[14px] font-semibold text-base-content/70">
                  {displayBalance(payBalance, payToken.decimals)} {payToken.symbol}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1">
              {([25, 50, 100] as const).map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => {
                    if (!payBalance) return;
                    setValue("amount", formatUnits((payBalance * BigInt(pct)) / 100n, payToken.decimals));
                  }}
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
              selectedCollateral={getToken}
              setSelectedCollateral={setGetToken}
              collateralTokens={getOptions}
            />
          </div>
        </div>

        {quoteError && <Alert type="error">{quoteError.message}</Alert>}
        {liquidityError && <Alert type="error">{liquidityError}</Alert>}
        {stepCount > 1 && (
          <p className="text-[14px] text-base-content/70">
            Two steps through Sky's contracts ({payToken.symbol} → USDS → {getToken.symbol}). Wallets that can't batch
            ask you to confirm each one.
          </p>
        )}

        <Button
          variant="primary"
          type="button"
          className="w-full"
          disabled={
            !address ||
            !amountIn ||
            !currentQuote ||
            currentQuote.amountOut === 0n ||
            convert.isPending ||
            !!liquidityError ||
            amountIn > payBalance
          }
          isLoading={convert.isPending || isQuoteLoading || isQuoteFetching}
          text="Convert"
          onClick={() => {
            if (!currentQuote) return;
            convert
              .mutateAsync(currentQuote)
              .then(() => {
                setValue("amount", "");
                setValue("amountOut", "");
              })
              .catch(() => {
                // errors are already handled by toastifyTx
              });
          }}
        />
      </form>
    </div>
  );
}
