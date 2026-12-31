/**
 * Composite quotes: PSM3 (USDC/USDS ↔ sUSDS) + AMM via Lens smart quoter (sUSDS ↔ outcome).
 */

import type { Address, PublicClient } from "viem";
import { formatUnits, parseUnits } from "viem";
import type { AmmTrade, V4HookParams } from "./amm-trade";
import { getActivePrimaryCollateral } from "./collateral";
import {
  Psm3InsufficientLiquidityError,
  applySlippageToleranceDown,
  applySlippageToleranceUp,
  fetchPsm3AvailableLiquidity,
  fetchPsm3MaxAmountIn,
  isPsm3SwapToken,
  previewPsm3SwapExactIn,
  previewPsm3SwapExactOut,
} from "./psm3";
import type { Psm3Leg, QuoteTradeResult } from "./quote";
import { fetchAmmQuote } from "./quote";
import type { Token } from "./tokens";
import { TradeType } from "./trade-type";

function buildPsm3LegExactIn(
  assetIn: Address,
  assetOut: Address,
  amountIn: bigint,
  previewAmountOut: bigint,
  maxSlippage: string,
): Psm3Leg {
  return {
    tradeType: "exactIn",
    assetIn,
    assetOut,
    amountIn,
    amountOut: previewAmountOut,
    limitAmount: applySlippageToleranceDown(previewAmountOut, maxSlippage),
  };
}

function buildPsm3LegExactOut(
  assetIn: Address,
  assetOut: Address,
  amountOut: bigint,
  previewAmountIn: bigint,
  maxSlippage: string,
): Psm3Leg {
  return {
    tradeType: "exactOut",
    assetIn,
    assetOut,
    amountIn: previewAmountIn,
    amountOut,
    limitAmount: applySlippageToleranceUp(previewAmountIn, maxSlippage),
  };
}

/** Throws when the PSM3 cannot pay `amountOut` of sUSDS, reporting the limit in the collateral being spent. */
async function assertCanBuySUsds(
  client: PublicClient,
  chainId: number,
  collateralToken: Token,
  primary: Token,
  amountOut: bigint,
): Promise<void> {
  const available = await fetchPsm3AvailableLiquidity(client, chainId, primary.address);
  if (amountOut <= available) {
    return;
  }
  throw new Psm3InsufficientLiquidityError({
    assetInSymbol: collateralToken.symbol,
    assetOutSymbol: primary.symbol,
    limit: await fetchPsm3MaxAmountIn(client, chainId, collateralToken.address, primary.address, available),
    limitToken: collateralToken,
  });
}

/** Throws when the PSM3 cannot pay `amountOut` of the collateral being received. */
async function assertCanSellSUsds(
  client: PublicClient,
  chainId: number,
  collateralToken: Token,
  primary: Token,
  amountOut: bigint,
): Promise<void> {
  const available = await fetchPsm3AvailableLiquidity(client, chainId, collateralToken.address);
  if (amountOut <= available) {
    return;
  }
  throw new Psm3InsufficientLiquidityError({
    assetInSymbol: primary.symbol,
    assetOutSymbol: collateralToken.symbol,
    limit: available,
    limitToken: collateralToken,
  });
}

async function quoteBuyExactIn(
  client: PublicClient,
  chainId: number,
  account: Address | undefined,
  amount: string,
  outcomeToken: Token,
  collateralToken: Token,
  maxSlippage: string,
  v4Hook?: V4HookParams,
): Promise<QuoteTradeResult> {
  const primary = getActivePrimaryCollateral(chainId);
  const amountIn = parseUnits(amount, collateralToken.decimals);
  const sUsdsOut = await previewPsm3SwapExactIn(client, chainId, collateralToken.address, primary.address, amountIn);
  await assertCanBuySUsds(client, chainId, collateralToken, primary, sUsdsOut);
  const psm3Leg = buildPsm3LegExactIn(collateralToken.address, primary.address, amountIn, sUsdsOut, maxSlippage);
  const uniswapQuote = await fetchAmmQuote(
    client,
    TradeType.EXACT_INPUT,
    chainId,
    account,
    formatUnits(psm3Leg.limitAmount, primary.decimals),
    outcomeToken,
    primary,
    "buy",
    maxSlippage,
    v4Hook,
  );
  return {
    ...uniswapQuote,
    value: uniswapQuote.value,
    decimals: outcomeToken.decimals,
    sellAmount: amountIn.toString(),
    psm3Leg,
  };
}

async function quoteBuyExactOut(
  client: PublicClient,
  chainId: number,
  account: Address | undefined,
  amount: string,
  outcomeToken: Token,
  collateralToken: Token,
  maxSlippage: string,
  v4Hook?: V4HookParams,
): Promise<QuoteTradeResult> {
  const primary = getActivePrimaryCollateral(chainId);
  const uniswapQuote = await fetchAmmQuote(
    client,
    TradeType.EXACT_OUTPUT,
    chainId,
    account,
    amount,
    outcomeToken,
    primary,
    "buy",
    maxSlippage,
    v4Hook,
  );
  const sUsdsNeeded = (uniswapQuote.trade as AmmTrade).maximumAmountIn();
  await assertCanBuySUsds(client, chainId, collateralToken, primary, sUsdsNeeded);
  const usdcIn = await previewPsm3SwapExactOut(client, chainId, collateralToken.address, primary.address, sUsdsNeeded);
  const psm3Leg = buildPsm3LegExactOut(collateralToken.address, primary.address, sUsdsNeeded, usdcIn, maxSlippage);
  return {
    ...uniswapQuote,
    value: usdcIn,
    decimals: collateralToken.decimals,
    sellAmount: usdcIn.toString(),
    psm3Leg,
  };
}

async function quoteSellExactIn(
  client: PublicClient,
  chainId: number,
  account: Address | undefined,
  amount: string,
  outcomeToken: Token,
  collateralToken: Token,
  maxSlippage: string,
  v4Hook?: V4HookParams,
): Promise<QuoteTradeResult> {
  const primary = getActivePrimaryCollateral(chainId);
  const uniswapQuote = await fetchAmmQuote(
    client,
    TradeType.EXACT_INPUT,
    chainId,
    account,
    amount,
    outcomeToken,
    primary,
    "sell",
    maxSlippage,
    v4Hook,
  );
  // The PSM3 leg is encoded before the pool pays, so it can only spend what the pool guarantees. Anything the pool
  // pays over that stays in the wallet as sUSDS.
  const sUsdsOut = (uniswapQuote.trade as AmmTrade).minimumAmountOut();
  const collateralOut = await previewPsm3SwapExactIn(
    client,
    chainId,
    primary.address,
    collateralToken.address,
    sUsdsOut,
  );
  await assertCanSellSUsds(client, chainId, collateralToken, primary, collateralOut);
  const psm3Leg = buildPsm3LegExactIn(primary.address, collateralToken.address, sUsdsOut, collateralOut, maxSlippage);
  return {
    ...uniswapQuote,
    value: collateralOut,
    decimals: collateralToken.decimals,
    psm3Leg,
  };
}

async function quoteSellExactOut(
  client: PublicClient,
  chainId: number,
  account: Address | undefined,
  amount: string,
  outcomeToken: Token,
  collateralToken: Token,
  maxSlippage: string,
  v4Hook?: V4HookParams,
): Promise<QuoteTradeResult> {
  const primary = getActivePrimaryCollateral(chainId);
  const collateralOut = parseUnits(amount, collateralToken.decimals);
  await assertCanSellSUsds(client, chainId, collateralToken, primary, collateralOut);
  const sUsdsNeeded = await previewPsm3SwapExactOut(
    client,
    chainId,
    primary.address,
    collateralToken.address,
    collateralOut,
  );
  const psm3Leg = buildPsm3LegExactOut(
    primary.address,
    collateralToken.address,
    collateralOut,
    sUsdsNeeded,
    maxSlippage,
  );
  const uniswapQuote = await fetchAmmQuote(
    client,
    TradeType.EXACT_OUTPUT,
    chainId,
    account,
    formatUnits(sUsdsNeeded, primary.decimals),
    outcomeToken,
    primary,
    "sell",
    maxSlippage,
    v4Hook,
  );
  // The amount asked for is known, so the quote answers how many shares it takes
  return {
    ...uniswapQuote,
    decimals: outcomeToken.decimals,
    psm3Leg,
  };
}

export async function fetchPsm3AmmQuote(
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
  if (!isPsm3SwapToken(chainId, collateralToken.address)) {
    throw new Error("Collateral is not a PSM3 swap token");
  }

  if (swapType === "buy") {
    return tradeType === TradeType.EXACT_INPUT
      ? quoteBuyExactIn(client, chainId, account, amount, outcomeToken, collateralToken, maxSlippage, v4Hook)
      : quoteBuyExactOut(client, chainId, account, amount, outcomeToken, collateralToken, maxSlippage, v4Hook);
  }

  return tradeType === TradeType.EXACT_INPUT
    ? quoteSellExactIn(client, chainId, account, amount, outcomeToken, collateralToken, maxSlippage, v4Hook)
    : quoteSellExactOut(client, chainId, account, amount, outcomeToken, collateralToken, maxSlippage, v4Hook);
}
