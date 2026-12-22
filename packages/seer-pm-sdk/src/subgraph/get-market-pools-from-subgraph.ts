import type { Address } from "viem";
import { OrderDirection, Pool_OrderBy, getSdk as getSwaprSdk } from "../../generated/subgraph/swapr";
import { getSdk as getUniswapSdk } from "../../generated/subgraph/uniswap";
import { getSdk as getUniswapV4Sdk } from "../../generated/subgraph/uniswap-v4";
import type { Token0Token1 } from "../market-pools";
import { swaprGraphQLClient, uniswapGraphQLClient, uniswapV4GraphQLClient } from "./app-subgraph";
import { CHAIN_IDS } from "./subgraph-endpoints";

export type SubgraphPoolState = {
  token0: Address;
  token1: Address;
  liquidity: bigint;
  /** Null until the pool has its first swap indexed. */
  tick: number | null;
  /** Q64.96 square root of token1 per token0, when the subgraph has it */
  sqrtPrice: bigint | null;
};

/**
 * The Uniswap V4 pools of the given pairs on the chain's LimitOrderHook, which the order book opens
 * instead of V3 pools. The Seer V4 subgraph indexes only those pools. Empty where the chain has no
 * order book, and on a failed request, so the V3 pools still price the outcomes.
 */
export async function getV4PoolsStateFromSubgraph(
  pairs: Token0Token1[],
  chainId: number,
): Promise<SubgraphPoolState[]> {
  const client = uniswapV4GraphQLClient(chainId);
  if (!client || pairs.length === 0) {
    return [];
  }
  try {
    const { pools } = await getUniswapV4Sdk(client).GetV4PoolsByPairs({
      where: { or: pairs.map(({ token0, token1 }) => ({ token0, token1 })) },
    });
    return pools.map((pool) => ({
      token0: pool.token0.id.toLowerCase() as Address,
      token1: pool.token1.id.toLowerCase() as Address,
      liquidity: BigInt(pool.liquidity),
      tick: pool.tick === null || pool.tick === undefined ? null : Number(pool.tick),
      sqrtPrice: BigInt(pool.sqrtPrice),
    }));
  } catch (e) {
    console.error(e);
    return [];
  }
}

/**
 * Current state of every pool of the given pairs, V3 (or Swapr on Gnosis) and the LimitOrderHook's V4
 * pools alike, in one request per subgraph. One query per market rather than one per pair: a market
 * with dozens of outcomes would otherwise fan out as many requests and trip the gateway's rate limit.
 */
export async function getPoolsStateFromSubgraph(pairs: Token0Token1[], chainId: number): Promise<SubgraphPoolState[]> {
  if (pairs.length === 0) {
    return [];
  }
  const [v3Pools, v4Pools] = await Promise.all([
    getV3PoolsStateFromSubgraph(pairs, chainId),
    getV4PoolsStateFromSubgraph(pairs, chainId),
  ]);
  return [...v3Pools, ...v4Pools];
}

async function getV3PoolsStateFromSubgraph(pairs: Token0Token1[], chainId: number): Promise<SubgraphPoolState[]> {
  const subgraphClient =
    chainId === CHAIN_IDS.gnosis ? swaprGraphQLClient(chainId, "algebra") : uniswapGraphQLClient(chainId);
  if (!subgraphClient) {
    return [];
  }

  const graphQLSdk = chainId === CHAIN_IDS.gnosis ? getSwaprSdk(subgraphClient) : getUniswapSdk(subgraphClient);
  const { pools } = await graphQLSdk.GetPools({
    where: { or: pairs.map(({ token0, token1 }) => ({ token0, token1 })) },
    // biome-ignore lint/suspicious/noExplicitAny: generated enum cast
    orderBy: Pool_OrderBy.Liquidity as any,
    // biome-ignore lint/suspicious/noExplicitAny: generated enum cast
    orderDirection: OrderDirection.Desc as any,
    first: 1000,
  });

  return pools.map((pool) => ({
    token0: pool.token0.id.toLowerCase() as Address,
    token1: pool.token1.id.toLowerCase() as Address,
    liquidity: BigInt(pool.liquidity),
    tick: pool.tick === null || pool.tick === undefined ? null : Number(pool.tick),
    sqrtPrice: pool.sqrtPrice === null || pool.sqrtPrice === undefined ? null : BigInt(pool.sqrtPrice),
  }));
}
