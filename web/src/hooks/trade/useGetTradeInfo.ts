import { isTwoStringsEqual, roundAmount } from "@/lib/utils";
import type { AmmTrade, Psm3Leg, Token } from "@seer-pm/sdk";
import {
  getMaximumAmountIn,
  getMinimumAmountOut,
  getTradeAmountIn,
  getTradeAmountOut,
  getTradeTokenIn,
  getTradeTokenOut,
} from "@seer-pm/sdk";
import { formatUnits } from "viem";

type Side = {
  token: Pick<Token, "address" | "decimals"> & { symbol: string | undefined };
  amount: bigint;
  limit: bigint;
};

/** What the whole trade takes and gives. With a PSM3 leg, one of its ends is the user's collateral, not the pool's. */
function getTradeSides(
  trade: AmmTrade,
  psm3Leg: Psm3Leg | undefined,
  collateral: Token | undefined,
): { input: Side; output: Side } {
  const input = {
    token: getTradeTokenIn(trade) as Side["token"],
    amount: getTradeAmountIn(trade),
    limit: getMaximumAmountIn(trade),
  };
  const output = {
    token: getTradeTokenOut(trade) as Side["token"],
    amount: getTradeAmountOut(trade),
    limit: getMinimumAmountOut(trade),
  };
  if (!psm3Leg || !collateral) return { input, output };

  const isExactIn = psm3Leg.tradeType === "exactIn";
  if (isTwoStringsEqual(psm3Leg.assetIn, collateral.address)) {
    const limit = isExactIn ? psm3Leg.amountIn : psm3Leg.limitAmount;
    return { input: { token: collateral, amount: psm3Leg.amountIn, limit }, output };
  }
  const limit = isExactIn ? psm3Leg.limitAmount : psm3Leg.amountOut;
  return { input, output: { token: collateral, amount: psm3Leg.amountOut, limit } };
}

export function useGetTradeInfo(trade: AmmTrade | undefined, psm3Leg?: Psm3Leg, collateral?: Token) {
  if (!trade) {
    return undefined;
  }

  const { input, output } = getTradeSides(trade, psm3Leg, collateral);
  const format = ({ token }: Side, amount: bigint, direction: "up" | "down") =>
    roundAmount(formatUnits(amount, token.decimals), direction);

  const inHuman = Number(formatUnits(input.amount, input.token.decimals));
  const outHuman = Number(formatUnits(output.amount, output.token.decimals));
  const price = inHuman > 0 ? outHuman / inHuman : 0;
  const invertedPrice = outHuman > 0 ? inHuman / outHuman : 0;

  const slippagePct = trade.slippageBps / 100;

  return {
    inputToken: input.token.symbol,
    outputToken: output.token.symbol,
    inputAmount: format(input, input.amount, "up"),
    inputAddress: input.token.address,
    outputAddress: output.token.address,
    outputAmount: format(output, output.amount, "down"),
    price: price.toFixed(2),
    invertedPrice: invertedPrice.toFixed(2),
    // Rounded so the order never does worse than what is shown
    minimumReceive: format(output, output.limit, "down"),
    maximumSent: format(input, input.limit, "up"),
    maximumSlippage: slippagePct.toFixed(2),
  };
}
