import { ANSWERED_TOO_SOON, MarketStatus } from "@seer-pm/sdk";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./supabase.ts";

vi.hoisted(() => {
  process.env.SUPABASE_PROJECT_URL ||= "http://supabase.test";
  process.env.SUPABASE_API_KEY ||= "test-key";
});

import { refreshMarketStatuses } from "./refreshMarketStatuses.ts";

const now = Math.floor(Date.now() / 1000);
const HOUR = 3600;

type Row = { id: string; chain_id: number; status: string; subgraph_data: unknown };

function row(id: string, status: MarketStatus, openingTs: number, finalizeTs: number, bestAnswer = "0x01"): Row {
  const question = {
    id,
    opening_ts: String(openingTs),
    finalize_ts: String(finalizeTs),
    timeout: "1",
    bond: "0",
    min_bond: "0",
    best_answer: bestAnswer,
    is_pending_arbitration: false,
  };
  const subgraph_data = {
    id,
    marketName: "",
    outcomes: [],
    wrappedTokens: [],
    payoutNumerators: [],
    payoutReported: false,
    parentOutcome: "0",
    templateId: "2",
    outcomesSupply: "0",
    lowerBound: "0",
    upperBound: "0",
    questions: [{ question }],
  };
  return { id, chain_id: 100, status, subgraph_data };
}

/** Supabase client over an in-memory `markets` table that applies the PostgREST filters it receives. */
function marketsTable(rows: Row[], onRead?: () => void) {
  const fetchTable = async (input: RequestInfo | URL, init?: RequestInit) => {
    const params = new URL(String(input)).searchParams;
    const matching = rows.filter((r) =>
      (["id", "chain_id", "status"] as const).every((column) =>
        params.getAll(column).every((filter) => {
          const [, operator, value] = filter.match(/^(eq|in)\.(.*)$/)!;
          const accepted = operator === "in" ? value.slice(1, -1).split(",") : [value];
          return accepted.includes(String(r[column]));
        }),
      ),
    );

    if (init?.method === "PATCH") {
      for (const r of matching) Object.assign(r, JSON.parse(String(init.body)));
      return new Response(null, { status: 204, headers: { "content-range": `*/${matching.length}` } });
    }

    const offset = Number(params.get("offset"));
    const page = structuredClone(matching.slice(offset, offset + Number(params.get("limit"))));
    onRead?.();
    return Response.json(page);
  };
  return createClient<Database>("http://supabase.test", "test-key", { global: { fetch: fetchTable } });
}

describe("refreshMarketStatuses", () => {
  it("moves markets whose opening or correction deadline has passed", async () => {
    const rows = [
      row("0xopened", MarketStatus.NOT_OPEN, now - HOUR, 0),
      row("0xfinal", MarketStatus.ANSWER_NOT_FINAL, now - 2 * HOUR, now - HOUR),
      row("0xtoosoon", MarketStatus.ANSWER_NOT_FINAL, now - 2 * HOUR, now - HOUR, ANSWERED_TOO_SOON),
      row("0xfuture", MarketStatus.NOT_OPEN, now + HOUR, 0),
      row("0xcorrectable", MarketStatus.ANSWER_NOT_FINAL, now - HOUR, now + HOUR),
    ];

    expect(await refreshMarketStatuses(marketsTable(rows))).toBe(3);
    expect(Object.fromEntries(rows.map((r) => [r.id, r.status]))).toEqual({
      "0xopened": MarketStatus.OPEN,
      "0xfinal": MarketStatus.PENDING_EXECUTION,
      "0xtoosoon": MarketStatus.OPEN,
      "0xfuture": MarketStatus.NOT_OPEN,
      "0xcorrectable": MarketStatus.ANSWER_NOT_FINAL,
    });
  });

  it("keeps a status written after the market was read", async () => {
    const rows = [row("0x1", MarketStatus.ANSWER_NOT_FINAL, now - 2 * HOUR, now - HOUR)];
    const supabase = marketsTable(rows, () => {
      rows[0].status = MarketStatus.CLOSED;
    });

    expect(await refreshMarketStatuses(supabase)).toBe(0);
    expect(rows[0].status).toBe(MarketStatus.CLOSED);
  });

  it("covers more markets than fit in one page", async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => row(`0x${i}`, MarketStatus.NOT_OPEN, now - HOUR, 0));

    expect(await refreshMarketStatuses(marketsTable(rows))).toBe(1001);
    expect(rows.every((r) => r.status === MarketStatus.OPEN)).toBe(true);
  });
});
