import {
  SWAPR_POSITION_MANAGER_ADDRESS,
  SWAPR_TICK_SPACING,
  buildAddSwaprLiquiditySteps,
  getStartingPoolState,
  getSwaprMintAmounts,
  getSwaprPoolParams,
  marketSupportsSwaprLiquidity,
  probabilityRangeToTicks,
  readSwaprPoolState,
} from "@seer-pm/order-book/v4";
import type { TxNotifierFn } from "@seer-pm/sdk";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { readContract } from "@wagmi/core";
import type { Address } from "viem";
import { erc20Abi } from "viem";
import { useConfig } from "wagmi";
import { sendExecutions } from "./sendExecutions";
import type { Market } from "./useMarketPools";

export function useSwaprPoolState(market: Market, outcomeIndex: number) {
  const config = useConfig();

  return useQuery({
    queryKey: ["useSwaprPoolState", market.id, outcomeIndex],
    enabled: marketSupportsSwaprLiquidity(market),
    queryFn: async () => {
      const { token0, token1 } = getSwaprPoolParams(market, outcomeIndex);
      return readSwaprPoolState(config, market.chainId, token0, token1);
    },
  });
}

export interface AddSwaprLiquidityParams {
  market: Market;
  outcomeIndex: number;
  account: Address;
  minPrice: number;
  maxPrice: number;
  amount0: bigint;
  amount1: bigint;
  initialPrice?: number;
  token0Decimals: number;
  token1Decimals: number;
}

/**
 * Mints a Swapr (Algebra) position for an outcome, creating its pool first when it does not exist.
 * With EIP-7702 the approvals and the mint go out as one batch; otherwise they are sent one by one.
 */
export function useAddSwaprLiquidity(txNotifier: TxNotifierFn, supports7702 = false) {
  const config = useConfig();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: AddSwaprLiquidityParams) => {
      const { market, outcomeIndex, account, minPrice, maxPrice, amount0, amount1, initialPrice } = params;
      const chainId = market.chainId;
      const { token0, token1, outcomeIsToken0 } = getSwaprPoolParams(market, outcomeIndex);
      const { tickLower, tickUpper } = probabilityRangeToTicks(minPrice, maxPrice, outcomeIsToken0, SWAPR_TICK_SPACING);

      const poolState = await readSwaprPoolState(config, chainId, token0, token1);
      let sqrtPriceX96: bigint;
      if (poolState) {
        sqrtPriceX96 = poolState.sqrtPriceX96;
      } else {
        if (initialPrice === undefined) {
          throw new Error("initialPrice is required when creating a new pool");
        }
        sqrtPriceX96 = getStartingPoolState(initialPrice, outcomeIsToken0, SWAPR_TICK_SPACING).sqrtPriceX96;
      }

      const mint = {
        chainId,
        token0,
        token1,
        sqrtPriceX96,
        tickLower,
        tickUpper,
        amount0,
        amount1,
        recipient: account,
        token0Decimals: params.token0Decimals,
        token1Decimals: params.token1Decimals,
      };
      const { amount0Desired, amount1Desired } = getSwaprMintAmounts(mint);

      const approvals = await Promise.all(
        (
          [
            [token0, amount0Desired],
            [token1, amount1Desired],
          ] as const
        ).map(async ([token, amount]) => {
          if (amount === 0n) {
            return { token, amount, needsApproval: false };
          }
          const allowance = await readContract(config, {
            address: token,
            abi: erc20Abi,
            functionName: "allowance",
            args: [account, SWAPR_POSITION_MANAGER_ADDRESS],
            chainId,
          });
          return { token, amount, needsApproval: allowance < amount };
        }),
      );

      const steps = buildAddSwaprLiquiditySteps({ approvals, initializePool: !poolState, mint });

      return sendExecutions(
        config,
        steps.map((step) => step.execution),
        chainId,
        supports7702,
        txNotifier,
        {
          txSent: "Adding liquidity...",
          txSuccess: "Liquidity added.",
          stepTitles: steps.map((step) => step.title),
        },
      );
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["useMarketPools", variables.market.id] });
      queryClient.invalidateQueries({
        queryKey: ["useSwaprPoolState", variables.market.id, variables.outcomeIndex],
      });
      queryClient.invalidateQueries({ queryKey: ["useMarketHasLiquidity", variables.market.id] });
      queryClient.invalidateQueries({ queryKey: ["usePoolsDeposits"] });
      queryClient.invalidateQueries({ queryKey: ["useTokenBalance"] });
    },
  });
}
