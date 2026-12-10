import {
  LiquidityRangeTooNarrowError,
  SWAPR_POSITION_MANAGER_ADDRESS,
  buildAddSwaprLiquiditySteps,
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
import { isUserRejection, sendExecutions } from "./sendExecutions";
import type { Market } from "./useMarketPools";
import { SWAPR_POSITIONS_QUERY_KEY } from "./useSwaprPositions";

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
  /**
   * The pool as the user saw it when the amounts were quoted: whether it existed, its price (the
   * chosen starting price for a new pool) and its tick spacing. The mint is built at this price, so
   * its minimums bound the deposit against the quote the user accepted.
   */
  quote: { poolInitialized: boolean; sqrtPriceX96: bigint; tickSpacing: number };
  token0Decimals: number;
  token1Decimals: number;
}

/**
 * Mints a Swapr (Algebra) position for an outcome, creating its pool first when it does not exist.
 * With EIP-7702 the approvals and the mint go out as one batch; otherwise they are sent one by one.
 *
 * A pool that was created, or had its spacing changed, after the quote fails before anything is sent:
 * the quoted amounts no longer describe what would be minted, so the form has to quote again.
 */
export function useAddSwaprLiquidity(txNotifier: TxNotifierFn, supports7702 = false) {
  const config = useConfig();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: AddSwaprLiquidityParams) => {
      const { market, outcomeIndex, account, minPrice, maxPrice, amount0, amount1, quote } = params;
      const chainId = market.chainId;
      const { token0, token1, outcomeIsToken0 } = getSwaprPoolParams(market, outcomeIndex);
      const { sqrtPriceX96, tickSpacing } = quote;
      const { tickLower, tickUpper } = probabilityRangeToTicks(minPrice, maxPrice, outcomeIsToken0, tickSpacing);

      const poolState = await readSwaprPoolState(config, chainId, token0, token1);
      if (Boolean(poolState) !== quote.poolInitialized || (poolState && poolState.tickSpacing !== tickSpacing)) {
        throw new Error("The pool changed since these amounts were quoted. Review the updated amounts and try again.");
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

      const steps = buildAddSwaprLiquiditySteps({ approvals, initializePool: !quote.poolInitialized, mint });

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
    // A failed mint (often the price moving past the slippage bounds) refreshes the pool, so the form
    // quotes again at the current price instead of retrying with the bounds that just failed.
    // Returned, so the mutation settles (and the submit unlocks) only once the new quote is in.
    onError: (error, variables) => {
      if (isUserRejection(error) || error instanceof LiquidityRangeTooNarrowError) {
        return;
      }
      return queryClient.invalidateQueries({
        queryKey: ["useSwaprPoolState", variables.market.id, variables.outcomeIndex],
      });
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["useMarketPools", variables.market.id] });
      queryClient.invalidateQueries({
        queryKey: ["useSwaprPoolState", variables.market.id, variables.outcomeIndex],
      });
      queryClient.invalidateQueries({ queryKey: ["useMarketHasLiquidity", variables.market.id] });
      queryClient.invalidateQueries({ queryKey: ["usePoolsDeposits"] });
      queryClient.invalidateQueries({ queryKey: [SWAPR_POSITIONS_QUERY_KEY] });
      queryClient.invalidateQueries({ queryKey: ["usePoolTokensBalances", variables.market.chainId] });
      queryClient.invalidateQueries({ queryKey: ["useTicksData"] });
      queryClient.invalidateQueries({ queryKey: ["useTokenBalance"] });
      queryClient.invalidateQueries({ queryKey: ["useTokenBalances"] });
    },
  });
}
