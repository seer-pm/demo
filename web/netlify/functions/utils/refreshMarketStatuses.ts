import { getMarketStatus } from "@seer-pm/sdk/market";
import { MarketStatus } from "@seer-pm/sdk/market-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { type LegacySubgraphMarket, mapGraphMarketFromDbResult } from "./markets.ts";
import type { Database } from "./supabase.ts";

/**
 * Statuses that can go stale without any indexer update: a market opens, and an answer becomes final,
 * just because time passes. `pending_execution` is read too, so that a change in how
 * `getMarketStatus` classifies final answers reaches markets with no further on-chain activity.
 */
const REFRESHABLE_STATUSES = [MarketStatus.NOT_OPEN, MarketStatus.ANSWER_NOT_FINAL, MarketStatus.PENDING_EXECUTION];

const PAGE_SIZE = 1000;
// The ids travel in the request URL, which limits how many fit in one update.
const UPDATE_CHUNK_SIZE = 100;

type StatusChange = { chainId: number; from: string; to: MarketStatus; ids: string[] };

/** Recomputes the stored `markets.status` that the market list filters by. Returns how many changed. */
export async function refreshMarketStatuses(supabase: SupabaseClient<Database>): Promise<number> {
  const changes = new Map<string, StatusChange>();

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("markets")
      .select("id, chain_id, status, subgraph_data")
      .in("status", REFRESHABLE_STATUSES)
      .not("subgraph_data", "is", null)
      .order("chain_id")
      .order("id")
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      throw new Error(`Failed to read markets to refresh their status: ${error.message}`);
    }

    for (const row of data) {
      const from = row.status!;
      const to = getMarketStatus(
        mapGraphMarketFromDbResult(row.subgraph_data as unknown as LegacySubgraphMarket, {
          id: row.id,
          chain_id: row.chain_id,
          open_interest_usd: 0,
        }),
      );
      if (to === from) {
        continue;
      }
      const key = `${row.chain_id}:${from}:${to}`;
      const change = changes.get(key) ?? { chainId: row.chain_id, from, to, ids: [] };
      change.ids.push(row.id);
      changes.set(key, change);
    }

    if (data.length < PAGE_SIZE) {
      break;
    }
  }

  let updated = 0;
  for (const { chainId, from, to, ids } of changes.values()) {
    for (let i = 0; i < ids.length; i += UPDATE_CHUNK_SIZE) {
      const { count, error } = await supabase
        .from("markets")
        .update({ status: to }, { count: "exact" })
        .eq("chain_id", chainId)
        // Skips a market whose status was written after it was read here.
        .eq("status", from)
        .in("id", ids.slice(i, i + UPDATE_CHUNK_SIZE));

      if (error) {
        throw new Error(`Failed to update market statuses from ${from} to ${to}: ${error.message}`);
      }
      updated += count ?? 0;
    }
  }

  return updated;
}
