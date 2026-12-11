import { MarketTypes, getMarketStatus, getMarketType, isInvalidOutcome } from "@seer-pm/sdk/market";
import { type Market, MarketStatus } from "@seer-pm/sdk/market-types";
import { getAnswerTextFromMarket } from "@seer-pm/sdk/reality";
import { formatUsd } from "./market-status";

/** What a feed item links to and names */
export type LiveMarket = { id: `0x${string}`; chainId: number; url: string; name: string };

/**
 * One item of the Live pane. `latest` is a market's state now rather than something that happened, so it
 * has no date; the others are dated in seconds.
 */
export type LiveEvent = {
  key: string;
  kind: "new" | "answer" | "resolved" | "latest";
  label: string;
  what: string;
  at: number | null;
  market: LiveMarket;
};

export type LiveFeed = {
  /** When the feed was built, in seconds */
  generatedAt: number;
  /** Newest first */
  events: LiveEvent[];
  /** The markets' states now, the most money in pools first */
  latest: LiveEvent[];
};

/** "14 Dec 2026", in UTC so the server and the reader agree */
export function feedDay(seconds: number) {
  return new Date(seconds * 1000).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** The answer of a single-question market once it has one, as Reality.eth gives it */
function answerText(market: Market): string {
  const [q] = market.questions;
  return market.questions.length === 1 && q.finalize_ts > 0 ? getAnswerTextFromMarket(q, market) : "";
}

/**
 * The outcome its pools price highest. Only the name: the stored odds come from the pools' raw prices, and
 * the market page computes its own from what a trade would cost, so the two numbers can differ.
 */
function leadName(market: Market): string {
  const type = getMarketType(market);
  if (type !== MarketTypes.CATEGORICAL && type !== MarketTypes.MULTI_CATEGORICAL) return "";
  let best = -1;
  market.odds.forEach((odds, i) => {
    if (odds === null || !Number.isFinite(odds) || isInvalidOutcome(market, i)) return;
    if (best < 0 || odds > (market.odds[best] ?? 0)) best = i;
  });
  return best < 0 ? "" : market.outcomes[best];
}

function liveMarket(market: Market): LiveMarket {
  return { id: market.id, chainId: market.chainId, url: market.url ?? "", name: market.marketName };
}

function short(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** The design's events of one market after it was asked: answered, answer final, resolved */
function answerEvent(market: Market): LiveEvent | null {
  const m = liveMarket(market);
  const answered = market.questions.filter((q) => q.finalize_ts > 0);
  const final = Math.max(0, ...answered.map((q) => q.finalize_ts));
  if (!final) return null;
  const status = getMarketStatus(market);
  if (status === MarketStatus.ANSWER_NOT_FINAL) {
    return {
      key: `${m.id}:answer`,
      kind: "answer",
      label: "Answer posted",
      what: [answerText(market), `challenge window until ${feedDay(final)}`].filter(Boolean).join(" · "),
      // A question's answer opens its challenge window, which ends at finalize_ts
      at: Math.max(...answered.map((q) => q.finalize_ts - q.timeout)),
      market: m,
    };
  }
  if (status === MarketStatus.PENDING_EXECUTION) {
    return {
      key: `${m.id}:final`,
      kind: "answer",
      label: "Answer final",
      what: [answerText(market), "payout not yet reported on chain"].filter(Boolean).join(" · "),
      at: final,
      market: m,
    };
  }
  if (market.payoutReported) {
    return {
      key: `${m.id}:resolved`,
      kind: "resolved",
      label: "Resolved",
      what: answerText(market),
      at: final,
      market: m,
    };
  }
  return null;
}

/**
 * The Live pane's items for these markets: what happened by now, newest first, then each market's state
 * now, the most money in pools first. One creator's questions of one day are one item, since automated
 * batches would otherwise fill the feed with near copies.
 */
export function buildFeed(markets: Market[], now: number): Omit<LiveFeed, "generatedAt"> {
  const asked = new Map<string, { event: LiveEvent; creator: string; more: number }>();
  for (const market of [...markets].sort((a, b) => (b.blockTimestamp ?? 0) - (a.blockTimestamp ?? 0))) {
    if (!market.blockTimestamp) continue;
    const creator = market.creator ?? "";
    const group = `${creator.toLowerCase()}:${feedDay(market.blockTimestamp)}`;
    const seen = asked.get(group);
    if (seen && creator) {
      seen.more++;
      continue;
    }
    asked.set(creator ? group : market.id, {
      creator,
      more: 0,
      event: {
        key: `${market.id}:new`,
        kind: "new",
        label: "New question",
        what: "",
        at: market.blockTimestamp,
        market: liveMarket(market),
      },
    });
  }
  const news = [...asked.values()].map(({ event, creator, more }) => ({
    ...event,
    what: [creator ? `asked by ${short(creator)}` : "asked on Seer", more ? `and ${more} more that day` : ""]
      .filter(Boolean)
      .join(" · "),
  }));
  const events = [...news, ...markets.flatMap((m) => answerEvent(m) ?? [])]
    .filter((e) => e.at !== null && e.at * 1000 <= now)
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const latest = [...markets]
    .sort((a, b) => b.liquidityUSD - a.liquidityUSD)
    .map((market): LiveEvent => {
      const lead = leadName(market);
      return {
        key: `${market.id}:latest`,
        kind: "latest",
        label: market.payoutReported ? "Settled" : "Now",
        what: market.payoutReported
          ? answerText(market)
          : // Quoted, so an outcome named "No" does not read as "nobody leads"
            [lead && `“${lead}” leads`, `${formatUsd(market.liquidityUSD)} in pools`]
              .filter(Boolean)
              .join(" · "),
        at: null,
        market: liveMarket(market),
      };
    });
  return { events, latest };
}
