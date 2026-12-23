import type { Market, PoolHourDatasSets, SupportedChain, Token0Token1 } from "@seer-pm/sdk";
import { getMarketPoolsPairs, getTokensPairKey } from "@seer-pm/sdk/market-pools";
import {
  type GetPoolHourDatasQuery,
  type GetSwapsQuery,
  OrderDirection,
  PoolHourData_OrderBy,
  Swap_OrderBy,
  GetPoolHourDatasDocument as SwaprGetPoolHourDatasDocument,
} from "@seer-pm/sdk/subgraph/swapr";
import {
  GetPoolHourDatasDocument as UniswapGetPoolHourDatasDocument,
  getSdk as getUniswapSdk,
} from "@seer-pm/sdk/subgraph/uniswap";
import { getSqrtRatioAtTick, tickToPrice } from "@seer-pm/sdk/tick-math";
import combineQuery from "graphql-combine-query";
import pLimit from "p-limit";
import { gnosis } from "viem/chains";
import { fetchPools, getOrderBookPoolFilter } from "./fetchPools.ts";
import {
  type DexSdk,
  getDexGraphQLClient,
  getDexSubgraphSdk,
  getUniswapV4SubgraphSdk,
  runGoldskyDexRequest,
} from "./goldskyClient.ts";

type PoolHourDatas = GetPoolHourDatasQuery["poolHourDatas"];

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

async function fetchBatch(poolsPairs: Token0Token1[], chainId: SupportedChain, startTime: number) {
  const graphQLClient = getDexGraphQLClient(chainId);

  const GetPoolHourDatasDocument =
    chainId === gnosis.id ? SwaprGetPoolHourDatasDocument : UniswapGetPoolHourDatasDocument;

  const { document, variables } = combineQuery("GetPoolHourDatas").addN(
    GetPoolHourDatasDocument,
    poolsPairs.map((poolPairs) => ({
      first: 1,
      orderBy: PoolHourData_OrderBy.PeriodStartUnix,
      orderDirection: OrderDirection.Desc,
      where: {
        and: [
          { or: [{ liquidity_not: "0" }, { pool_: { liquidity_not: "0" } }] },
          {
            pool_: poolPairs,
            periodStartUnix_lte: startTime,
            periodStartUnix_gte: startTime - 60 * 60 * 24 * 30,
          },
        ],
      },
    })),
  );

  const result = Object.values(
    await runGoldskyDexRequest(
      () => graphQLClient.request<Record<string, { periodStartUnix?: string }[]>>(document, variables),
      "GetPoolHourDatasBatch",
    ),
  );

  return result.map((x) => (x[0]?.periodStartUnix != null ? Number(x[0].periodStartUnix) : undefined));
}

async function getLastNotEmptyStartTime(poolsPairs: Token0Token1[], chainId: SupportedChain, startTime: number) {
  if (poolsPairs.length === 0) {
    return [];
  }

  const BATCH_SIZE = 20;
  const batches = chunkArray(poolsPairs, BATCH_SIZE);

  const results: (number | undefined)[] = [];

  for (const batch of batches) {
    const batchResult = await fetchBatch(batch, chainId, startTime);
    results.push(...batchResult);
  }

  return results;
}

/** The pools to read swaps from: by id, or by the fields of the pool. */
type SwapPoolFilter = { pool_in: string[] } | { pool_: Token0Token1 };

async function getSwaps(
  poolFilter: SwapPoolFilter,
  initialStartTime: number,
  graphQLSdk: DexSdk,
): Promise<GetSwapsQuery["swaps"]> {
  let total: GetSwapsQuery["swaps"] = [];
  const maxAttempts = 20;
  let attempt = 1;
  let startTime = initialStartTime;
  while (attempt < maxAttempts) {
    const dateOperator = attempt === 1 ? "timestamp_gte" : "timestamp_gt";
    const { swaps } = await graphQLSdk.GetSwaps({
      first: 1000,
      // biome-ignore lint/suspicious/noExplicitAny:
      orderBy: Swap_OrderBy.Timestamp as any,
      // biome-ignore lint/suspicious/noExplicitAny:
      orderDirection: OrderDirection.Asc as any,
      where: {
        ...poolFilter,
        [dateOperator]: startTime,
      },
    });
    total = total.concat(swaps);
    if (!swaps[swaps.length - 1]?.timestamp || Number(swaps[swaps.length - 1]?.timestamp) === startTime) {
      break;
    }
    if (swaps.length < 1000) {
      break;
    }
    startTime = Number(swaps[swaps.length - 1].timestamp);
    attempt++;
  }

  return total;
}

async function getPoolHourDatasByToken(
  poolPairs: Token0Token1,
  initialStartTime: number,
  graphQLSdk: DexSdk,
): Promise<PoolHourDatas> {
  let total: GetPoolHourDatasQuery["poolHourDatas"] = [];
  const maxAttempts = 20;
  let attempt = 1;
  let startTime = initialStartTime;
  while (attempt < maxAttempts) {
    const dateOperator = attempt === 1 ? "periodStartUnix_gte" : "periodStartUnix_gt";
    const { poolHourDatas } = await graphQLSdk.GetPoolHourDatas({
      first: 1000,
      // biome-ignore lint/suspicious/noExplicitAny:
      orderBy: PoolHourData_OrderBy.PeriodStartUnix as any,
      // biome-ignore lint/suspicious/noExplicitAny:
      orderDirection: OrderDirection.Asc as any,
      where: {
        and: [
          { or: [{ liquidity_not: "0" }, { pool_: { liquidity_not: "0" } }] },
          {
            pool_: poolPairs,
            [dateOperator]: startTime,
          },
        ],
      },
    });
    total = total.concat(poolHourDatas);
    if (poolHourDatas[poolHourDatas.length - 1]?.periodStartUnix === startTime) {
      break;
    }
    if (poolHourDatas.length < 1000) {
      break;
    }
    startTime = poolHourDatas[poolHourDatas.length - 1]?.periodStartUnix;
    attempt++;
  }

  return total;
}

async function getSwapsAsPoolHourDatas(
  poolFilter: SwapPoolFilter,
  initialStartTime: number,
  graphQLSdk: DexSdk,
): Promise<PoolHourDatas> {
  const swaps = await getSwaps(poolFilter, initialStartTime, graphQLSdk);
  return swaps.map((swap) => {
    const [token1Price, token0Price] = tickToPrice(Number(swap.tick));
    return {
      token0Price,
      token1Price,
      periodStartUnix: Number(swap.timestamp),
      sqrtPrice: getSqrtRatioAtTick(Number(swap.tick)).toString(),
      pool: swap.pool,
    };
  }) as PoolHourDatas;
}

/**
 * Hour candles and swaps of the pair, oldest first. A failure of either query is thrown: the caller
 * caches what it gets, so half a history would replace a complete chart.
 */
async function getPriceHistory(
  poolPairs: Token0Token1,
  swapPoolFilter: SwapPoolFilter,
  startTime: number,
  graphQLSdk: DexSdk,
): Promise<PoolHourDatas> {
  const [poolHourDatas, swaps] = await Promise.all([
    getPoolHourDatasByToken(poolPairs, startTime, graphQLSdk),
    getSwapsAsPoolHourDatas(swapPoolFilter, startTime, graphQLSdk),
  ]);

  return poolHourDatas.concat(swaps).sort((a, b) => a.periodStartUnix - b.periodStartUnix);
}

/**
 * Price history of the pair's V3 pools (Swapr on Gnosis).
 *
 * The swaps are asked for by pool id. These subgraphs index every pool of the DEX, and on mainnet a
 * swap query filtered by the pool's tokens runs into the gateway's timeout.
 */
async function getV3PriceHistory(
  poolPairs: Token0Token1,
  poolIds: string[],
  startTime: number,
  graphQLSdk: DexSdk,
): Promise<PoolHourDatas> {
  if (poolIds.length === 0) {
    return [];
  }
  return getPriceHistory(poolPairs, { pool_in: poolIds }, startTime, graphQLSdk);
}

/** Price history of the pair's order book V4 pool. */
async function getV4PriceHistory(
  poolPairs: Token0Token1,
  startTime: number,
  chainId: SupportedChain,
): Promise<PoolHourDatas> {
  const graphQLSdk = getUniswapV4SubgraphSdk(chainId);
  const poolFilter = getOrderBookPoolFilter(chainId);
  if (!graphQLSdk || !poolFilter) {
    return [];
  }
  // An hour is stamped with its start, so a pool opened in the market's first hour predates the market.
  const firstHour = Math.floor(startTime / 3600) * 3600;
  // The V4 document declares these two operations with the shape of the V3 ones.
  const v4Pools = { ...poolPairs, ...poolFilter };
  return getPriceHistory(v4Pools, { pool_: v4Pools }, firstHour, graphQLSdk as unknown as DexSdk);
}

/**
 * One price line for a pair with both V3 and V4 pools. The deepest pool prices it, as in the market's
 * odds, and the other one only covers the time before that pool existed: interleaving them would make
 * the line jump between two prices.
 */
export function mergePriceHistories(v3: PoolHourDatas, v4: PoolHourDatas): PoolHourDatas {
  const depth = (rows: PoolHourDatas) =>
    rows.reduce((max, { pool }) => (BigInt(pool.liquidity) > max ? BigInt(pool.liquidity) : max), 0n);
  const [main, other] = depth(v4) > depth(v3) ? [v4, v3] : [v3, v4];
  if (main.length === 0) {
    return other;
  }
  return [...other.filter((row) => row.periodStartUnix < main[0].periodStartUnix), ...main];
}

export async function getPoolHourDatas(
  poolsPairs: Token0Token1[],
  chainId: SupportedChain,
  startTime: number,
): Promise<PoolHourDatasSets> {
  if (poolsPairs.length === 0) {
    return [];
  }

  const graphQLSdk = getDexSubgraphSdk(chainId);
  const [lastNotEmptyStartTimes, v3Pools] = await Promise.all([
    getLastNotEmptyStartTime(poolsPairs, chainId, startTime),
    fetchPools(chainId, poolsPairs),
  ]);
  const v3PoolIds = new Map<string, string[]>();
  for (const { id, token0, token1 } of v3Pools) {
    const key = getTokensPairKey(token0.id, token1.id);
    v3PoolIds.set(key, [...(v3PoolIds.get(key) ?? []), id]);
  }

  const limit = pLimit(20);

  return await Promise.all(
    poolsPairs.map((poolPairs, index) =>
      limit(async () => {
        const start = lastNotEmptyStartTimes[index] ?? startTime;

        const [v3, v4] = await Promise.all([
          getV3PriceHistory(
            poolPairs,
            v3PoolIds.get(getTokensPairKey(poolPairs.token0, poolPairs.token1)) ?? [],
            start,
            graphQLSdk,
          ),
          getV4PriceHistory(poolPairs, startTime, chainId),
        ]);

        return mergePriceHistories(v3, v4);
      }),
    ),
  );
}

export async function getChartData(market: Market): Promise<PoolHourDatasSets> {
  const poolsPairs = getMarketPoolsPairs(market);

  try {
    const firstTimestamp = market.blockTimestamp || Math.floor(new Date("2024-01-01").getTime() / 1000);

    return await getPoolHourDatas(poolsPairs, market.chainId, firstTimestamp);
  } catch (e) {
    console.error("getChartData error", market.id, e);
    return [];
  }
}
