/**
 * Quote (exact-in and exact-out) and trade-building helpers via Lens smart quoter.
 */

import type { Address, PublicClient } from "viem";
import { formatUnits, parseUnits } from "viem";
import { AmmTrade, type V4HookParams, quoteAmmTrade } from "./amm-trade";
import { getActiveCollateralProfile } from "./collateral";
import { isTwoStringsEqual } from "./quote-utils";
import type { Token } from "./tokens";
import { TradeType } from "./trade-type";
import { getTradeAmountIn, getTradeAmountOut, getTradeTokenIn, getTradeTokenOut } from "./trade-utils";

export type { V4HookParams };

export type Psm3TradeType = "exactIn" | "exactOut";

export interface Psm3Leg {
  tradeType: Psm3TradeType;
  assetIn: Address;
  assetOut: Address;
  amountIn: bigint;
  amountOut: bigint;
  limitAmount: bigint;
}

export interface QuoteTradeResult {
  value: bigint;
  decimals: number;
  buyToken: Address;
  sellToken: Address;
  sellAmount: string;
  swapType: "buy" | "sell";
  trade: AmmTrade;
  psm3Leg?: Psm3Leg;
}

export type AmmQuoteTradeFn = (
  client: PublicClient,
  chainId: number,
  account: Address | undefined,
  amount: string,
  outcomeToken: Token,
  collateralToken: Token,
  swapType: "buy" | "sell",
  maxSlippage: string,
  v4Hook?: V4HookParams,
) => Promise<QuoteTradeResult>;

/** Average price of a share, in the collateral the user pays or receives. */
export function getCollateralPerShare(quoteData: QuoteTradeResult | undefined, swapType: "buy" | "sell"): number {
  if (!quoteData) return 0;
  const { psm3Leg, trade } = quoteData;
  if (psm3Leg) {
    // The pool only trades the primary collateral, which the PSM3 converts from or to the user's token
    const [asset, amount] =
      swapType === "buy" ? [psm3Leg.assetIn, psm3Leg.amountIn] : [psm3Leg.assetOut, psm3Leg.amountOut];
    const token = getActiveCollateralProfile(trade.chainId).swap?.find((t) => isTwoStringsEqual(t.address, asset));
    const shares = getOutcomeTokenVolume(quoteData, swapType);
    return token && shares > 0 ? Number(formatUnits(amount, token.decimals)) / shares : 0;
  }
  const tokenIn = getTradeTokenIn(quoteData.trade);
  const tokenOut = getTradeTokenOut(quoteData.trade);
  const inputAmount = Number(formatUnits(getTradeAmountIn(quoteData.trade), tokenIn.decimals));
  const outputAmount = Number(formatUnits(getTradeAmountOut(quoteData.trade), tokenOut.decimals));
  return swapType === "buy" ? inputAmount / outputAmount : outputAmount / inputAmount;
}

export function getOutcomeTokenVolume(quoteData: QuoteTradeResult | undefined, swapType: "buy" | "sell"): number {
  if (!quoteData) return 0;
  const tokenIn = getTradeTokenIn(quoteData.trade);
  const tokenOut = getTradeTokenOut(quoteData.trade);
  const inputAmount = Number(formatUnits(getTradeAmountIn(quoteData.trade), tokenIn.decimals));
  const outputAmount = Number(formatUnits(getTradeAmountOut(quoteData.trade), tokenOut.decimals));
  return swapType === "buy" ? outputAmount : inputAmount;
}

async function getAmmQuoteExactIn(
  client: PublicClient,
  chainId: number,
  account: Address | undefined,
  amount: string,
  outcomeToken: Token,
  collateralToken: Token,
  swapType: "buy" | "sell",
  maxSlippage: string,
  v4Hook?: V4HookParams,
): Promise<QuoteTradeResult> {
  const [buyToken, sellToken] =
    swapType === "buy" ? [outcomeToken, collateralToken] : ([collateralToken, outcomeToken] as [Token, Token]);
  const sellAmount = parseUnits(String(amount), sellToken.decimals);

  const trade = await quoteAmmTrade(client, {
    chainId,
    account,
    amount,
    outcomeToken,
    collateralToken,
    swapType,
    maxSlippage,
    tradeType: TradeType.EXACT_INPUT,
    v4Hook,
  });

  return {
    value: trade.amountOut,
    decimals: sellToken.decimals,
    trade,
    buyToken: buyToken.address,
    sellToken: sellToken.address,
    sellAmount: sellAmount.toString(),
    swapType,
  };
}

async function getAmmQuoteExactOut(
  client: PublicClient,
  chainId: number,
  account: Address | undefined,
  amount: string,
  outcomeToken: Token,
  collateralToken: Token,
  swapType: "buy" | "sell",
  maxSlippage: string,
  v4Hook?: V4HookParams,
): Promise<QuoteTradeResult> {
  const [buyToken, sellToken] =
    swapType === "buy" ? [outcomeToken, collateralToken] : ([collateralToken, outcomeToken] as [Token, Token]);
  const buyAmount = parseUnits(String(amount), buyToken.decimals);

  const trade = await quoteAmmTrade(client, {
    chainId,
    account,
    amount,
    outcomeToken,
    collateralToken,
    swapType,
    maxSlippage,
    tradeType: TradeType.EXACT_OUTPUT,
    v4Hook,
  });

  return {
    value: trade.amountIn,
    decimals: buyToken.decimals,
    trade,
    buyToken: buyToken.address,
    sellToken: sellToken.address,
    sellAmount: buyAmount.toString(),
    swapType,
  };
}

/** Quote via Lens smart quoter (Uniswap / Swapr DEX routers). */
export async function fetchAmmQuote(
  client: PublicClient,
  tradeType: TradeType,
  chainId: number,
  account: Address | undefined,
  amount: string,
  outcomeToken: Token,
  collateralToken: Token,
  swapType: "buy" | "sell",
  maxSlippage: string,
  v4Hook?: V4HookParams,
): Promise<QuoteTradeResult> {
  return tradeType === TradeType.EXACT_INPUT
    ? getAmmQuoteExactIn(client, chainId, account, amount, outcomeToken, collateralToken, swapType, maxSlippage, v4Hook)
    : getAmmQuoteExactOut(
        client,
        chainId,
        account,
        amount,
        outcomeToken,
        collateralToken,
        swapType,
        maxSlippage,
        v4Hook,
      );
}
