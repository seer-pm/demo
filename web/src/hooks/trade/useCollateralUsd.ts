import { useShareAssetRatio } from "@/hooks/trade/useShareAssetRatio";
import { isTwoStringsEqual } from "@/lib/utils";
import {
  DEFAULT_COLLATERAL_PROFILE,
  type SupportedChain,
  type Token,
  getActiveCollateralProfile,
  getActiveCollateralProfileName,
} from "@seer-pm/sdk";

/**
 * Dollars per unit of a collateral. The default profile is a savings vault over a dollar stablecoin plus
 * stablecoins; any other token, such as a parent outcome, has no known value.
 */
export function useCollateralUsd(token: Token, chainId: SupportedChain): number | undefined {
  const { sharesToAssets } = useShareAssetRatio(chainId);
  if (getActiveCollateralProfileName() !== DEFAULT_COLLATERAL_PROFILE) return undefined;
  const { primary, secondary, swap = [] } = getActiveCollateralProfile(chainId);
  if (isTwoStringsEqual(token.address, primary.address)) return sharesToAssets || undefined;
  const stablecoins = [secondary, secondary?.wrapped, ...swap];
  return stablecoins.some((t) => isTwoStringsEqual(token.address, t?.address)) ? 1 : undefined;
}
