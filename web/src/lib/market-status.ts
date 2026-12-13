import { MarketStatus } from "@seer-pm/sdk/market-types";

/** A status as the redesign names it: a short badge label and the sentence its tooltip explains it with */
export const STATUS_BADGE: Record<
  MarketStatus,
  { label: string; tip: string; tone?: "pos" | "warn" | "info" | "neg" }
> = {
  [MarketStatus.NOT_OPEN]: {
    label: "Trading open",
    tip: "Trading is open. The Reality.eth question does not accept answers yet.",
  },
  [MarketStatus.OPEN]: {
    label: "Awaiting answer",
    tip: "The event date has passed. The market waits for a Reality.eth answer; trading continues until it settles.",
    tone: "info",
  },
  [MarketStatus.ANSWER_NOT_FINAL]: {
    label: "Answered, challenge window",
    tip: "Reality.eth has an answer. Anyone can challenge it with a higher bond until the window closes.",
    tone: "warn",
  },
  [MarketStatus.IN_DISPUTE]: {
    label: "In dispute",
    tip: "The answer was challenged and Kleros arbitrates it.",
    tone: "neg",
  },
  [MarketStatus.PENDING_EXECUTION]: {
    label: "Pending execution",
    tip: "The answer is final; the payout is waiting to be reported on-chain.",
    tone: "info",
  },
  [MarketStatus.CLOSED]: {
    label: "Resolved",
    tip: "The market resolved. Winning outcome tokens redeem for collateral.",
    tone: "pos",
  },
};

/** A market without liquidity cannot be traded, so its first status says so */
export function statusBadge(status: MarketStatus, hasLiquidity: boolean) {
  if (status === MarketStatus.NOT_OPEN && !hasLiquidity) {
    return {
      label: "Liquidity required",
      tip: "Nobody has added liquidity yet, so the market cannot be traded.",
      tone: "warn" as const,
    };
  }
  return STATUS_BADGE[status];
}

/** Dollar amounts in cards and lists: $7.5K, $231K, $1.2M */
export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "$0";
  if (amount < 1000) return `$${amount < 10 ? amount.toFixed(2) : Math.round(amount)}`;
  const units: [number, string][] = [
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ];
  for (const [n, s] of units) {
    if (amount >= n) {
      const v = amount / n;
      return `$${v < 10 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v)}${s}`;
    }
  }
  return `$${amount}`;
}

/** Percentages: one decimal, "<0.1%" for tiny values */
export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return "–";
  if (value > 0 && value < 0.1) return "<0.1%";
  return `${value.toFixed(1)}%`;
}
