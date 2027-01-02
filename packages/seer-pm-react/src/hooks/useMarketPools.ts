import {
  V4_POOL_FEE,
  V4_TICK_SPACING,
  buildOrderBookPoolKey,
  chainSupportsOrderBook,
  readV4PoolState,
} from "@seer-pm/order-book";
import { type Market as BaseMarket, getOutcomePoolPairs } from "@seer-pm/sdk";
import { tickSpacingForFeeTier } from "@seer-pm/sdk";
import { swaprGraphQLClient, uniswapGraphQLClient, uniswapV4GraphQLClient } from "@seer-pm/sdk";
import { POOL_FACTORY_ADDRESSES, computePoolAddress } from "@seer-pm/sdk";
import {
  EternalFarmingAbi,
  EternalFarmingCreatedEvent,
  EternalFarmingRewardsRatesChangedEvent,
} from "@seer-pm/sdk/abis/eternal-farming";
import { sqrtPriceX96ToPrice } from "@seer-pm/sdk/liquidity-utils";
import {
  GetDepositsQuery,
  GetEternalFarmingsQuery,
  GetPositionsQuery,
  OrderDirection,
  Pool_OrderBy as SwaprPool_OrderBy,
  getSdk as getSwaprSdk,
} from "@seer-pm/sdk/subgraph/swapr";
import { Pool_OrderBy as UniswapPool_OrderBy, getSdk as getUniswapSdk } from "@seer-pm/sdk/subgraph/uniswap";
import { getSdk as getUniswapV4Sdk } from "@seer-pm/sdk/subgraph/uniswap-v4";
import { useQuery } from "@tanstack/react-query";
import { type Config, getPublicClient, readContracts, waitForTransactionReceipt } from "@wagmi/core";
import * as batshit from "@yornaath/batshit";
import memoize from "micro-memoize";
import { Address, decodeEventLog, formatUnits } from "viem";
import { useConfig } from "wagmi";
import { gnosis } from "wagmi/chains";
import { AlgebraPoolAbi } from "../abi/AlgebraPoolAbi";
import { isUndefined } from "../utils";

export type Market = BaseMarket;

export interface PoolIncentive {
  reward: bigint;
  rewardRate: bigint;
  apr: number;
  rewardToken: Address;
  bonusRewardToken: Address;
  startTime: bigint;
  endTime: bigint;
  realEndTime: bigint;
}

export interface PoolInfo {
  id: Address;
  dex: string;
  version?: "v3" | "v4";
  fee: number;
  token0: Address;
  token1: Address;
  token0Price: number;
  token1Price: number;
  token0Symbol: string;
  token1Symbol: string;
  totalValueLockedToken0: number;
  totalValueLockedToken1: number;
  incentives: PoolIncentive[];
  liquidity: bigint;
  /** Known only for pools read on chain. `tick` rounds it down. */
  sqrtPriceX96?: bigint;
  tick: number;
  tickSpacing: number;
}

function getPoolApr(_seerRewardPerDay: number /*, stakedTvl: number*/): number {
  /*const seerUsdPrice = 2; // TODO: get SEER price
  const stakedTvl = 10000; // TODO: get pool TVL
  const usdCoinsPerYear = seerRewardPerDay * 365 * seerUsdPrice
  const yearlyAPR = usdCoinsPerYear / stakedTvl * 100;
  return yearlyAPR;*/
  return 0;
}

function mapEternalFarming(eternalFarming: GetEternalFarmingsQuery["eternalFarmings"][0]): PoolIncentive {
  const rewardSeconds =
    eternalFarming.rewardRate !== "0" ? BigInt(eternalFarming.reward) / BigInt(eternalFarming.rewardRate) : 0n;
  const endTime = BigInt(eternalFarming.startTime) + rewardSeconds;
  return {
    reward: BigInt(eternalFarming.reward),
    rewardRate: BigInt(eternalFarming.rewardRate),
    apr: getPoolApr(Number(formatUnits(BigInt(eternalFarming.reward), 18))),
    rewardToken: eternalFarming.rewardToken,
    bonusRewardToken: eternalFarming.bonusRewardToken,
    startTime: BigInt(eternalFarming.startTime),
    // endTime is the value we need to use when interacting with the farming smart contract
    endTime: BigInt(eternalFarming.endTime),
    // realEndTime represents the actual end date displayed in the UI, calculated as min(endTime, reward/rewardRate)
    realEndTime: BigInt(eternalFarming.endTime) > endTime ? endTime : BigInt(eternalFarming.endTime),
  };
}

const eternalFarming = memoize((chainId: number, wagmiConfig: Config) => {
  return batshit.create({
    name: "eternalFarmings",
    fetcher: async (ids: Address[]) => {
      const algebraFarmingClient = swaprGraphQLClient(chainId, "algebrafarming");

      if (!algebraFarmingClient) {
        throw new Error("Subgraph not available");
      }

      const { eternalFarmings } = await getSwaprSdk(algebraFarmingClient).GetEternalFarmings({
        where: { pool_in: ids },
      });
      try {
        const results = await readContracts(wagmiConfig, {
          allowFailure: true,
          contracts: eternalFarmings.map((farming) => {
            return {
              address: ETERNAL_FARMING_ADDRESS,
              abi: EternalFarmingAbi,
              functionName: "incentives",
              args: [farming.id],
              chainId,
            };
          }),
        });
        return eternalFarmings.map((farming, index) => {
          if (results[index].error) {
            return farming;
          }
          // biome-ignore lint/suspicious/noExplicitAny:
          const realReward = (results[index].result as any)[0];
          return {
            ...farming,
            reward: realReward.toString(),
          };
        });
      } catch {}

      return eternalFarmings;
    },
    scheduler: batshit.windowScheduler(10),
    resolver: (eternalFarmings, poolId) => eternalFarmings.filter((eternalFarming) => eternalFarming.pool === poolId),
  });
});

/**
 * Fetches a single Swapr (Algebra) pool on-chain
 */
async function getSwaprPoolOnChain(
  chainId: number,
  config: Config,
  pair: { token0: Address; token1: Address },
): Promise<PoolInfo[]> {
  const factoryAddress = POOL_FACTORY_ADDRESSES[chainId];
  if (!factoryAddress) {
    return [];
  }

  const poolAddress = computePoolAddress({
    factoryAddress,
    tokenA: pair.token0,
    tokenB: pair.token1,
  });

  const results = await readContracts(config, {
    allowFailure: true,
    contracts: [
      { address: poolAddress, abi: AlgebraPoolAbi, functionName: "liquidity", chainId },
      { address: poolAddress, abi: AlgebraPoolAbi, functionName: "token0", chainId },
      { address: poolAddress, abi: AlgebraPoolAbi, functionName: "token1", chainId },
      { address: poolAddress, abi: AlgebraPoolAbi, functionName: "globalState", chainId },
      { address: poolAddress, abi: AlgebraPoolAbi, functionName: "tickSpacing", chainId },
    ],
  });

  const [liquidityResult, token0Result, token1Result, globalStateResult, tickSpacingResult] = results;
  if (
    liquidityResult.status === "failure" ||
    token0Result.status === "failure" ||
    token1Result.status === "failure" ||
    globalStateResult.status === "failure" ||
    tickSpacingResult.status === "failure"
  ) {
    return [];
  }

  const liquidity = liquidityResult.result;
  const token0 = token0Result.result.toLowerCase() as Address;
  const token1 = token1Result.result.toLowerCase() as Address;
  const globalState = globalStateResult.result;
  const [sqrtPriceX96, tickNumber, feeNumber] = globalState;
  const tickSpacing = Number(tickSpacingResult.result);

  if (liquidity === 0n) {
    return [];
  }

  const [token0PriceStr, token1PriceStr] = sqrtPriceX96ToPrice(sqrtPriceX96);
  const token0Price = Number(token0PriceStr);
  const token1Price = Number(token1PriceStr);

  return [
    {
      id: poolAddress as Address,
      dex: "Swapr",
      fee: feeNumber,
      token0,
      token1,
      token0Price,
      token1Price,
      token0Symbol: "",
      token1Symbol: "",
      totalValueLockedToken0: 0,
      totalValueLockedToken1: 0,
      incentives: await getEternalFarmingsOnChain(chainId, config, poolAddress),
      liquidity,
      sqrtPriceX96,
      tick: tickNumber,
      tickSpacing,
    },
  ];
}
const ETERNAL_FARMING_ADDRESS = "0x607BbfD4CEbd869AaD04331F8a2AD0C3C396674b";

export async function getEternalFarmingsOnChain(chainId: number, config: Config, pool: Address) {
  if (chainId !== gnosis.id) return [];

  const publicClient = getPublicClient(config, { chainId });
  if (!publicClient) return [];
  try {
    const logs = await publicClient.getLogs({
      address: ETERNAL_FARMING_ADDRESS,
      event: EternalFarmingCreatedEvent,
      fromBlock: 36404701n,
      toBlock: "latest",
      args: {
        pool,
      },
    });
    const receipt = await waitForTransactionReceipt(config, {
      hash: logs[0].transactionHash,
    });

    const rewardEvents = receipt.logs
      .map((log) => {
        try {
          return decodeEventLog({
            abi: [EternalFarmingRewardsRatesChangedEvent],
            data: log.data,
            topics: log.topics,
          });
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    const eventData = {
      ...logs[0].args,
      rewardRate: (rewardEvents[0]?.args as { rewardRate: bigint })?.rewardRate?.toString() ?? "0",
    } as GetEternalFarmingsQuery["eternalFarmings"][0];
    const eternalFarming = mapEternalFarming(eventData);
    return [eternalFarming];
  } catch {
    return [];
  }
}

async function getEternalFarmingsWithFallback(chainId: number, config: Config, pool: Address) {
  try {
    return (await eternalFarming(chainId, config).fetch(pool as Address)).map((eternalFarming) =>
      mapEternalFarming(eternalFarming),
    );
  } catch {
    return getEternalFarmingsOnChain(chainId, config, pool);
  }
}

async function getSwaprPools(
  chainId: number,
  config: Config,
  tokens: { token0: Address; token1: Address }[],
): Promise<PoolInfo[]> {
  const algebraClient = swaprGraphQLClient(chainId, "algebra");

  if (!algebraClient) {
    throw new Error("Subgraph not available");
  }

  try {
    const { pools } = await getSwaprSdk(algebraClient).GetPools({
      where: {
        or: tokens.map((t) => ({
          token0: t.token0.toLocaleLowerCase(),
          token1: t.token1.toLocaleLowerCase(),
        })),
      },
      orderBy: SwaprPool_OrderBy.TotalValueLockedUsd,
      orderDirection: OrderDirection.Desc,
      first: 1000,
    });

    return await Promise.all(
      pools.map(async (pool) => ({
        id: pool.id as Address,
        dex: "Swapr",
        fee: Number(pool.fee),
        token0: pool.token0.id.toLowerCase() as Address,
        token1: pool.token1.id.toLowerCase() as Address,
        token0Price: Number(pool.token0Price),
        token1Price: Number(pool.token1Price),
        liquidity: BigInt(pool.liquidity),
        tick: Number(pool.tick),
        tickSpacing: Number(pool.tickSpacing),
        token0Symbol: pool.token0.symbol,
        token1Symbol: pool.token1.symbol,
        totalValueLockedToken0: Number(pool.totalValueLockedToken0),
        totalValueLockedToken1: Number(pool.totalValueLockedToken1),
        incentives: await getEternalFarmingsWithFallback(chainId, config, pool.id as Address),
      })),
    );
  } catch {
    // Fallback: fetch pools on-chain when subgraph request fails
    const results = await Promise.all(tokens.map((pair) => getSwaprPoolOnChain(chainId, config, pair)));
    return results.flat();
  }
}

async function getUniswapV3Pools(chainId: number, tokens: { token0: Address; token1: Address }[]): Promise<PoolInfo[]> {
  const uniswapClient = uniswapGraphQLClient(chainId);

  if (!uniswapClient) {
    throw new Error("Subgraph not available");
  }

  const { pools } = await getUniswapSdk(uniswapClient).GetPools({
    where: {
      or: tokens.map((t) => ({
        token0: t.token0.toLocaleLowerCase(),
        token1: t.token1.toLocaleLowerCase(),
      })),
    },
    orderBy: UniswapPool_OrderBy.Liquidity,
    orderDirection: OrderDirection.Desc,
    first: 1000,
  });

  return await Promise.all(
    pools.map(async (pool) => ({
      id: pool.id as Address,
      dex: "UniV3",
      version: "v3" as const,
      fee: Number(pool.feeTier),
      token0: pool.token0.id as Address,
      token1: pool.token1.id as Address,
      token0Price: Number(pool.token0Price),
      token1Price: Number(pool.token1Price),
      liquidity: BigInt(pool.liquidity),
      tick: Number(pool.tick),
      tickSpacing: tickSpacingForFeeTier(Number(pool.feeTier)),
      token0Symbol: pool.token0.symbol,
      token1Symbol: pool.token1.symbol,
      totalValueLockedToken0: Number(pool.totalValueLockedToken0),
      totalValueLockedToken1: Number(pool.totalValueLockedToken1),
      incentives: [], // TODO
    })),
  );
}

type V4PoolMeta = {
  token0Symbol: string;
  token1Symbol: string;
  totalValueLockedToken0: number;
  totalValueLockedToken1: number;
};

/** Symbols and TVL for V4 pools from the Seer V4 subgraph; empty on failure (on-chain state still wins). */
async function getV4PoolsMeta(chainId: number, poolIds: string[]): Promise<Map<string, V4PoolMeta>> {
  const meta = new Map<string, V4PoolMeta>();
  const client = uniswapV4GraphQLClient(chainId);
  if (!client || poolIds.length === 0) {
    return meta;
  }
  try {
    const { pools } = await getUniswapV4Sdk(client).GetV4Pools({ ids: poolIds });
    for (const pool of pools) {
      meta.set(pool.id.toLowerCase(), {
        token0Symbol: pool.token0.symbol,
        token1Symbol: pool.token1.symbol,
        totalValueLockedToken0: Number(pool.totalValueLockedToken0),
        totalValueLockedToken1: Number(pool.totalValueLockedToken1),
      });
    }
  } catch (e) {
    console.error("getV4PoolsMeta", e);
  }
  return meta;
}

async function getUniswapV4Pools(
  chainId: number,
  config: Config,
  tokens: { token0: Address; token1: Address }[],
): Promise<PoolInfo[]> {
  if (!chainSupportsOrderBook(chainId)) {
    return [];
  }

  // Pool existence, price and liquidity are read on-chain (source of truth).
  const states = await Promise.all(
    tokens.map(async (pair) => {
      const poolKey = buildOrderBookPoolKey(pair.token0, pair.token1, chainId);
      if (!poolKey) {
        return null;
      }
      const state = await readV4PoolState(config, chainId, poolKey);
      if (!state || state.liquidity === 0n) {
        return null;
      }
      return { poolKey, state };
    }),
  );

  const livePools = states.filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  const meta = await getV4PoolsMeta(
    chainId,
    livePools.map(({ state }) => state.poolId.toLowerCase()),
  );

  return livePools.map(({ poolKey, state }) => {
    const [token0PriceStr, token1PriceStr] = sqrtPriceX96ToPrice(state.sqrtPriceX96);
    const poolMeta = meta.get(state.poolId.toLowerCase());

    return {
      id: state.poolId as Address,
      dex: "UniV4",
      version: "v4" as const,
      fee: V4_POOL_FEE,
      token0: poolKey.currency0,
      token1: poolKey.currency1,
      token0Price: Number(token0PriceStr),
      token1Price: Number(token1PriceStr),
      liquidity: state.liquidity,
      sqrtPriceX96: state.sqrtPriceX96,
      tick: state.tick,
      tickSpacing: V4_TICK_SPACING,
      token0Symbol: poolMeta?.token0Symbol ?? "",
      token1Symbol: poolMeta?.token1Symbol ?? "",
      totalValueLockedToken0: poolMeta?.totalValueLockedToken0 ?? 0,
      totalValueLockedToken1: poolMeta?.totalValueLockedToken1 ?? 0,
      incentives: [],
    };
  });
}

function dedupeTokenPairs(tokens: { token0: Address; token1: Address }[]) {
  const seen = new Set<string>();
  return tokens.filter((pair) => {
    const key = `${pair.token0.toLocaleLowerCase()}-${pair.token1.toLocaleLowerCase()}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

export const getPools = memoize((chainId: number, config: Config) => {
  return batshit.create({
    name: "getPools",
    fetcher: async (tokens: { token0: Address; token1: Address }[]) => {
      const uniqueTokens = dedupeTokenPairs(tokens);

      if (chainId === gnosis.id) {
        return getSwaprPools(chainId, config, uniqueTokens);
      }

      const [v3Pools, v4Pools] = await Promise.all([
        getUniswapV3Pools(chainId, uniqueTokens),
        getUniswapV4Pools(chainId, config, uniqueTokens),
      ]);

      return [...v3Pools, ...v4Pools];
    },
    scheduler: batshit.windowScheduler(10),
    resolver: (pools, tokens) =>
      pools.filter(
        (p) => p.token0 === tokens.token0.toLocaleLowerCase() && p.token1 === tokens.token1.toLocaleLowerCase(),
      ),
  });
});

export const useMarketPools = (market: Market) => {
  const config = useConfig();
  return useQuery<Array<PoolInfo[]> | undefined, Error>({
    queryKey: ["useMarketPools", market.id],
    retry: false,
    queryFn: async () => {
      // One list per outcome, holding every pool the outcome trades in (see `getOutcomePoolPairs`).
      const tokens = market.type === "Generic" ? market.wrappedTokens : market.wrappedTokens.slice(0, 2);
      return await Promise.all(
        tokens.map(async (_, outcomeIndex) => {
          const pools = await Promise.all(
            getOutcomePoolPairs(market, outcomeIndex).map((poolPair) =>
              getPools(market.chainId, config).fetch(poolPair),
            ),
          );
          return pools.flat();
        }),
      );
    },
  });
};

export type PoolDeposit = GetDepositsQuery["deposits"][0];
type PoolsDeposits = Record<Address, PoolDeposit[]>;

export const usePoolsDeposits = (chainId: number, pools: Address[], owner?: Address) => {
  return useQuery<PoolsDeposits | undefined, Error>({
    queryKey: ["usePoolsDeposits", chainId, pools, owner],
    enabled: !!owner,
    refetchOnWindowFocus: "always",
    queryFn: async () => {
      const algebraFarmingClient = swaprGraphQLClient(chainId, "algebrafarming");

      if (!algebraFarmingClient || pools.length === 0) {
        return {};
      }

      const { deposits } = await getSwaprSdk(algebraFarmingClient).GetDeposits({
        where: { pool_in: pools, owner, liquidity_not: "0" },
      });

      return deposits.reduce((acum, curr) => {
        if (isUndefined(acum[curr.pool])) {
          acum[curr.pool] = [];
        }

        acum[curr.pool].push(curr);

        return acum;
      }, {} as PoolsDeposits);
    },
  });
};

export type NftPosition = GetPositionsQuery["positions"][0];

export const useNftPositions = (chainId: number, ids: string[]) => {
  return useQuery<Record<string, NftPosition> | undefined, Error>({
    queryKey: ["useNftPositions", chainId, ids],
    enabled: ids.length > 0,
    refetchOnWindowFocus: "always",
    queryFn: async () => {
      const algebraClient = swaprGraphQLClient(chainId, "algebra");

      if (!algebraClient) {
        throw new Error("Subgraph not available");
      }

      const { positions } = await getSwaprSdk(algebraClient).GetPositions({
        where: { id_in: ids },
      });

      return positions.reduce(
        (acc, curr) => {
          acc[curr.id] = curr;
          return acc;
        },
        {} as Record<string, NftPosition>,
      );
    },
  });
};
