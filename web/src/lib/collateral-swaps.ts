import { isPsm3SwapToken } from "@seer-pm/sdk";
import type { Address } from "viem";
import { optimism } from "./chains";

/**
 * Whether market trades may pay with (or receive) a PSM3 swap token such as USDC or USDS.
 *
 * Off on Optimism: Spark drained its PSM3 there on 2026-11-23, so any trade beyond a few dollars could not be
 * paid. sUSDS stays tradable, and the Trade Collateral page swaps it with USDC through a Uniswap pool
 * (`susds-uniswap-pool.ts`) and links to the native bridge.
 * See D:\Code\docs\SPARK_OPTIMISM_SUSDS.md. The `swap` list in the SDK is kept, because history labels use it.
 */
export function isCollateralSwapOffered(chainId: number, tokenAddress: Address): boolean {
  return !(chainId === optimism.id && isPsm3SwapToken(chainId, tokenAddress));
}
