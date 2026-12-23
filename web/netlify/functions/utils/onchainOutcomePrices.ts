import { POOL_FACTORY_ADDRESSES, type SupportedChain, computePoolAddress } from "@seer-pm/sdk";
import { type Token0Token1, getTokensPairKey } from "@seer-pm/sdk/market-pools";
import type { Address, Hex } from "viem";
import { multicall } from "viem/actions";
import { base, mainnet, optimism } from "viem/chains";
import { getPublicClientByChainId, gnosis } from "./config";
import { fetchPools, fetchV4Pools, priceToTokenPricesNumber } from "./fetchPools";
import { type OutcomePriceToken, type PairMids, mapOutcomePrices, outcomePairs, setPairMid } from "./outcomePrices";
import { getTokenDecimals } from "./tokenDecimals";

/** Algebra keeps the spot price in `globalState`; Uniswap V3 in `slot0`. Only the first field is read. */
const ALGEBRA_POOL_ABI = [
  {
    inputs: [],
    name: "globalState",
    outputs: [
      { name: "price", type: "uint160" },
      { name: "tick", type: "int24" },
      { name: "fee", type: "uint16" },
      { name: "timepointIndex", type: "uint16" },
      { name: "communityFeeToken0", type: "uint8" },
      { name: "communityFeeToken1", type: "uint8" },
      { name: "unlocked", type: "bool" },
    ],
    stateMutability: "view",
    type: "function",
  },
] as const;

const UNISWAP_V3_POOL_ABI = [
  {
    inputs: [],
    name: "slot0",
    outputs: [
      { name: "sqrtPriceX96", type: "uint160" },
      { name: "tick", type: "int24" },
      { name: "observationIndex", type: "uint16" },
      { name: "observationCardinality", type: "uint16" },
      { name: "observationCardinalityNext", type: "uint16" },
      { name: "feeProtocol", type: "uint8" },
      { name: "unlocked", type: "bool" },
    ],
    stateMutability: "view",
    type: "function",
  },
] as const;

/** `V4_STATE_VIEW_ADDRESS` in `@seer-pm/order-book`, which the functions don't bundle. */
const V4_STATE_VIEW_ADDRESS: Partial<Record<number, Address>> = {
  [mainnet.id]: "0x7ffe42c4a5deea5b0fec41c94c136cf115597227",
  [optimism.id]: "0xc18a3169788f4f75a170290584eca6395c75ecdb",
  [base.id]: "0xa3c0c9b65bad0b08107aa264b0f3db444b867a71",
};

const V4_STATE_VIEW_ABI = [
  {
    inputs: [{ name: "poolId", type: "bytes32" }],
    name: "getSlot0",
    outputs: [
      { name: "sqrtPriceX96", type: "uint160" },
      { name: "tick", type: "int24" },
      { name: "protocolFee", type: "uint24" },
      { name: "lpFee", type: "uint24" },
    ],
    stateMutability: "view",
    type: "function",
  },
] as const;

/** `poolId` is the pool's address on Algebra and V3, and its bytes32 id on V4. */
type PairPool = { pair: Token0Token1; poolId: Hex; isV4: boolean };

/** Algebra pools are CREATE2 from the token pair alone, so the address needs no lookup. */
function algebraPairPools(chainId: SupportedChain, pairs: Token0Token1[]): PairPool[] {
  const factoryAddress = POOL_FACTORY_ADDRESSES[chainId];
  if (!factoryAddress) {
    return [];
  }
  return pairs.map((pair) => ({
    pair,
    poolId: computePoolAddress({ factoryAddress, tokenA: pair.token0, tokenB: pair.token1 }),
    isV4: false,
  }));
}

/**
 * The deepest pool indexed for each pair, over the V3 fee tiers and the order book's V4 pool. V3 wins a
 * tie, the rule the stored hour candles follow, so past and current prices come from the same pool.
 */
async function uniswapPairPools(chainId: SupportedChain, pairs: Token0Token1[]): Promise<PairPool[]> {
  const [v3Pools, v4Pools] = await Promise.all([fetchPools(chainId, pairs), fetchV4Pools(chainId, pairs)]);
  const pools = [
    ...v3Pools.map((pool) => ({ ...pool, isV4: false })),
    // A V4 pool with no liquidity and no trades sits at the price it was initialized at, which is not a
    // market price.
    ...v4Pools
      .filter((pool) => BigInt(pool.liquidity) > 0n || Number(pool.volumeToken0) > 0)
      .map((pool) => ({ ...pool, isV4: true })),
  ];
  const deepestByPair = new Map<string, { poolId: Hex; isV4: boolean; liquidity: bigint }>();

  for (const pool of pools) {
    const key = getTokensPairKey(pool.token0.id, pool.token1.id);
    const liquidity = BigInt(pool.liquidity ?? 0);
    const current = deepestByPair.get(key);
    if (!current || liquidity > current.liquidity) {
      deepestByPair.set(key, { poolId: pool.id as Hex, isV4: pool.isV4, liquidity });
    }
  }

  return pairs.reduce((acc, pair) => {
    const deepest = deepestByPair.get(getTokensPairKey(pair.token0, pair.token1));
    if (deepest) {
      acc.push({ pair, poolId: deepest.poolId, isV4: deepest.isV4 });
    }
    return acc;
  }, [] as PairPool[]);
}

async function fetchPairMidsOnChain(chainId: SupportedChain, pairs: Token0Token1[]): Promise<PairMids> {
  const mids: PairMids = new Map();
  const isAlgebra = chainId === gnosis.id;

  const pairPools = isAlgebra ? algebraPairPools(chainId, pairs) : await uniswapPairPools(chainId, pairs);
  if (pairPools.length === 0) {
    return mids;
  }

  const stateView = V4_STATE_VIEW_ADDRESS[chainId];
  const results = await multicall(getPublicClientByChainId(chainId), {
    allowFailure: true,
    contracts: pairPools.map(({ poolId, isV4 }) => {
      if (isV4) {
        if (!stateView) throw new Error(`No V4 StateView address for chain ${chainId}`);
        return { address: stateView, abi: V4_STATE_VIEW_ABI, functionName: "getSlot0", args: [poolId] } as const;
      }
      return isAlgebra
        ? ({ address: poolId, abi: ALGEBRA_POOL_ABI, functionName: "globalState" } as const)
        : ({ address: poolId, abi: UNISWAP_V3_POOL_ABI, functionName: "slot0" } as const);
    }),
  });

  const decimals = getTokenDecimals(
    chainId,
    pairs.flatMap((pair) => [pair.token0, pair.token1]),
  );

  // Per-call `failure` (allowFailure: true) is "no contract / revert" — Algebra CREATE2 addresses
  // are computed without checking deployment, so every pool can fail when none exist. Price 0.
  // A dead RPC throws from `multicall` itself; that still fail-closes the caller.
  const unreadable = results.filter((result) => result.status === "failure").length;
  if (unreadable > 0) {
    console.warn(`getCurrentOutcomePrices chain=${chainId} unreadable pools ${unreadable}/${pairPools.length}`);
  }

  results.forEach((result, index) => {
    if (result.status === "failure") {
      // StateView answers zeros for an unknown pool instead of reverting, so this is a failed RPC read.
      if (pairPools[index].isV4) throw result.error;
      return;
    }
    const sqrtPriceX96 = result.result[0];
    if (!sqrtPriceX96) {
      return;
    }
    const { token0, token1 } = pairPools[index].pair;
    const [token0PerToken1, token1PerToken0] = priceToTokenPricesNumber(
      sqrtPriceX96,
      decimals[token0.toLowerCase()] ?? 18,
      decimals[token1.toLowerCase()] ?? 18,
    );
    setPairMid(mids, token0, token1, { token0PerToken1, token1PerToken0 });
  });

  return mids;
}

/**
 * Current price of each outcome token, read from the pool at request time.
 *
 * Indexed hour candles are only written when a pool trades, so a quiet pool can be months behind
 * the market — fine for history, wrong for "now". Pools that cannot be read (never deployed, revert)
 * leave that outcome at 0 rather than falling back to a stale candle. A dead RPC still throws
 * because `multicall` itself fails.
 *
 * `settledRatioByToken` (optional) supplies payout ratios for markets that have already resolved
 * and takes precedence over the pool — see `mapOutcomePrices`.
 */
export async function getCurrentOutcomePrices(
  tokens: OutcomePriceToken[],
  chainId: SupportedChain,
  settledRatioByToken?: Record<string, number>,
): Promise<Record<string, number>> {
  const pairs = outcomePairs(tokens);
  if (pairs.length === 0) {
    return {};
  }

  const mids = await fetchPairMidsOnChain(chainId, pairs);
  return mapOutcomePrices(tokens, mids, settledRatioByToken);
}
