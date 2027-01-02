import { isTwoStringsEqual } from "@/lib/utils";
import { Market, getVolumeUntilPrice, tickToPrice } from "@seer-pm/sdk";
import { Address } from "viem";
import { pickPoolForVolume } from "./pickPoolForVolume";
import { LIVE_POOL, useTicksData } from "./useTicksData";

export { getVolumeUntilPrice } from "@seer-pm/sdk";

export function useVolumeUntilPrice(
  market: Market,
  outcome: Address,
  swapType: "buy" | "sell",
  targetPrice: number | undefined,
  collateral?: Address,
) {
  const { data: ticksByPool } = useTicksData(
    market,
    market.wrappedTokens.findIndex((x) => isTwoStringsEqual(x, outcome)),
    collateral,
    LIVE_POOL,
  );
  if (!ticksByPool || !targetPrice || targetPrice > 1 || targetPrice < 0) {
    return;
  }

  const pool = pickPoolForVolume(ticksByPool);
  if (!pool) {
    return;
  }

  const { ticks, poolInfo } = pool;
  const currentPrice = Number(tickToPrice(poolInfo.tick)[isTwoStringsEqual(poolInfo.token0, outcome) ? 0 : 1]);
  if (currentPrice === targetPrice) {
    return;
  }
  return getVolumeUntilPrice(poolInfo, ticks, targetPrice, outcome, swapType);
}
