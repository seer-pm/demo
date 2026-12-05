import {
  type SwaprPosition,
  buildCollectSwaprFeesExecution,
  buildRemoveSwaprPositionExecution,
  getSwaprPoolParams,
  marketSupportsSwaprLiquidity,
  readSwaprPositions,
} from "@seer-pm/order-book/v4";
import { type Execution, type TxNotifierFn, swaprGraphQLClient } from "@seer-pm/sdk";
import { Deposit_OrderBy, getSdk as getSwaprSdk } from "@seer-pm/sdk/subgraph/swapr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Address } from "viem";
import { useConfig } from "wagmi";
import { sendExecutions } from "./sendExecutions";
import type { Market } from "./useMarketPools";

export const SWAPR_POSITIONS_QUERY_KEY = "useSwaprPositions";

export const FARMING_CENTER_DEPOSITS_QUERY_KEY = "useFarmingCenterDeposits";

/** A FarmingCenter deposit as the farming subgraph indexes it; it can lag the chain by a few blocks. */
export type FarmingCenterDeposit = { id: string; eternalFarming: string | null };

const DEPOSITS_PAGE_SIZE = 1000;

/** Every deposit `owner` has in the FarmingCenter for `pool`, read page by page from the farming subgraph. */
export function useFarmingCenterDeposits(chainId: number, pool: Address | undefined, owner: Address | undefined) {
  return useQuery<FarmingCenterDeposit[]>({
    queryKey: [FARMING_CENTER_DEPOSITS_QUERY_KEY, chainId, pool?.toLowerCase(), owner?.toLowerCase()],
    enabled: Boolean(pool && owner),
    queryFn: async () => {
      const client = swaprGraphQLClient(chainId, "algebrafarming");
      if (!client) {
        throw new Error("Subgraph not available");
      }
      const sdk = getSwaprSdk(client);
      const all: FarmingCenterDeposit[] = [];
      for (let skip = 0; ; skip += DEPOSITS_PAGE_SIZE) {
        const { deposits } = await sdk.GetDeposits({
          where: {
            pool: pool?.toLowerCase() as Address,
            owner: owner?.toLowerCase() as Address,
            onFarmingCenter: true,
          },
          orderBy: Deposit_OrderBy.Id,
          first: DEPOSITS_PAGE_SIZE,
          skip,
        });
        all.push(...deposits.map(({ id, eternalFarming }) => ({ id, eternalFarming: eternalFarming ?? null })));
        if (deposits.length < DEPOSITS_PAGE_SIZE) {
          return all;
        }
      }
    },
  });
}

/**
 * The account's Swapr positions in one outcome pool: the NFTs in its wallet, plus those of
 * `depositedTokenIds` (its FarmingCenter deposits, from the subgraph) the center still holds for it.
 */
export function useSwaprPositions(
  market: Market,
  account: Address | undefined,
  outcomeIndex: number,
  depositedTokenIds: bigint[],
) {
  const config = useConfig();

  return useQuery<SwaprPosition[]>({
    queryKey: [
      SWAPR_POSITIONS_QUERY_KEY,
      market.chainId,
      account?.toLowerCase(),
      market.id,
      outcomeIndex,
      depositedTokenIds.map(String),
    ],
    enabled: Boolean(account) && marketSupportsSwaprLiquidity(market),
    queryFn: () => {
      const { token0, token1 } = getSwaprPoolParams(market, outcomeIndex);
      return readSwaprPositions(config, {
        chainId: market.chainId,
        owner: account as Address,
        token0,
        token1,
        depositedTokenIds,
      });
    },
  });
}

/** The key the FarmingCenter takes to exit an eternal farm, as `exitFarming` expects it. */
export type EternalFarmingKey = {
  rewardToken: Address;
  bonusRewardToken: Address;
  pool: Address;
  startTime: bigint;
  endTime: bigint;
};

/**
 * The incentive keys of the given eternal farms, by farm id (the `eternalFarming` of a deposit). Read
 * by id rather than from the pool's incentive list, so a deposit can leave any farm it is in.
 */
export function useEternalFarmingKeys(chainId: number, farmIds: string[]) {
  return useQuery<Record<string, EternalFarmingKey>>({
    queryKey: ["useEternalFarmingKeys", chainId, farmIds],
    enabled: farmIds.length > 0,
    queryFn: async () => {
      const client = swaprGraphQLClient(chainId, "algebrafarming");
      if (!client) {
        throw new Error("Subgraph not available");
      }
      const { eternalFarmings } = await getSwaprSdk(client).GetEternalFarmings({
        where: { id_in: farmIds },
        first: farmIds.length,
      });
      return Object.fromEntries(
        eternalFarmings.map((farming) => [
          farming.id.toLowerCase(),
          {
            rewardToken: farming.rewardToken as Address,
            bonusRewardToken: farming.bonusRewardToken as Address,
            pool: farming.pool as Address,
            startTime: BigInt(farming.startTime),
            endTime: BigInt(farming.endTime),
          },
        ]),
      );
    },
  });
}

/** A call that has to run before the position can be touched, such as leaving the FarmingCenter. */
export type SwaprPositionPreStep = { execution: Execution; title: string };

type SwaprPositionActionParams = {
  chainId: number;
  token0: Address;
  token1: Address;
  position: SwaprPosition;
  sqrtPriceX96: bigint;
  recipient: Address;
  token0Decimals?: number;
  token1Decimals?: number;
  preSteps?: SwaprPositionPreStep[];
};

export type RemoveSwaprLiquidityParams = SwaprPositionActionParams & {
  /** Share of the position to remove, in basis points (10_000 = everything, burns the NFT). */
  percentageBps: number;
};

function useInvalidateSwaprPositionQueries() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      [
        SWAPR_POSITIONS_QUERY_KEY,
        FARMING_CENTER_DEPOSITS_QUERY_KEY,
        "usePoolsDeposits",
        "useMarketPools",
        "useSwaprPoolState",
        "useMarketHasLiquidity",
        "usePoolTokensBalances",
        "useTicksData",
        "useTokenBalance",
        "useTokenBalances",
      ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
    );
}

/**
 * Removes a share of a Swapr position, after any `preSteps` (a farmed position first leaves the
 * FarmingCenter). With EIP-7702 everything goes out as one batch; otherwise one transaction per step.
 * The positions are reread when it settles, failed or not: the sequential path can fail after some
 * steps landed, and the next attempt has to start from where the chain is, not repeat them.
 */
export function useRemoveSwaprLiquidity(txNotifier: TxNotifierFn, supports7702: boolean) {
  const config = useConfig();
  const invalidate = useInvalidateSwaprPositionQueries();

  return useMutation({
    mutationFn: async ({ preSteps = [], ...params }: RemoveSwaprLiquidityParams) => {
      const full = params.percentageBps === 10_000;
      const removeTitle = full ? "Removing liquidity..." : `Removing ${params.percentageBps / 100}% of the position...`;
      const steps = [...preSteps, { execution: buildRemoveSwaprPositionExecution(params), title: removeTitle }];
      return sendExecutions(
        config,
        steps.map((step) => step.execution),
        params.chainId,
        supports7702,
        txNotifier,
        {
          txSent: removeTitle,
          txSuccess: full ? "Liquidity removed." : "Liquidity partially removed.",
          stepTitles: steps.map((step) => step.title),
        },
      );
    },
    onSettled: invalidate,
  });
}

export function useCollectSwaprFees(txNotifier: TxNotifierFn, supports7702: boolean) {
  const config = useConfig();
  const invalidate = useInvalidateSwaprPositionQueries();

  return useMutation({
    mutationFn: async ({ chainId, position, recipient }: SwaprPositionActionParams) => {
      const execution = buildCollectSwaprFeesExecution({
        chainId,
        tokenId: position.tokenId,
        recipient,
        deposited: position.deposit !== null,
      });
      return sendExecutions(config, [execution], chainId, supports7702, txNotifier, {
        txSent: "Collecting fees...",
        txSuccess: "Fees collected.",
      });
    },
    onSettled: invalidate,
  });
}
