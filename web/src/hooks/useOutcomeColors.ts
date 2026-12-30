import { CHART_COLORS, useOutcomeColorOrder } from "@/components/Market/MarketChart/MarketChart";
import type { Market } from "@seer-pm/sdk";
import { useMemo } from "react";

/** The colour the price chart gives each outcome. The ones without price history follow in `rest`'s order. */
export function useOutcomeColors(market: Market, rest: number[]): (outcomeIndex: number) => string {
  const colorOrder = useOutcomeColorOrder(market);
  return useMemo(() => {
    const order = [...new Set([...colorOrder.map((name) => market.outcomes.indexOf(name)), ...rest])];
    return (outcomeIndex: number) => {
      const i = order.indexOf(outcomeIndex);
      return i >= 0 && i < 6 ? `var(--chart-${i + 1})` : CHART_COLORS[Math.max(i, 0) % CHART_COLORS.length];
    };
  }, [market, rest, colorOrder]);
}
