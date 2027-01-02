import { type PoolTicksEntry, hasTicks } from "@/hooks/liquidity/pickPoolForVolume";
import type { SwapOrderType } from "@/lib/trade-draft";
import { isTwoStringsEqual } from "@/lib/utils";
import { marketSupportsOrderBook } from "@seer-pm/order-book";
import {
  type FillToEstimateLeg,
  type FillToEstimatePlan,
  type Market,
  MarketTypes,
  TradeType,
  displayScalarBound,
  getMarketType,
  getMarketUnit,
  getMultiScalarEstimate,
  getVolumeUntilPrice,
} from "@seer-pm/sdk";
import { type Address, parseUnits } from "viem";

/** Each kind has its own way to choose what to trade: tabs, sides, a list, or picks from the page's outcomes. */
export type TradeWidgetKind = "futarchy" | "yesno" | "pair" | "scalar" | "multiscalar" | "picks";

/** Where Yes and No sit in a market whose only answers are those two. */
export function getYesNoIndexes(market: Market): { yes: number; no: number } | undefined {
  if (market.type !== "Generic" || getMarketType(market) !== MarketTypes.CATEGORICAL) return undefined;
  const names = market.outcomes.slice(0, market.wrappedTokens.length - 1).map((name) => name.trim().toLowerCase());
  const [yes, no] = [names.indexOf("yes"), names.indexOf("no")];
  return names.length === 2 && yes >= 0 && no >= 0 ? { yes, no } : undefined;
}

export function getTradeWidgetKind(market: Market): TradeWidgetKind {
  if (market.type === "Futarchy") return "futarchy";
  const type = getMarketType(market);
  if (type === MarketTypes.SCALAR) return "scalar";
  if (type === MarketTypes.MULTI_SCALAR) return "multiscalar";
  if (getYesNoIndexes(market)) return "yesno";
  // The last token is Invalid
  return type === MarketTypes.CATEGORICAL && market.wrappedTokens.length === 3 ? "pair" : "picks";
}

/** What a multi scalar market shares out among its outcomes, such as 577 seats. */
export function getMultiScalarTotal(market: Market): { value: number; unit: string } | undefined {
  if (getTradeWidgetKind(market) !== "multiscalar") return undefined;
  return getMultiScalarEstimate(market, 100) ?? undefined;
}

/** The order type that trades toward the user's own number, where the market has one. */
export function getTargetOrderType(market: Market): SwapOrderType | undefined {
  switch (getTradeWidgetKind(market)) {
    case "yesno":
    case "picks":
      return "odds";
    case "scalar":
      return "fill-to-estimate";
    case "multiscalar":
      return getMultiScalarTotal(market) ? "number" : undefined;
  }
}

/** Every order type the market offers. Futarchy markets are market-order only. */
export function getOrderTypes(market: Market): SwapOrderType[] {
  if (market.type !== "Generic") return ["market"];
  const target = getTargetOrderType(market);
  return [
    "market",
    ...(marketSupportsOrderBook(market) ? ["limit-order" as const] : []),
    "limit",
    ...(target ? [target] : []),
  ];
}

/** Outcomes read "Left (NFP)" on chain; the widget's tabs and buttons drop the note in parentheses. */
export function getShortOutcomeName(name: string): string {
  return name.replace(/\s*\([^()]*\)+\s*$/, "").trim() || name.trim();
}

/**
 * What minting, merging and redeeming do in this market. `symbols` are the collaterals a set is made of, and
 * `convertedFrom` the token the user chose where the router converts it to the first of them and back.
 */
export function getTokenActionsCopy(market: Market, symbols: string[], convertedFrom?: string) {
  const collateral = symbols[0];
  if (market.type === "Futarchy") {
    return {
      mint: {
        title: "Split into worlds",
        text: `1 ${symbols.join(" or ")} becomes 1 of the same in each world, to trade as you like.`,
      },
      merge: { title: "Merge back", text: `One share from each world turns back into 1 ${symbols.join(" or ")}.` },
      redeem: {
        title: "Redeem",
        text: `After the answer, the winning world's shares turn back into real ${symbols.join(" and ")}.`,
      },
    };
  }

  const type = getMarketType(market);
  const answers = market.outcomes.slice(0, market.wrappedTokens.length - 1).map(getShortOutcomeName);
  const total = getMultiScalarTotal(market);
  const answer = total?.unit === "seats" ? "bloc" : "answer";
  const unit = getMarketUnit(market);
  const bound = (value: bigint) =>
    `${displayScalarBound(value).toLocaleString("en-US", { maximumFractionDigits: 6 })}${unit && ` ${unit}`}`;

  const set = {
    [MarketTypes.CATEGORICAL]:
      answers.length <= 3
        ? answers.map((name) => `one ${name}`).join(", ")
        : `one share of each of the ${answers.length} answers`,
    [MarketTypes.SCALAR]: "one Higher, one Lower",
    [MarketTypes.MULTI_CATEGORICAL]: `one share of each of the ${answers.length} answers`,
    [MarketTypes.MULTI_SCALAR]: `one share of each ${answer}`,
  }[type];
  const payout = {
    [MarketTypes.CATEGORICAL]: `each winning share redeems for 1 ${collateral}`,
    [MarketTypes.SCALAR]: `Higher and Lower shares split 1 ${collateral} by where the answer lands between ${bound(market.lowerBound)} and ${bound(market.upperBound)}`,
    [MarketTypes.MULTI_CATEGORICAL]: `the winning answers share 1 ${collateral} equally`,
    [MarketTypes.MULTI_SCALAR]: `each share pays its ${answer}'s part of the ${total?.unit || "total"}`,
  }[type];
  const paidIn = convertedFrom ? `, paid in ${convertedFrom}` : "";
  return {
    mint: {
      title: "Mint a full set",
      text: `${convertedFrom ? `Your ${convertedFrom} is turned into ${collateral} first. ` : ""}1 ${collateral} becomes ${set} and one Invalid share.`,
    },
    merge: { title: "Merge a set", text: `One of each share turns back into 1 ${collateral}${paidIn}.` },
    redeem: { title: "Redeem", text: `After the answer, ${payout}${paidIn}.` },
  };
}

/** A round slider step, with about a hundred stops between the bounds. */
export function getSliderStep(min: number, max: number): number {
  const raw = Math.abs(max - min) / 100;
  if (!(raw > 0)) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const lead = raw / magnitude;
  return Number(((lead < 1.5 ? 1 : lead < 3.5 ? 2 : lead < 7.5 ? 5 : 10) * magnitude).toPrecision(1));
}

/** What to show of a quote's error. viem puts the request and its calldata in `message`, and one sentence apart. */
export function getQuoteErrorText(error: Error): string {
  return (error as Error & { shortMessage?: string }).shortMessage || error.message || "Error when quoting price";
}

/** The quoter's error for a swap that does not fit in a block, as when it runs past the end of a pool's liquidity. */
export function isSwapTooLarge(error: Error): boolean {
  return (error as Error & { code?: unknown }).code === "INSUFFICIENT_LIQUIDITY";
}

/**
 * Whether a quote may have failed because the pool cannot trade that much. Each quoter says so its own way, and none
 * of them tells it apart from other reverts, so the amount still has to be compared with the pool's limit.
 */
export function isPoolLimitError(error: Error): boolean {
  return (
    isSwapTooLarge(error) ||
    (error as Error & { code?: unknown }).code === "SWAP_REVERTS" ||
    error.message === "No route found"
  );
}

/**
 * The most a pool can trade, up to an outcome price of 0 or 1 or the end of its liquidity: what it takes of the
 * token paid in, or for an exact output what it gives. The first leaves out the pool's fee, so a swap of that size
 * stays short of the end. Undefined when the pool's ticks are missing, since its liquidity would seem endless.
 */
export function getMaxPoolAmount(
  pool: PoolTicksEntry,
  outcome: Address,
  swapType: "buy" | "sell",
  tradeType: TradeType,
): number | undefined {
  if (!hasTicks(pool)) return undefined;
  const { poolInfo, ticks } = pool;
  const collateral = isTwoStringsEqual(poolInfo.token0, outcome) ? poolInfo.token1 : poolInfo.token0;
  const [tokenIn, tokenOut] = swapType === "buy" ? [collateral, outcome] : [outcome, collateral];
  // The price of the token received, in the token paid, where the trade has nowhere left to go
  const endPrice = swapType === "buy" ? 0.999 : 1 / 0.001;
  return tradeType === TradeType.EXACT_INPUT
    ? getVolumeUntilPrice(poolInfo, ticks, 1 / endPrice, tokenIn, "sell")
    : getVolumeUntilPrice(poolInfo, ticks, endPrice, tokenOut, "buy");
}

/** What an order that costs `cost` to complete spends, in token units, without going over `budget`. */
export function capSpend(cost: number, budget: bigint, decimals: number): { spend: bigint; isPartial: boolean } {
  const full = parseUnits(cost.toFixed(decimals), decimals);
  return budget < full ? { spend: budget, isPartial: true } : { spend: full, isPartial: false };
}

/**
 * Lowers a multi scalar outcome to the user's number: sells the shares held, and mints full sets for the rest
 * up to `budget`. The plan runs through the fill-to-estimate execution, which splits before it sells.
 */
export function buildSellToNumberPlan({
  outcomeIndex,
  target,
  current,
  sharesToTarget,
  held,
  budget,
  quoteSale,
}: {
  outcomeIndex: number;
  target: number;
  current: number;
  /** Shares to sell for the price to reach the target. */
  sharesToTarget: number;
  held: bigint;
  /** The most collateral to mint sets with. */
  budget: bigint;
  /** What selling that many shares brings back, and the number the market reads after it. Undefined past the depth. */
  quoteSale: (shares: number) => { proceeds: number; numberAfter: number } | undefined;
}): FillToEstimatePlan | undefined {
  const needed = parseUnits(sharesToTarget.toFixed(18), 18);
  const fromWallet = held < needed ? held : needed;
  const shortfall = needed - fromWallet;
  const minted = shortfall < budget ? shortfall : budget;
  const sold = fromWallet + minted;
  if (sold <= 0n) return undefined;

  const sale = quoteSale(Number(sold) / 1e18);
  if (!sale) return undefined;
  const proceeds = parseUnits(sale.proceeds.toFixed(18), 18);
  const split: FillToEstimateLeg = { kind: "split", outcomeIndex, amount: minted };
  const sell: FillToEstimateLeg = { kind: "sell", outcomeIndex, amount: sold };
  const isBudgetConstrained = minted < shortfall;
  // The liquidity can end before the target, and selling more would not move the price any further
  const isTargetConstrained = !isBudgetConstrained && sale.numberAfter > target;
  const netSpend = minted > proceeds ? minted - proceeds : 0n;

  return {
    targetEstimate: target,
    currentEstimate: current,
    achievableEstimate: sale.numberAfter,
    idealNetSpend: netSpend,
    idealPeakCollateralUse: shortfall,
    estimatedNetSpend: netSpend,
    estimatedPeakCollateralUse: minted,
    userMaxCollateralToUse: budget,
    isBudgetConstrained,
    isTargetConstrained,
    isPartial: isBudgetConstrained || isTargetConstrained,
    legs: minted > 0n ? [split, sell] : [sell],
    legEstimates: [
      ...(minted > 0n ? [{ leg: split, estimatedSpend: minted }] : []),
      { leg: sell, estimatedProceeds: proceeds },
    ],
    poolsTouched: [outcomeIndex],
  };
}
