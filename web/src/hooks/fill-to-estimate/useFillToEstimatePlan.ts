import { pickPoolForVolume } from "@/hooks/liquidity/pickPoolForVolume";
import { LIVE_POOL, useTicksData } from "@/hooks/liquidity/useTicksData";
import { isTwoStringsEqual } from "@/lib/utils";
import { useMarketOdds, useTokenBalance } from "@seer-pm/react";
import {
  type FillToEstimatePlan,
  type FillToEstimatePoolData,
  buildFillToEstimatePlan,
  isFillToEstimateEnabled,
  tickToPrice,
} from "@seer-pm/sdk";
import type { Market, Token } from "@seer-pm/sdk";
import { useMemo } from "react";
import type { Address } from "viem";
import { useAccount } from "wagmi";

/**
 * Plans the trades that move a scalar market's estimate to `targetEstimate`. `buildPlan` sizes the plan for a
 * budget, and is undefined until the prices, the pools and every balance the plan depends on are known.
 */
export function useFillToEstimatePlan({
  market,
  targetEstimate,
  collateralToken,
}: { market: Market; targetEstimate: number | undefined; collateralToken: Token }) {
  const { address: account } = useAccount();
  const { data: odds, isLoading: isLoadingOdds } = useMarketOdds(market, isFillToEstimateEnabled(market));
  const ticks0 = useTicksData(market, 0, undefined, LIVE_POOL);
  const ticks1 = useTicksData(market, 1, undefined, LIVE_POOL);
  const collateral = useTokenBalance(account, collateralToken.address, market.chainId);
  const outcome0 = useTokenBalance(account, market.wrappedTokens[0], market.chainId);
  const outcome1 = useTokenBalance(account, market.wrappedTokens[1], market.chainId);
  const balances = [collateral, outcome0, outcome1];

  const buildPlan = useMemo(() => {
    if (!isFillToEstimateEnabled(market) || targetEstimate === undefined || Number.isNaN(targetEstimate)) {
      return undefined;
    }
    const pools = [ticks0.data, ticks1.data].map((ticksByPool, i): FillToEstimatePoolData | undefined => {
      const pool = ticksByPool && pickPoolForVolume(ticksByPool);
      return pool && { pool: pool.poolInfo, ticks: pool.ticks, outcomeAddress: market.wrappedTokens[i] as Address };
    });
    if (!odds?.length || !pools[0] || !pools[1]) {
      return undefined;
    }
    if (account && (collateral.data === undefined || outcome0.data === undefined || outcome1.data === undefined)) {
      return undefined;
    }
    return (maxCollateralToUse: bigint): FillToEstimatePlan =>
      buildFillToEstimatePlan({
        market,
        targetEstimate,
        // From the same pools the legs are sized on: the market's odds can be older than them
        currentOdds: [pools[0]!, pools[1]!].map(
          ({ pool, outcomeAddress }) =>
            Number(tickToPrice(pool.tick, 18, true)[isTwoStringsEqual(pool.token0, outcomeAddress) ? 0 : 1]) * 100,
        ),
        balances: {
          // Without a wallet the plan shows what the typed amount would do
          collateral: account ? collateral.data! : maxCollateralToUse,
          outcome0: outcome0.data ?? 0n,
          outcome1: outcome1.data ?? 0n,
        },
        maxCollateralToUse,
        pools: [pools[0], pools[1]],
      });
  }, [market, targetEstimate, odds, ticks0.data, ticks1.data, account, collateral.data, outcome0.data, outcome1.data]);

  return {
    buildPlan,
    isLoading: isLoadingOdds || ticks0.isLoading || ticks1.isLoading || balances.some((balance) => balance.isLoading),
    isBalanceError: balances.some((balance) => balance.isError && balance.data === undefined),
  };
}

export function getOutcomeTokenForIndex(market: Market, outcomeIndex: number): Token {
  return {
    address: market.wrappedTokens[outcomeIndex] as Address,
    chainId: market.chainId,
    decimals: 18,
    symbol: market.outcomes[outcomeIndex],
  };
}
