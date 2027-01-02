import { getOutcomeTokenForIndex } from "@/hooks/fill-to-estimate/useFillToEstimatePlan";
import { pickPoolForVolume } from "@/hooks/liquidity/pickPoolForVolume";
import { LIVE_POOL, useTicksData } from "@/hooks/liquidity/useTicksData";
import { useTrade } from "@/hooks/trade/useTrade";
import useDebounce from "@/hooks/useDebounce";
import { useGlobalState } from "@/hooks/useGlobalState";
import { capSpend } from "@/lib/trade-widget";
import { parseAmount } from "@/lib/utils";
import { useQuoteTrade } from "@seer-pm/react";
import { type Market, type Token, TradeType, getPriceFromVolume, getVolumeUntilPrice } from "@seer-pm/sdk";
import { useMemo } from "react";
import { formatUnits } from "viem";
import { useAccount } from "wagmi";

/**
 * Buys an outcome until its price reaches `targetPrice`, spending at most `budget`. The cost leaves out the
 * pool's fee, so an order with budget to spare stops just short of the target instead of past it.
 */
export function useBuyToPrice({
  market,
  outcomeIndex,
  targetPrice,
  budget,
  collateral,
  onTraded,
}: {
  market: Market;
  outcomeIndex: number;
  /** Undefined when there is nothing to buy */
  targetPrice: number | undefined;
  /** As typed, in units of the collateral */
  budget: string;
  collateral: Token;
  onTraded: () => void;
}) {
  const { address: account } = useAccount();
  const maxSlippage = useGlobalState((state) => state.maxSlippage);
  const outcomeToken = getOutcomeTokenForIndex(market, outcomeIndex);
  const { data: ticksByPool, isLoading: isLoadingPool } = useTicksData(
    market,
    outcomeIndex,
    collateral.address,
    LIVE_POOL,
  );
  const pool = useMemo(() => (ticksByPool ? pickPoolForVolume(ticksByPool) : undefined), [ticksByPool]);

  const costToTarget = useMemo(() => {
    if (!pool || targetPrice === undefined || targetPrice <= 0 || targetPrice >= 1) return 0;
    // Seen from the collateral, buying the outcome sells collateral until its own price falls to 1 / target
    return getVolumeUntilPrice(pool.poolInfo, pool.ticks, 1 / targetPrice, collateral.address, "sell");
  }, [pool, targetPrice, collateral.address]);

  const { spend: spendUnits, isPartial } = capSpend(
    costToTarget,
    parseAmount(budget, collateral.decimals),
    collateral.decimals,
  );
  const spend = spendUnits > 0n ? formatUnits(spendUnits, collateral.decimals) : "";
  const debouncedSpend = useDebounce(spend, 400);

  // The market without its outcome index quotes the direct swap only: a complete-set route moves other pools
  const quoteQuery = useQuoteTrade(
    market.chainId,
    account,
    debouncedSpend,
    outcomeToken,
    collateral,
    "buy",
    TradeType.EXACT_INPUT,
    maxSlippage,
    market,
  );
  const quote = debouncedSpend ? quoteQuery.data : undefined;
  const {
    tradeTokens,
    approvals: { data: missingApprovals = [], isLoading: isLoadingApprovals },
  } = useTrade(account, quote?.trade, false, async () => onTraded(), market);

  const shares = quote ? Number(formatUnits(quote.value, quote.decimals)) : 0;
  const priceAfter =
    pool && shares > 0 ? getPriceFromVolume(pool.poolInfo, pool.ticks, shares, outcomeToken.address, "buy") : undefined;

  return {
    outcomeToken,
    pool,
    isLoadingPool,
    costToTarget,
    isPartial,
    spend: debouncedSpend,
    quote,
    isQuoting: spend !== debouncedSpend || quoteQuery.isLoading,
    error: debouncedSpend ? quoteQuery.error : null,
    shares,
    priceAfter,
    tradeTokens,
    missingApprovals,
    isLoadingApprovals,
  };
}
