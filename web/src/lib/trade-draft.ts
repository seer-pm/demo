import type { TradeType } from "@seer-pm/sdk";

/** How the trade widget trades. `getOrderTypes` lists the ones each market offers. */
export type SwapOrderType = "market" | "limit" | "fill-to-estimate" | "limit-order" | "odds" | "number";

export interface MarketDraft {
  swapType: "buy" | "sell";
  tradeType: TradeType;
  amount: string;
  amountOut: string;
  /** What the amounts were typed against: they mean something else in another collateral */
  collateral?: string;
}

export interface LimitDraft {
  /** Only the target price: the fill-to-price amounts are derived from it and from pool liquidity. */
  limitPrice: string;
  /** What the price was typed in. Undefined for a price that came from Set the odds. */
  collateral?: string;
}

export interface FillToEstimateDraft {
  targetEstimate: string;
  maxCollateralToUse: string;
}

export interface TargetDraft {
  /** Undefined while the user has not moved it off the market's own number. */
  value: number | undefined;
  budget: string;
}

export interface LimitOrderDraft {
  swapType: "buy" | "sell";
  shares: string;
  limitPrice: string;
  /** Price the pool is created at; only meaningful while the pool does not exist. */
  startingPrice?: string;
}

/** What the user typed in one market's trade widget, kept across unmounts. */
export interface TradeDraft {
  orderType?: SwapOrderType;
  /** The side last traded, for an outcome with nothing typed yet */
  swapType?: "buy" | "sell";
  fillToEstimate?: FillToEstimateDraft;
  // What each of these holds means nothing for another outcome, so they are kept by outcome token
  market?: Record<string, MarketDraft>;
  limit?: Record<string, LimitDraft>;
  limitOrder?: Record<string, LimitOrderDraft>;
  /** Set the odds and Set my number */
  target?: Record<string, TargetDraft>;
  /** The user's chance of each pick, in percent as typed, by outcome index */
  odds?: Record<number, string>;
}

export type TradeDrafts = Record<string, TradeDraft>;

/** The parts of a draft that keep what was typed for each outcome. */
export type OutcomeDraftSection = "market" | "limit" | "limitOrder" | "target";

/** The parts of a draft that a trade empties. */
export type TradeDraftSection = OutcomeDraftSection | "fillToEstimate";

/** Drafts are per market; keep only the last few so session storage cannot grow without bound. */
export const MAX_TRADE_DRAFTS = 5;

export function getTradeDraftKey(chainId: number, marketId: string): string {
  return `${chainId}-${marketId.toLowerCase()}`;
}

/**
 * Merge `patch` into the draft for `key`, section by section, and keep only the
 * `maxEntries` most recently written markets. The written key is always reinserted
 * last, so it counts as the most recent one.
 */
export function applyTradeDraft(
  drafts: TradeDrafts,
  key: string,
  patch: TradeDraft,
  maxEntries = MAX_TRADE_DRAFTS,
): TradeDrafts {
  const merged: TradeDrafts = {};

  for (const [draftKey, draft] of Object.entries(drafts)) {
    if (draftKey !== key) {
      merged[draftKey] = draft;
    }
  }
  merged[key] = { ...drafts[key], ...patch };

  const keys = Object.keys(merged);
  if (keys.length <= maxEntries) {
    return merged;
  }

  const pruned: TradeDrafts = {};
  for (const draftKey of keys.slice(keys.length - maxEntries)) {
    pruned[draftKey] = merged[draftKey];
  }
  return pruned;
}

/**
 * Drop one panel's section of the draft for `key`, keeping the order type and the
 * other panels' sections. With an `outcomeToken`, what was typed for other outcomes stays too.
 * Returns the same object when there is nothing to remove.
 */
export function clearTradeDraftSection(
  drafts: TradeDrafts,
  key: string,
  section: TradeDraftSection,
  outcomeToken?: string,
): TradeDrafts {
  const draft = drafts[key];
  if (!draft?.[section]) {
    return drafts;
  }
  if (outcomeToken && section !== "fillToEstimate") {
    const { [outcomeToken]: _traded, ...others } = draft[section] as Record<string, unknown>;
    return { ...drafts, [key]: { ...draft, [section]: others } };
  }
  const { [section]: _removed, ...rest } = draft;
  return { ...drafts, [key]: rest };
}

/** A stored order type is only valid while the market still offers it. */
export function readOrderType(orderType: SwapOrderType | undefined, offered: SwapOrderType[]): SwapOrderType {
  return orderType && offered.includes(orderType) ? orderType : "market";
}
