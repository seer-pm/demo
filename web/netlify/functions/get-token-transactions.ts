import type { Market, SupportedChain, TokenTransfer, TransactionData } from "@seer-pm/sdk";
import { getComputedPoolAddressesForMarket, reconstructSplitMergeRedeemFromTransfers } from "@seer-pm/sdk";
import { createClient } from "@supabase/supabase-js";
import type { Address } from "viem";
import { isAddress } from "viem";
import { tokensTransfersRowToTransfer } from "./utils/airdropCalculation/getAllTransfers";
import { V4_POOL_MANAGER_ADDRESS, fetchMarketLiquidityPoolTxKeys, fetchV4Legs } from "./utils/marketLiquidityEvents";
import { getMarketLiquidityHoldersCached, mergeTokenHolders } from "./utils/marketLiquidityHolders";
import { getMarketByChainAndId } from "./utils/markets";
import { parseCollateralProfileQueryParam } from "./utils/resolveCollateralParam";
import type { Database } from "./utils/supabase";
import { getTokenHolders } from "./utils/token-transactions";

const supabase = createClient<Database>(process.env.SUPABASE_PROJECT_URL!, process.env.SUPABASE_API_KEY!);

/** Upper bound on wallets resolved per response; comfortably covers what the holder and activity tables render. */
const USERNAME_ADDRESS_CAP = 200;

/**
 * Seer usernames for the given wallets, keyed by lowercase address.
 *
 * Wallets without one are omitted: usernames are optional, and the UI falls back to an ENS name or
 * a generated nickname. A lookup failure degrades the label rather than failing the whole response.
 */
async function getUsernames(addresses: string[]): Promise<Record<string, string>> {
  const normalized = [...new Set(addresses.map((address) => address.toLowerCase()))].slice(0, USERNAME_ADDRESS_CAP);
  if (normalized.length === 0) return {};

  const { data, error } = await supabase.from("users").select("id, username").in("id", normalized);
  if (error) {
    console.error("get-token-transactions: usernames", error);
    return {};
  }

  return Object.fromEntries(
    (data ?? []).flatMap((row) => (row.username ? [[row.id.toLowerCase(), row.username] as const] : [])),
  );
}

/** Primary-collateral legs for the given tx hashes (list length bounded by `distinctTxCap` in the caller). */
async function listPrimaryCollateralTransfersForTxHashesAll(
  chainId: number,
  primaryToken: string,
  txHashes: string[],
): Promise<TokenTransfer[]> {
  if (txHashes.length === 0) return [];
  const { data, error } = await supabase
    .from("tokens_transfers")
    .select()
    .eq("chain_id", chainId)
    .eq("token", primaryToken.toLowerCase())
    .in("tx_hash", txHashes);
  if (error) throw new Error(`tokens_transfers primary for tx hashes: ${error.message}`);
  return (data ?? []).map(tokensTransfersRowToTransfer);
}

type GetRecentTransactionsOptions = {
  fetchLimit: number;
  /**
   * If true: derive distinct tx hashes from the outcome batch, fetch primary-collateral rows for those txs,
   * and concatenate — intended for SMR/swap reconstruct (needs outcome + cash legs).
   */
  withMainCollateral?: boolean;
  /** Max distinct tx hashes to enrich with primary when `withMainCollateral` (default 100). */
  distinctTxCap?: number;
};

type GetRecentTransactionsResult = {
  outcomeBatch: TokenTransfer[];
  mergedWithPrimary?: TokenTransfer[];
};

async function getRecentTransactions(
  tokenIds: string[],
  chainId: number,
  account: Address | undefined,
  options: GetRecentTransactionsOptions,
  primaryToken: string,
): Promise<GetRecentTransactionsResult> {
  const { fetchLimit, withMainCollateral, distinctTxCap = 100 } = options;

  let query = supabase
    .from("tokens_transfers")
    .select()
    .eq("chain_id", chainId)
    .in(
      "token",
      tokenIds.map((id) => id.toLowerCase()),
    )
    .order("timestamp", { ascending: false });

  if (account) {
    const accountLc = account.toLowerCase();
    query = query.or(`from.eq.${accountLc},to.eq.${accountLc}`);
  }

  const { data } = await query.limit(fetchLimit);
  const outcomeBatch = data?.map(tokensTransfersRowToTransfer) || [];

  let mergedWithPrimary: TokenTransfer[] | undefined;
  if (withMainCollateral) {
    const firstDistinctTxHashes = [...new Set(outcomeBatch.map((t) => t.tx_hash))].slice(0, distinctTxCap);
    if (firstDistinctTxHashes.length > 0) {
      const hashSet = new Set(firstDistinctTxHashes);
      const firstDistinctOutcomeSubset = outcomeBatch.filter((t) => hashSet.has(t.tx_hash));
      const primaryRows = await listPrimaryCollateralTransfersForTxHashesAll(
        chainId,
        primaryToken,
        firstDistinctTxHashes,
      );
      mergedWithPrimary = [...firstDistinctOutcomeSubset, ...primaryRows];
    }
  }

  return { outcomeBatch, mergedWithPrimary };
}

/** Single outcome-token query window; response trims to `RECENT_TRANSFERS_RESPONSE_LIMIT` rows. */
const RECENT_TRANSFERS_FETCH_LIMIT = 500;
const RECENT_TRANSFERS_RESPONSE_LIMIT = 100;

export default async (req: Request) => {
  try {
    const url = new URL(req.url);
    const tokenIdsParam = url.searchParams.get("tokenIds");
    const chainId = url.searchParams.get("chainId");
    const accountParam = url.searchParams.get("account");

    if (!chainId) {
      return new Response(JSON.stringify({ error: "chainId parameter is required" }), {
        status: 400,
        headers: {
          "Content-Type": "application/json",
        },
      });
    }

    const chainIdNum = Number(chainId);
    if (!Number.isInteger(chainIdNum)) {
      return new Response(JSON.stringify({ error: "chainId must be a valid number" }), {
        status: 400,
        headers: {
          "Content-Type": "application/json",
        },
      });
    }

    const supportedChain = chainIdNum as SupportedChain;
    const collateralResolved = parseCollateralProfileQueryParam(
      supportedChain,
      url.searchParams.get("collateralProfile"),
    );
    if ("error" in collateralResolved) {
      return new Response(JSON.stringify({ error: collateralResolved.error }), {
        status: collateralResolved.status,
        headers: { "Content-Type": "application/json" },
      });
    }

    const account = accountParam?.trim();
    if (account && !isAddress(account)) {
      return new Response(JSON.stringify({ error: "account must be a valid address" }), {
        status: 400,
        headers: {
          "Content-Type": "application/json",
        },
      });
    }

    const marketIdParam = url.searchParams.get("marketId")?.trim();
    let market: Market | undefined;
    if (marketIdParam && isAddress(marketIdParam)) {
      try {
        market = (await getMarketByChainAndId(supportedChain, marketIdParam as Address)) ?? undefined;
      } catch {
        market = undefined;
      }
    }

    const tokenIds = tokenIdsParam
      ? tokenIdsParam
          .split(",")
          .map((id) => id.trim())
          .filter((id) => id.length > 0)
      : [];

    /** Query tokens: from market when `marketId` resolved, else from `tokenIds` (requires `tokenIds` if market missing). */
    const effectiveTokenIds = market
      ? [...market.wrappedTokens].map((t) => String(t).trim()).filter((id) => id.length > 0)
      : tokenIds;

    if (effectiveTokenIds.length === 0) {
      return new Response(
        JSON.stringify({
          error:
            "Provide tokenIds (comma-separated) or a marketId that resolves on this chain so outcome tokens can be derived.",
        }),
        {
          status: 400,
          headers: {
            "Content-Type": "application/json",
          },
        },
      );
    }

    // The three reads are independent, and the LP crawl is the slow one: awaiting it between the
    // other two put its latency straight into the response instead of overlapping with them.
    const [directHolders, liquidity, { outcomeBatch, mergedWithPrimary }] = await Promise.all([
      getTokenHolders(supabase, chainIdNum, effectiveTokenIds),
      market
        ? getMarketLiquidityHoldersCached(market).catch((e) => {
            console.error("get-token-transactions: liquidity holders", e);
            return null;
          })
        : null,
      getRecentTransactions(
        effectiveTokenIds,
        chainIdNum,
        account as Address | undefined,
        {
          fetchLimit: RECENT_TRANSFERS_FETCH_LIMIT,
          withMainCollateral: Boolean(market),
          distinctTxCap: 100,
        },
        collateralResolved.primaryCollateral.address,
      ),
    ]);
    // The PoolManager holds the reserves of every V4 pool, so it is a pool here, not a holder. It is
    // known without the LP crawl, so it stays out of the list when the crawl fails too.
    const poolManager = V4_POOL_MANAGER_ADDRESS[chainIdNum];
    const topHolders = mergeTokenHolders(directHolders, liquidity?.holders ?? {}, [
      ...(liquidity?.poolAddresses ?? []),
      ...(poolManager ? [poolManager] : []),
    ]);
    const recentTransactions = outcomeBatch.slice(0, RECENT_TRANSFERS_RESPONSE_LIMIT);

    let recentActivity: TransactionData[] = [];
    if (market && mergedWithPrimary) {
      // The LP crawl asks the DEX subgraph which pools exist, so it covers fee tiers and factories
      // the CREATE2 derivation inside the SDK cannot. That derivation stays the fallback, for a
      // market whose crawl failed and for the chains whose subgraph has no pool data at all.
      const poolAddresses = liquidity?.poolAddresses?.length
        ? (liquidity.poolAddresses as Address[])
        : getComputedPoolAddressesForMarket(market);
      // Only as far back as the rows being classified. A market's whole event history is a crawl of
      // its own, and every transaction outside this window is one no row can be keyed against.
      const windowStart = mergedWithPrimary.reduce(
        (earliest, transfer) => Math.min(earliest, Number(transfer.timestamp)),
        Number.POSITIVE_INFINITY,
      );
      // A subgraph failure costs the trade / liquidity distinction, not the feed: without the keys
      // every pool leg reads as a trade, which is the labelling this endpoint served before.
      const [liquidityPoolTxKeys, v4] = await Promise.all([
        Number.isFinite(windowStart)
          ? fetchMarketLiquidityPoolTxKeys(market, windowStart).catch((e) => {
              console.error("get-token-transactions: liquidity events", e);
              return undefined;
            })
          : undefined,
        // Without its events a V4 leg could be a limit order, so a failure leaves the V4 rows out. The
        // PoolManager is still passed, or a hop from a V3 pool to it would read as its own purchase.
        fetchV4Legs(supportedChain, mergedWithPrimary).catch((e) => {
          console.error("get-token-transactions: v4 events", e);
          return poolManager && { poolManager, legTypes: new Map() };
        }),
      ]);

      try {
        recentActivity = reconstructSplitMergeRedeemFromTransfers(
          mergedWithPrimary,
          market,
          collateralResolved.primaryCollateral,
          { identifySwaps: true, poolAddresses, liquidityPoolTxKeys, v4 },
        );
      } catch (e) {
        console.error("get-token-transactions: recentActivity", e);
        recentActivity = [];
      }
    }

    const usernames = await getUsernames([
      ...Object.values(topHolders).flatMap((holders) => holders.map((holder) => String(holder.address))),
      ...recentActivity.flatMap((row) => (row.trader ? [String(row.trader)] : [])),
    ]);
    const holdersWithUsernames = Object.fromEntries(
      Object.entries(topHolders).map(([tokenId, holders]) => [
        tokenId,
        holders.map((holder) => ({ ...holder, username: usernames[String(holder.address).toLowerCase()] })),
      ]),
    );
    const activityWithUsernames = recentActivity.map((row) => ({
      ...row,
      username: row.trader ? usernames[String(row.trader).toLowerCase()] : undefined,
    }));

    return new Response(
      JSON.stringify(
        {
          topHolders: holdersWithUsernames,
          // Deliberately not enriched: a transfer has a `from` and a `to`, so there is no single
          // wallet to attribute a username to, and nothing renders this list today.
          recentTransactions,
          recentActivity: activityWithUsernames,
          totalTokens: effectiveTokenIds.length,
          totalTransactions: recentTransactions.length,
          tokenIds: effectiveTokenIds.map((id) => id.toLowerCase()),
          chainId: chainIdNum,
        },
        (_, value) => (typeof value === "bigint" ? value.toString() : value),
      ),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=300", // Cache for 5 minutes
        },
      },
    );
  } catch (error) {
    console.error("Error fetching token transactions:", error);
    return new Response(
      JSON.stringify({
        error: error.message || "Internal server error",
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
        },
      },
    );
  }
};
