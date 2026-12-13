import { useSortedOutcomes } from "@/hooks/useSortedOutcomes";
import { useMarketOdds } from "@seer-pm/react";
import { type Market, type MarketStatus, getCollateralByIndex, getMarketPoolsPairs } from "@seer-pm/sdk";

type PoolTokensInfo = {
  outcome: string;
  token0: { symbol: string; balance: number };
  token1: { symbol: string; balance: number };
}[];

/** Each outcome's pool balances, by odds; a generic market's outcome token first and its collateral second */
export function usePoolTokensInfo(market: Market, marketStatus: MarketStatus, type: "default" | "preview" | "small") {
  const { data: odds = [] } = useMarketOdds(market, type === "default");
  const { data: indexesOrderedByOdds } = useSortedOutcomes(odds, market, marketStatus);

  const poolsPairs = getMarketPoolsPairs(market);
  return poolsPairs.reduce((tokensInfo, _, j) => {
    const i = indexesOrderedByOdds ? indexesOrderedByOdds[j] : j;
    const tokenBalanceInfo = market.poolBalance[i];
    if (!tokenBalanceInfo) {
      return tokensInfo;
    }
    const poolPair = poolsPairs[i];

    if (market.type === "Futarchy") {
      // futarchy markets have 2 pools (YES and NO)
      tokensInfo.push({
        outcome: i === 0 ? "Yes" : "No",
        ...tokenBalanceInfo,
      });
      return tokensInfo;
    }

    // generic markets have one pool for each outcome
    const collateral = getCollateralByIndex(market, i);

    const [token0, token1] =
      collateral === poolPair.token0
        ? [tokenBalanceInfo.token1, tokenBalanceInfo.token0]
        : [tokenBalanceInfo.token0, tokenBalanceInfo.token1];

    tokensInfo.push({
      outcome: market.outcomes[i],
      token0: token0,
      token1: token1,
    });
    return tokensInfo;
  }, [] as PoolTokensInfo);
}
