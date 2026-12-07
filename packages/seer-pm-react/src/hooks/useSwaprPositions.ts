import {
  type SwaprPosition,
  buildCollectSwaprFeesExecution,
  buildRemoveSwaprPositionExecution,
  getSwaprPoolParams,
  marketSupportsSwaprLiquidity,
  readSwaprPositions,
} from "@seer-pm/order-book/v4";
import { type Execution, type TxNotifierFn, swaprGraphQLClient } from "@seer-pm/sdk";
import { getSdk as getSwaprSdk } from "@seer-pm/sdk/subgraph/swapr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Address } from "viem";
import { useConfig } from "wagmi";
import { sendExecutions } from "./sendExecutions";
import type { Market } from "./useMarketPools";

export const SWAPR_POSITIONS_QUERY_KEY = "useSwaprPositions";

export const SWAPR_FARM_KEYS_QUERY_KEY = "useSwaprFarmKeys";

/**
 * Key shared by every Swapr position action. Pending actions are read from the mutation cache with it,
 * so the lock outlives the modal that started them.
 */
export const SWAPR_POSITION_ACTION_KEY = "swaprPositionAction";

/** The account's Swapr positions in one outcome pool, in its wallet or deposited in the FarmingCenter. */
export function useSwaprPositions(market: Market, account: Address | undefined, outcomeIndex: number) {
  const config = useConfig();

  return useQuery<SwaprPosition[]>({
    queryKey: [SWAPR_POSITIONS_QUERY_KEY, market.chainId, account?.toLowerCase(), market.id, outcomeIndex],
    enabled: Boolean(account) && marketSupportsSwaprLiquidity(market),
    queryFn: () => {
      const { token0, token1 } = getSwaprPoolParams(market, outcomeIndex);
      return readSwaprPositions(config, { chainId: market.chainId, owner: account as Address, token0, token1 });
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
 * The key of the eternal farm each of the given deposited positions is in, by position id, from the
 * farming subgraph (the chain has the farm count but not which farm). A position missing from the
 * result is one the subgraph has not indexed in a farm yet.
 */
export function useSwaprFarmKeys(chainId: number, tokenIds: bigint[]) {
  const ids = tokenIds.map(String);
  return useQuery<Record<string, EternalFarmingKey>>({
    queryKey: [SWAPR_FARM_KEYS_QUERY_KEY, chainId, ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const client = swaprGraphQLClient(chainId, "algebrafarming");
      if (!client) {
        throw new Error("Subgraph not available");
      }
      const sdk = getSwaprSdk(client);
      const { deposits } = await sdk.GetDeposits({ where: { id_in: ids }, first: ids.length });
      const farmIds = [
        ...new Set(deposits.flatMap((deposit) => (deposit.eternalFarming ? [deposit.eternalFarming] : []))),
      ];
      if (farmIds.length === 0) {
        return {};
      }
      const { eternalFarmings } = await sdk.GetEternalFarmings({ where: { id_in: farmIds }, first: farmIds.length });
      return Object.fromEntries(
        deposits.flatMap((deposit) => {
          const farming = eternalFarmings.find((f) => f.id.toLowerCase() === deposit.eternalFarming?.toLowerCase());
          return farming
            ? [
                [
                  deposit.id,
                  {
                    rewardToken: farming.rewardToken as Address,
                    bonusRewardToken: farming.bonusRewardToken as Address,
                    pool: farming.pool as Address,
                    startTime: BigInt(farming.startTime),
                    endTime: BigInt(farming.endTime),
                  },
                ],
              ]
            : [];
        }),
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
        SWAPR_FARM_KEYS_QUERY_KEY,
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
    mutationKey: [SWAPR_POSITION_ACTION_KEY, "remove"],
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
    mutationKey: [SWAPR_POSITION_ACTION_KEY, "collect"],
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
