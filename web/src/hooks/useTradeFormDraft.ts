import {
  type OutcomeDraftSection,
  type SwapOrderType,
  type TradeDraft,
  type TradeDraftSection,
  type TradeDrafts,
  applyTradeDraft,
  clearTradeDraftSection,
  getTradeDraftKey,
  readOrderType,
} from "@/lib/trade-draft";
import { getOrderTypes } from "@/lib/trade-widget";
import type { Market } from "@seer-pm/sdk";
import { useCallback, useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

type State = {
  drafts: TradeDrafts;
};

type Action = {
  setTradeDraft: (key: string, patch: TradeDraft) => void;
  clearTradeDraftSection: (key: string, section: TradeDraftSection, outcomeToken?: string) => void;
};

/**
 * What the user typed in a market's trade widget, kept outside React so it survives
 * the widget unmounting: switching order type, closing the
 * mobile drawer, or the outcome token reloading while the wallet is busy between
 * an approval and the swap itself.
 *
 * Session storage (not local storage like `useGlobalState`): the draft should outlive
 * a page reload in this tab, not the tab itself.
 */
const useTradeFormDraft = create<State & Action>()(
  persist(
    (set) => ({
      drafts: {},
      setTradeDraft: (key: string, patch: TradeDraft) =>
        set((state) => ({
          drafts: applyTradeDraft(state.drafts, key, patch),
        })),
      clearTradeDraftSection: (key: string, section: TradeDraftSection, outcomeToken?: string) =>
        set((state) => ({
          drafts: clearTradeDraftSection(state.drafts, key, section, outcomeToken),
        })),
    }),
    {
      name: "seer-trade-draft",
      storage: createJSONStorage(() => sessionStorage),
    },
  ),
);

/**
 * Draft accessors for one market. `getDraft` reads a snapshot instead of subscribing:
 * the panels seed their form defaults from it once and own the value afterwards.
 *
 * `clearDraft` drops one panel's section after a trade. The order type is left alone
 * so the widget stays on the same panel. The form itself is emptied by
 * `useOnTradeDraftCleared`, not by the trade callback: see there.
 */
export function useMarketTradeDraft(market: Market) {
  const key = getTradeDraftKey(market.chainId, market.id);
  const setTradeDraft = useTradeFormDraft((state) => state.setTradeDraft);
  const clearSection = useTradeFormDraft((state) => state.clearTradeDraftSection);

  const getDraft = useCallback(() => useTradeFormDraft.getState().drafts[key], [key]);
  const setDraft = useCallback((patch: TradeDraft) => setTradeDraft(key, patch), [key, setTradeDraft]);
  /** Keeps what was typed for one outcome, next to what the others have. */
  const setOutcomeDraft = useCallback(
    <S extends OutcomeDraftSection>(section: S, outcomeToken: string, draft: NonNullable<TradeDraft[S]>[string]) =>
      setTradeDraft(key, { [section]: { ...getDraft()?.[section], [outcomeToken]: draft } }),
    [key, getDraft, setTradeDraft],
  );
  const clearDraft = useCallback(
    (section: TradeDraftSection, outcomeToken?: string) => clearSection(key, section, outcomeToken),
    [key, clearSection],
  );

  return { getDraft, setDraft, setOutcomeDraft, clearDraft };
}

/**
 * Run `onCleared` when this panel's draft section is dropped, i.e. when a trade went
 * through. The widget returns null while the outcome token reloads, which happens
 * during a trade, so the panel that started it may have been replaced by a fresh
 * instance (seeded from the draft, so showing the traded values) by the time the
 * trade callback fires. Calling reset() from that callback reaches the old, dead
 * instance; reacting to the store empties the form of whichever instance is mounted.
 */
export function useOnTradeDraftCleared(
  market: Market,
  section: TradeDraftSection,
  onCleared: () => void,
  /** The outcome to watch, for the sections that keep one draft of each */
  outcomeToken?: string,
) {
  const key = getTradeDraftKey(market.chainId, market.id);
  const isCleared = useTradeFormDraft((state) => {
    const draft = state.drafts[key];
    const typed = draft?.[section];
    return (outcomeToken ? (typed as Record<string, unknown> | undefined)?.[outcomeToken] : typed) === undefined;
  });

  const onClearedRef = useRef(onCleared);
  onClearedRef.current = onCleared;
  // Only the transition counts: a panel mounting with no draft has nothing to empty.
  const wasClearedRef = useRef(isCleared);

  useEffect(() => {
    if (isCleared && !wasClearedRef.current) {
      onClearedRef.current();
    }
    wasClearedRef.current = isCleared;
  }, [isCleared]);
}

/** The number and the budget of an order that trades toward the user's own number, kept in the draft. */
export function useTargetDraft(market: Market, outcomeToken: string) {
  const { getDraft, setOutcomeDraft, clearDraft } = useMarketTradeDraft(market);
  const [draft] = useState(() => getDraft()?.target?.[outcomeToken]);
  const [value, setValue] = useState(draft?.value);
  const [budget, setBudget] = useState(draft?.budget ?? "");

  useEffect(() => {
    setOutcomeDraft("target", outcomeToken, { value, budget });
  }, [outcomeToken, value, budget, setOutcomeDraft]);
  const onCleared = () => {
    setValue(undefined);
    setBudget("");
  };
  useOnTradeDraftCleared(market, "target", onCleared, outcomeToken);

  return { value, setValue, budget, setBudget, clearDraft: () => clearDraft("target", outcomeToken) };
}

/** The stored order type for this market, sanitized against what the market offers. */
export function useTradeOrderType(market: Market | undefined): SwapOrderType {
  return useTradeFormDraft((state) =>
    market
      ? readOrderType(state.drafts[getTradeDraftKey(market.chainId, market.id)]?.orderType, getOrderTypes(market))
      : "market",
  );
}

export { useTradeFormDraft };
