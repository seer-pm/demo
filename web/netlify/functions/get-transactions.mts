import type { MarketDataMapping, SupportedChain, Token, TransactionData } from "@seer-pm/sdk";
import type { Market } from "@seer-pm/sdk/market-types";
import { type Address, isAddress } from "viem";
import { fetchLastActivityTimestampForWallets, supportedChainIds } from "./utils/accountLastActivity";
import { loadAccountMarkets } from "./utils/accountMarkets";
import { getPublicClientByChainId } from "./utils/config";
import { getMappingsCached } from "./utils/mappingsCache";
import { parseChainIdQueryParam } from "./utils/parseChainIdParam";
import {
  type ActivityCachedPayload,
  isActivityCacheFresh,
  readJsonBlob,
  writeJsonBlob,
} from "./utils/portfolioBlobCache";
import { type PortfolioIdentity, resolvePortfolioIdentity } from "./utils/portfolioIdentity";
import { parseCollateralProfileQueryParam } from "./utils/resolveCollateralParam";
import { fetchAccountConditionalTransactions } from "./utils/transactions/fetchAccountConditionalEvents";
import { fetchAccountDexTransactions } from "./utils/transactions/fetchAccountDexEvents";

const PORTFOLIO_TRANSACTIONS_STORE = "portfolio-transactions";

type TransactionsCachePayload = ActivityCachedPayload<{
  transactions: TransactionData[];
  /** Some wallet, chain or source did not fully answer: serve briefly, keep refreshing behind it. */
  partial?: boolean;
}>;

/**
 * Transaction history is append-only and `lastActivityTs` invalidates it exactly, so the shared
 * 10-minute portfolio TTL only exists here to cover indexer lag. Positions keep the short default:
 * they are repriced, this is not.
 */
const TRANSACTIONS_TTL_MS = 24 * 60 * 60 * 1000;
/** A payload written from a degraded pass is served for this long only, never for the full TTL. */
const PARTIAL_TTL_MS = 5 * 60 * 1000;

const EVENT_TYPE_GROUPS = {
  swap: new Set<TransactionData["type"]>(["swap", "bought", "sold"]),
  lp: new Set<TransactionData["type"]>(["lp", "lp-burn"]),
  ctf: new Set<TransactionData["type"]>(["split", "merge", "redeem"]),
};

type EventTypeFilter = keyof typeof EVENT_TYPE_GROUPS;

function isEventTypeFilter(value: string): value is EventTypeFilter {
  return value in EVENT_TYPE_GROUPS;
}

function jsonError(error: string, status: number) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function jsonOk(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * One wallet's rows on one chain, plus whether any source was lost.
 *
 * `failed` matters as much as the rows: a source that rejects leaves a partial view, and the caller
 * counts the wallet as degraded so it is never frozen into the blob. Without that, an indexer blip
 * on the conditional source caches a swaps-only history for the full TTL — exactly the pre-fix view
 * the widened ownership exists to eliminate.
 */
async function getEvents(
  mappings: MarketDataMapping | null,
  account: Address,
  chainId: SupportedChain,
  primaryCollateral: Token | undefined,
  preferMarketIds: string[],
  walletTokenIds: string[],
): Promise<{ events: TransactionData[]; failed: boolean }> {
  const sources: { name: string; promise: Promise<TransactionData[]> }[] = [
    {
      name: "dex",
      promise: mappings
        ? fetchAccountDexTransactions(mappings, account, chainId, undefined, undefined, { walletTokenIds })
        : Promise.resolve([]),
    },
    {
      name: "conditional",
      promise: fetchAccountConditionalTransactions(account, chainId, primaryCollateral, preferMarketIds),
    },
  ];
  const results = await Promise.allSettled(sources.map((s) => s.promise));
  const events: TransactionData[] = [];
  let failed = false;
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    if (result.status === "fulfilled") {
      events.push(...result.value);
    } else {
      failed = true;
      console.warn("get-transactions: event source failed", {
        source: sources[i].name,
        chainId,
        error: result.reason instanceof Error ? result.reason.message : String(result.reason),
      });
    }
  }
  return { events, failed };
}

/**
 * One chain's rows for every wallet in the set, merged.
 *
 * The market universe and the token mappings are resolved once over the union rather than per
 * wallet: `getMappingsCached` keys off the exact sorted market id set, so two wallets with
 * different sets would each miss the cache and pay a full `getMappings` RPC pass.
 */
async function getTransactions(
  wallets: Address[],
  chainId: SupportedChain,
): Promise<{ transactions: TransactionData[]; failedWallets: Address[]; okWallets: number }> {
  const started = Date.now();
  // Per wallet, so one executor's failed market load degrades the merged view instead of failing
  // the chain. A failed `getMappingsCached` below is chain-wide and does reject.
  const marketResults = await Promise.allSettled(wallets.map((wallet) => loadAccountMarkets(wallet, chainId)));
  const marketLoadMs = Date.now() - started;
  const failedWallets: Address[] = [];
  // Wallets whose markets loaded but whose event sources did not fully answer. Merged into
  // `failedWallets` below so both kinds of degradation block the cache write.
  const degradedWallets: Address[] = [];
  const ok: { wallet: Address; markets: Market[] }[] = [];
  marketResults.forEach((result, index) => {
    if (result.status === "fulfilled") {
      ok.push({ wallet: wallets[index], markets: result.value.markets });
    } else {
      failedWallets.push(wallets[index]);
      console.warn("get-transactions: wallet market load failed", {
        chainId,
        wallet: wallets[index],
        error: result.reason,
      });
    }
  });

  const markets = [
    ...new Map(ok.flatMap((entry) => entry.markets).map((market) => [market.id.toLowerCase(), market])).values(),
  ];
  const mappingsStarted = Date.now();
  const mappings =
    markets.length === 0 ? null : await getMappingsCached(getPublicClientByChainId(chainId), markets, chainId);
  const mappingsMs = Date.now() - mappingsStarted;

  const collateralResolved = parseCollateralProfileQueryParam(chainId, null);
  if ("error" in collateralResolved) {
    console.warn("get-transactions: no primary collateral, CTF ownership stays narrow", {
      chainId,
      error: collateralResolved.error,
    });
  }
  const primaryCollateral = "error" in collateralResolved ? undefined : collateralResolved.primaryCollateral;

  const eventsStarted = Date.now();
  const perWallet = await Promise.all(
    ok.map(async ({ wallet, markets: walletMarkets }) => {
      // The wallet's own market universe, not the merged one: `dedupeConditionalEventLegs` picks a
      // fanned-out leg's market from this set, and `marketPeriodBuckets` passes the per-wallet set
      // too. Handing it the union would let a leg land on a market only a sibling executor touched,
      // and the same redeem would then show under one market here and count under another there.
      const preferMarketIds = walletMarkets.map((market) => market.id.toLowerCase());
      // Same reason, applied to the DEX filter: querying the union means one wallet pays for every
      // sibling's markets, and `dexTokenIdsForWallet` intersects, so this can only narrow.
      const walletTokenIds = walletMarkets.flatMap((market) =>
        market.wrappedTokens.map((token) => String(token).toLowerCase()),
      );
      const { events, failed } = await getEvents(
        mappings,
        wallet,
        chainId,
        primaryCollateral,
        preferMarketIds,
        walletTokenIds,
      );
      if (failed) {
        degradedWallets.push(wallet);
      }
      return events.map((row) => ({ row, wallet }));
    }),
  );
  const eventsMs = Date.now() - eventsStarted;
  const data = perWallet.flat();

  // Per-phase, because a regression here is invisible in a single total: the market scan, the
  // symbol multicall and the event sources fail slow in very different ways.
  console.log("get-transactions: chain", {
    chainId,
    ms: Date.now() - started,
    marketLoadMs,
    mappingsMs,
    eventsMs,
    wallets: ok.length,
    failedWallets: failedWallets.length,
    markets: markets.length,
    rows: data.length,
  });

  const tokenIdToTokenSymbolMapping = mappings?.tokenIdToTokenSymbolMapping;
  const transactions = data.map(({ row: x, wallet }) => {
    function parseSymbol(tokenAddress?: string) {
      return tokenAddress && tokenIdToTokenSymbolMapping
        ? tokenIdToTokenSymbolMapping[tokenAddress.toLowerCase()]
        : undefined;
    }
    return {
      ...x,
      chainId,
      sourceWallet: wallet,
      collateralSymbol: parseSymbol(x.collateral),
      token0Symbol: x.token0Symbol ?? parseSymbol(x.token0),
      token1Symbol: x.token1Symbol ?? parseSymbol(x.token1),
      tokenInSymbol: x.tokenInSymbol ?? parseSymbol(x.tokenIn),
      tokenOutSymbol: x.tokenOutSymbol ?? parseSymbol(x.tokenOut),
    };
  });
  return { transactions, failedWallets: [...failedWallets, ...degradedWallets], okWallets: ok.length };
}

/**
 * Identity of a row across the wallets that can both see it.
 *
 * The DEX filter is `origin = w OR recipient = w`, so an executor trade signed by its owner comes
 * back for the owner (as `origin`) and for the executor (as `recipient`) — the same swap, twice.
 * `eventId` is the source row id and settles it exactly; the composite is the fallback for rows
 * that carry none, and is deliberately over-specified rather than under.
 *
 * `eventId` needs the type beside it because it is unique per subgraph table, not across them:
 * `Swap`, `Mint` and `Burn` each mint ids of the form `<txHash>#<counter>` from one namespace, so a
 * swap and a mint in the same transaction can carry the same id and would otherwise collapse into
 * one row.
 */
function transactionKey(tx: TransactionData): string {
  if (tx.eventId) return `${tx.chainId}:${tx.type}:${tx.eventId}`;
  return [
    tx.chainId,
    tx.type,
    tx.transactionHash,
    tx.marketId,
    tx.tokenIn,
    tx.tokenOut,
    tx.amountIn,
    tx.amountOut,
    tx.amount,
    tx.payout,
  ].join("|");
}

/** First occurrence wins. Callers iterate `[account, ...executors]`, so a row both wallets can see
 * is attributed to the account and shows no executor badge. */
function dedupeTransactions(transactions: TransactionData[]): TransactionData[] {
  const seen = new Map<string, TransactionData>();
  for (const tx of transactions) {
    const key = transactionKey(tx);
    if (!seen.has(key)) seen.set(key, tx);
  }
  return [...seen.values()];
}

/**
 * Newest first. The trailing tie-breaks matter now that the list merges several wallets: two of
 * them trading in the same block is an ordinary tie, and this array is what gets frozen into the
 * blob and paginated, so an unstable order would shuffle rows between pages across requests.
 */
function sortTransactions(transactions: TransactionData[]): TransactionData[] {
  return [...transactions].sort(
    (a, b) =>
      (b.timestamp ?? 0) - (a.timestamp ?? 0) ||
      b.blockNumber - a.blockNumber ||
      (a.transactionHash ?? "").localeCompare(b.transactionHash ?? "") ||
      (a.eventId ?? "").localeCompare(b.eventId ?? ""),
  );
}

async function computeAllChainTransactions(
  identity: PortfolioIdentity,
): Promise<{ transactions: TransactionData[]; failures: number }> {
  const chainIds = supportedChainIds();
  const results = await Promise.allSettled(chainIds.map((id) => getTransactions(identity.walletsForChain(id), id)));
  const transactions: TransactionData[] = [];
  let failures = 0;
  let okWallets = 0;
  for (const result of results) {
    if (result.status === "fulfilled") {
      transactions.push(...result.value.transactions);
      // A degraded wallet still counts as a failure so the partial result is never cached.
      failures += result.value.failedWallets.length;
      okWallets += result.value.okWallets;
    } else {
      failures += 1;
      console.warn("get-transactions: chain compute failed", result.reason);
    }
  }
  // Chain-level rejection is no longer the only way to load nothing: `getTransactions` catches its
  // market loads per wallet, so a total indexer outage *fulfills* every chain with an empty list and
  // a full `failedWallets`. Counting the wallets that actually loaded is what separates "this
  // account has no transactions" from "we could not read any of them"; without it the second one
  // renders as an empty history rather than an error. An account with genuinely no rows still
  // counts here — `loadAccountMarkets` resolves to `[]` and the wallet is one that loaded.
  if (results.every((result) => result.status === "rejected") || okWallets === 0) {
    throw new Error("Failed to load transactions on all chains");
  }
  return { transactions: sortTransactions(dedupeTransactions(transactions)), failures };
}

function filterTransactions(
  transactions: TransactionData[],
  opts: {
    chainId: number | "all";
    startTime?: number;
    endTime?: number;
    eventType?: EventTypeFilter;
  },
): TransactionData[] {
  return transactions.filter((tx) => {
    if (opts.chainId !== "all" && tx.chainId !== opts.chainId) return false;
    if (opts.eventType && !EVENT_TYPE_GROUPS[opts.eventType].has(tx.type)) return false;
    if (opts.startTime != null || opts.endTime != null) {
      const ts = tx.timestamp;
      if (ts == null || !Number.isFinite(ts)) return false;
      if (opts.startTime != null && ts < opts.startTime) return false;
      if (opts.endTime != null && ts > opts.endTime) return false;
    }
    return true;
  });
}

export default async (req: Request) => {
  try {
    const url = new URL(req.url);
    const accountParam = url.searchParams.get("account");
    const eventType = url.searchParams.get("eventType");
    const startTime = url.searchParams.get("startTime");
    const endTime = url.searchParams.get("endTime");

    if (!accountParam || !isAddress(accountParam)) {
      return jsonError("Account parameter is required", 400);
    }
    const account = accountParam as Address;

    const chainParsed = parseChainIdQueryParam(url.searchParams.get("chainId") ?? "all", { allowAll: true });
    if ("error" in chainParsed) {
      return jsonError(chainParsed.error, 400);
    }

    if (eventType && !isEventTypeFilter(eventType)) {
      return jsonError(`eventType must be one of: ${Object.keys(EVENT_TYPE_GROUPS).join(", ")}`, 400);
    }

    const startTimeNum = startTime ? Number.parseInt(startTime, 10) : undefined;
    const endTimeNum = endTime ? Number.parseInt(endTime, 10) : undefined;

    if (startTime && Number.isNaN(startTimeNum!)) {
      return jsonError("startTime must be a valid number", 400);
    }
    if (endTime && Number.isNaN(endTimeNum!)) {
      return jsonError("endTime must be a valid number", 400);
    }

    // The wallet set is a deterministic function of the account, so the cache key stays the account
    // — but freshness must be judged over the whole set, or a wallet that only trades through its
    // executor never invalidates its own cache.
    const identity = await resolvePortfolioIdentity(account);
    // `:v6` marks history that lists Uniswap V4 liquidity adds and removals. `:v5` marks history
    // read from a subgraph that no longer drops events on a colliding id. A blob written before it is
    // missing about a third of its multi-pool swaps, and freshness here is a timestamp comparison
    // over an append-only history: without the bump those blobs read as fresh and serve the short
    // view for a further TTL. `:v4` did the same for the untruncated market scan, `:v3` for the
    // widened CTF ownership, `:v2` for the executor-merged payload format.
    const cacheKey = `${account.toLowerCase()}:v6`;
    const cached = await readJsonBlob<TransactionsCachePayload>(PORTFOLIO_TRANSACTIONS_STORE, cacheKey);
    let lastActivityTs: number | undefined;
    try {
      lastActivityTs = await fetchLastActivityTimestampForWallets(identity.wallets);
    } catch (e) {
      console.warn("get-transactions: last activity lookup failed", e);
    }

    const activityTsForFreshness = lastActivityTs ?? cached?.lastActivityTs;
    // A payload written from a degraded pass still gets served — the alternative was the failure
    // mode this replaces, where one degraded wallet meant nothing was ever cached and every request
    // recomputed the whole history from scratch — but only for minutes, never for the full TTL.
    const ttlMs = cached?.partial ? PARTIAL_TTL_MS : TRANSACTIONS_TTL_MS;
    let transactions: TransactionData[];
    if (
      activityTsForFreshness !== undefined &&
      isActivityCacheFresh(cached, activityTsForFreshness, ttlMs) &&
      Array.isArray(cached.transactions)
    ) {
      transactions = cached.transactions;
    } else {
      const computed = await computeAllChainTransactions(identity);
      transactions = computed.transactions;
      // `identity.complete` because a degraded identity has no executor wallets left to fail: every
      // chain succeeds over the reduced set, `failures` is 0, and the executor-free payload would
      // otherwise be indistinguishable from a complete one.
      const partial = computed.failures > 0 || !identity.complete;
      if (lastActivityTs !== undefined) {
        await writeJsonBlob(PORTFOLIO_TRANSACTIONS_STORE, cacheKey, {
          cachedAt: Date.now(),
          lastActivityTs,
          transactions,
          ...(partial ? { partial: true } : {}),
        } satisfies TransactionsCachePayload);
      }
    }

    return jsonOk(
      filterTransactions(transactions, {
        chainId: chainParsed.chainId,
        startTime: startTimeNum,
        endTime: endTimeNum,
        eventType: eventType && isEventTypeFilter(eventType) ? eventType : undefined,
      }),
    );
  } catch (e) {
    console.log(e);
    return jsonError((e as Error)?.message || "Internal server error", 500);
  }
};
