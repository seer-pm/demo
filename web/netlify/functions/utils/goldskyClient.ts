import { gnosis } from "@/lib/chains";
import type { SupportedChain } from "@seer-pm/sdk";
import { swaprGraphQLClient, uniswapGraphQLClient, uniswapV4GraphQLClient } from "@seer-pm/sdk/subgraph";
import type { SdkFunctionWrapper } from "@seer-pm/sdk/subgraph/swapr";
import { getSdk as getSwaprSdk } from "@seer-pm/sdk/subgraph/swapr";
import { getSdk as getUniswapSdk } from "@seer-pm/sdk/subgraph/uniswap";
import { getSdk as getUniswapV4Sdk } from "@seer-pm/sdk/subgraph/uniswap-v4";
import type { GraphQLClient } from "graphql-request";

/** Goldsky public Algebra endpoint: 50 req / 10s — stay under with margin. */
const GOLDSKY_MAX_REQUESTS_PER_10S = 45;
const GOLDSKY_MIN_INTERVAL_MS = Math.ceil(10_000 / GOLDSKY_MAX_REQUESTS_PER_10S);
const GOLDSKY_MAX_ATTEMPTS = 5;
const GOLDSKY_RETRY_BASE_MS = 1_000;
const GOLDSKY_RETRY_MAX_MS = 15_000;

/** Cap on requests in flight at once, so pacing never turns into a burst against the subgraph. */
const GOLDSKY_MAX_IN_FLIGHT = 6;

let nextSlotMs = 0;
let inFlight = 0;
const waiters: (() => void)[] = [];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function releaseGoldskySlot(): void {
  // Hand the slot straight to the next waiter instead of decrementing, so the count can never
  // dip and let an extra caller in between the release and the waiter resuming.
  const next = waiters.shift();
  if (next) next();
  else inFlight--;
}

/**
 * Pace DEX subgraph HTTP calls under Goldsky's 50/10s budget without serializing them.
 *
 * Reserving the slot is a read-modify-write on `nextSlotMs`, which is atomic on a single-threaded
 * runtime — no promise chain needed. Chaining used to add each request's full latency on top of the
 * interval, so the caller's `Promise.all` fan-out ran strictly one at a time.
 */
async function acquireGoldskySlot(): Promise<void> {
  if (inFlight >= GOLDSKY_MAX_IN_FLIGHT) {
    await new Promise<void>((resolve) => waiters.push(resolve));
  } else {
    inFlight++;
  }
  const now = Date.now();
  const slot = Math.max(now, nextSlotMs);
  nextSlotMs = slot + GOLDSKY_MIN_INTERVAL_MS;
  if (slot > now) await sleep(slot - now);
}

function isGoldskyRetriableError(error: unknown): boolean {
  // biome-ignore lint/suspicious/noExplicitAny: graphql-request ClientError shape varies across bundles
  const err = error as any;
  const status = err?.response?.status ?? err?.status;
  if (status === 429 || (status >= 500 && status < 600)) return true;

  const message = err?.message ?? "";
  if (/missing in response|DEX subgraph/i.test(message)) return true;

  const body = err?.response?.body ?? err?.response?.error ?? message;
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return /"status"\s*:\s*429|rate.?limit|too many requests|502|503|504/i.test(text);
}

function retryDelayMs(attempt: number): number {
  const expo = Math.min(GOLDSKY_RETRY_MAX_MS, GOLDSKY_RETRY_BASE_MS * 2 ** (attempt - 1));
  return expo + Math.floor(Math.random() * 250);
}

const goldskySdkWrapper: SdkFunctionWrapper = async (action, operationName) => {
  let lastError: unknown;
  for (let attempt = 1; attempt <= GOLDSKY_MAX_ATTEMPTS; attempt++) {
    await acquireGoldskySlot();
    try {
      return await action();
    } catch (error) {
      lastError = error;
      if (!isGoldskyRetriableError(error) || attempt === GOLDSKY_MAX_ATTEMPTS) {
        throw error;
      }
      const delay = retryDelayMs(attempt);
      console.warn("goldsky: retriable DEX subgraph error", { operationName, attempt, delayMs: delay });
      await sleep(delay);
    } finally {
      releaseGoldskySlot();
    }
  }
  throw lastError;
};

/** Rate-limited wrapper for raw `GraphQLClient.request` calls (e.g. combine-query batches). */
export async function runGoldskyDexRequest<T>(action: () => Promise<T>, operationName = "manual"): Promise<T> {
  return goldskySdkWrapper(action, operationName);
}

export type DexSdk = ReturnType<typeof getSwaprSdk> | ReturnType<typeof getUniswapSdk>;

const dexSdkByChain = new Map<number, DexSdk>();

export function getDexGraphQLClient(chainId: SupportedChain): GraphQLClient {
  const client = chainId === gnosis.id ? swaprGraphQLClient(chainId, "algebra") : uniswapGraphQLClient(chainId);
  if (!client) {
    throw new Error(`Subgraph not available for chain ${chainId}`);
  }
  return client;
}

/** DEX subgraph SDK (Swapr on Gnosis, Uniswap elsewhere) with Goldsky rate limit + retry. */
export function getDexSubgraphSdk(chainId: SupportedChain): DexSdk {
  const cached = dexSdkByChain.get(chainId);
  if (cached) return cached;

  const client = getDexGraphQLClient(chainId);
  const sdk = chainId === gnosis.id ? getSwaprSdk(client, goldskySdkWrapper) : getUniswapSdk(client, goldskySdkWrapper);
  dexSdkByChain.set(chainId, sdk);
  return sdk;
}

/**
 * Swapr Algebra SDK (Gnosis), typed rather than as the per-chain union.
 *
 * `getDexSubgraphSdk` returns whichever SDK the chain uses, so operations that exist only on the
 * Algebra schema (the `Position` entity, for one) are not callable through it. Same instance, same
 * cache entry; the cast is sound because the chain id decides the branch inside.
 */
export function getSwaprAlgebraSdk(): ReturnType<typeof getSwaprSdk> {
  return getDexSubgraphSdk(gnosis.id) as ReturnType<typeof getSwaprSdk>;
}

/** Seer Uniswap V4 SDK with the same pacing. Undefined on a chain without V4 pools. */
export function getUniswapV4SubgraphSdk(chainId: SupportedChain): ReturnType<typeof getUniswapV4Sdk> | undefined {
  const client = uniswapV4GraphQLClient(chainId);
  return client && getUniswapV4Sdk(client, goldskySdkWrapper);
}

/** Swapr algebra-farming SDK (Gnosis incentives) — same Goldsky pacing. */
export function getSwaprAlgebraFarmingSdk(): ReturnType<typeof getSwaprSdk> {
  const key = -1;
  const cached = dexSdkByChain.get(key);
  if (cached) return cached as ReturnType<typeof getSwaprSdk>;

  const client = swaprGraphQLClient(gnosis.id, "algebrafarming");
  if (!client) {
    throw new Error("Swapr algebra-farming subgraph not available");
  }
  const sdk = getSwaprSdk(client, goldskySdkWrapper);
  dexSdkByChain.set(key, sdk);
  return sdk;
}
