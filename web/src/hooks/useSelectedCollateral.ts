import { useTokenInfo } from "@seer-pm/react";
import {
  Market,
  type Token,
  getActiveCollateralProfile,
  getActivePrimaryCollateral,
  hasAltCollateral,
} from "@seer-pm/sdk";
import { Address, zeroAddress } from "viem";

/**
 * The two collaterals a market's full sets are made of, the main one first; the same twice where there is no
 * choice. Undefined until they are known: an amount read against another token would be a wrong order.
 */
export function useMarketCollaterals(market: Market): {
  collaterals: [Token, Token] | undefined;
  isError: boolean;
  retry: () => void;
} {
  const isFutarchy = market.type === "Futarchy";
  const isChild = !isFutarchy && market.parentMarket.id !== zeroAddress;
  const first = useTokenInfo(
    isFutarchy ? market.collateralToken1 : isChild ? market.collateralToken : undefined,
    market.chainId,
  );
  const second = useTokenInfo(isFutarchy ? market.collateralToken2 : undefined, market.chainId);

  const { primary, secondary } = getActiveCollateralProfile(market.chainId);
  const [main, alt] = isFutarchy
    ? [first.data, second.data]
    : isChild
      ? [first.data, first.data]
      : [primary, hasAltCollateral(secondary) ? secondary : primary];
  return {
    collaterals: main && alt ? [main, alt] : undefined,
    isError: first.isLoadingError || second.isLoadingError,
    retry: () => {
      if (first.isLoadingError) first.refetch();
      if (second.isLoadingError) second.refetch();
    },
  };
}

export function getSplitMergeRedeemCollateral(
  market: Market,
  selectedCollateral: Token,
  useAltCollateral: boolean,
): Address | undefined {
  if (market.type === "Futarchy") {
    return selectedCollateral.address;
  }

  if (market.parentMarket.id !== zeroAddress) {
    return getActivePrimaryCollateral(market.chainId).address;
  }

  return !useAltCollateral ? selectedCollateral.address : undefined;
}
