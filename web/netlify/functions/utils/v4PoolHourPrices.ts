import type { SupportedChain } from "@seer-pm/sdk";
import { getTokensPairKey } from "@seer-pm/sdk/market-pools";
import type { Address } from "viem";
import { getBlock } from "viem/actions";
import { getPublicClientByChainId } from "./config.ts";
import { paginateById } from "./dexLiquidityPositions.ts";
import type { DexPoolHourRow } from "./fetchDexPoolHourDatas.ts";
import { fetchPools, getOrderBookPoolFilter } from "./fetchPools.ts";
import { getUniswapV4SubgraphSdk } from "./goldskyClient.ts";

type V4HourRow = DexPoolHourRow & { liquidity: bigint };
type V3Pool = { token0: { id: string }; token1: { id: string }; liquidity: string };

/**
 * Drops the candles of V4 pools that a V3 pool of the same pair matches or beats in liquidity.
 *
 * `dex_pool_hour_prices` stores no liquidity and its readers take a pair's most recent candle, so a
 * trade in a shallow V4 pool would replace the price of the deep pool the market's odds follow.
 */
export function withoutShallowerV4Rows(rows: V4HourRow[], v3Pools: V3Pool[]): DexPoolHourRow[] {
  const v3Depth = new Map<string, bigint>();
  for (const pool of v3Pools) {
    const key = getTokensPairKey(pool.token0.id as Address, pool.token1.id as Address);
    const liquidity = BigInt(pool.liquidity);
    const depth = v3Depth.get(key);
    if (depth === undefined || liquidity > depth) v3Depth.set(key, liquidity);
  }
  return rows.flatMap(({ liquidity, ...row }) => {
    const depth = v3Depth.get(getTokensPairKey(row.token0Id as Address, row.token1Id as Address));
    return depth !== undefined && depth >= liquidity ? [] : [row];
  });
}

/**
 * Hour candles of the order book's V4 pools in `(periodGt, periodLte]`. Undefined on a chain without them,
 * which has no indexed hour to report: a watermark there would skip the history of a V4 added later.
 *
 * `completedThrough` is the last hour the subgraph has indexed in full, up to `periodLte`. A subgraph that
 * lags answers without an error, so taking `periodLte` as done would skip the hours it has yet to index.
 *
 * Not filtered by market, unlike the V3 fetch: the V4 subgraph only indexes pools of Seer tokens.
 */
export async function fetchV4PoolHourRows(
  chainId: SupportedChain,
  periodGt: number,
  periodLte: number,
): Promise<{ rows: DexPoolHourRow[]; completedThrough: number } | undefined> {
  const sdk = getUniswapV4SubgraphSdk(chainId);
  const poolFilter = getOrderBookPoolFilter(chainId);
  if (!sdk || !poolFilter) return undefined;

  const indexedBlock = (await sdk.GetV4IndexedBlock())._meta?.block.number;
  if (!indexedBlock) throw new Error(`V4 subgraph of chain ${chainId} reports no indexed block`);
  const { timestamp } = await getBlock(getPublicClientByChainId(chainId), { blockNumber: BigInt(indexedBlock) });
  const completedThrough = Math.min(periodLte, (Math.floor(Number(timestamp) / 3600) - 1) * 3600);

  const rows: V4HourRow[] = [];
  await paginateById(
    async (idGt) => {
      const { poolHourDatas } = await sdk.GetV4PoolHourCandles({
        where: {
          and: [
            // A pool nobody funded sits at the price it was initialized at, which is not a market price. A
            // candle with trades is one, even if the pool was left without liquidity within the hour.
            { or: [{ liquidity_not: "0" }, { pool_: { liquidity_not: "0" } }, { volumeToken0_gt: "0" }] },
            { pool_: poolFilter, periodStartUnix_gt: periodGt, periodStartUnix_lte: completedThrough, id_gt: idGt },
          ],
        },
      });
      return poolHourDatas;
    },
    (page) => {
      for (const { id, pool, periodStartUnix, token0Price, token1Price } of page) {
        rows.push({
          id,
          poolId: pool.id.toLowerCase(),
          token0Id: pool.token0.id.toLowerCase(),
          token1Id: pool.token1.id.toLowerCase(),
          token0Price,
          token1Price,
          periodStartUnix: Number(periodStartUnix),
          liquidity: BigInt(pool.liquidity),
        });
      }
    },
  );
  if (rows.length === 0) return { rows: [], completedThrough };

  const pairs = new Map(
    rows.map((row) => [
      `${row.token0Id}-${row.token1Id}`,
      { token0: row.token0Id as Address, token1: row.token1Id as Address },
    ]),
  );
  return { rows: withoutShallowerV4Rows(rows, await fetchPools(chainId, [...pairs.values()])), completedThrough };
}
