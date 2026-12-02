import { isCollateralSwapOffered } from "@/lib/collateral-swaps";
import { ArrowDropDown } from "@/lib/icons";
import { paths } from "@/lib/paths";
import { isTradingCreditsDisabled } from "@/lib/trading-credits";
import { isTwoStringsEqual } from "@/lib/utils";
import { useTokensInfo } from "@seer-pm/react";
import { Market } from "@seer-pm/sdk";
import type { Token } from "@seer-pm/sdk";
import { getActiveCollateralProfile, getActiveCreditsTokenAddress } from "@seer-pm/sdk";
import clsx from "clsx";
import { type ReactNode, useState } from "react";
import { Address, zeroAddress } from "viem";
import DropdownWrapper from "../Form/DropdownWrapper";

type CollateralDropdownProps = {
  selectedCollateral: Token;
  setSelectedCollateral: (selectedCollateral: Token) => void;
  collateralTokens: Token[] | undefined;
  showChainLogo?: boolean;
  /** Replaces the token logo. A parent outcome token has no logo of its own and shows its outcome image. */
  renderTokenImage?: (token: Token) => ReactNode;
};

type MarketCollateralDropdownProps = {
  market: Market;
  selectedCollateral: Token;
  setSelectedCollateral: (selectedCollateral: Token) => void;
  type: "buy" | "sell";
};

function getCollateralOptions(market: Market, type: "buy" | "sell"): Address[] {
  if (market.type === "Futarchy") {
    return [market.collateralToken1, market.collateralToken2];
  }

  const profile = getActiveCollateralProfile(market.chainId);
  const options = [profile.primary.address];

  if (profile.secondary) {
    options.push(profile.secondary.address);
  }

  if (profile.secondary?.wrapped) {
    options.push(profile.secondary.wrapped.address);
  }

  if (type === "sell" && !isTradingCreditsDisabled()) {
    const creditsToken = getActiveCreditsTokenAddress(market.chainId);
    if (creditsToken) {
      options.push(creditsToken);
    }
  }

  // TODO: allow to swap using multple alternative tokens
  const swapTokens = getActiveCollateralProfile(market.chainId).swap ?? [];
  options.push(
    ...swapTokens.map((t) => t.address).filter((address) => isCollateralSwapOffered(market.chainId, address)),
  );

  return options;
}

export function CollateralDropdown(props: CollateralDropdownProps) {
  const {
    collateralTokens,
    selectedCollateral,
    setSelectedCollateral,
    showChainLogo = false,
    renderTokenImage,
  } = props;

  const [isOpen, setIsOpen] = useState(false);

  if (!collateralTokens || collateralTokens.length === 0) {
    return null;
  }

  const tokenImage = (token: Token) =>
    renderTokenImage?.(token) ?? (
      <img
        className="w-full h-full rounded-full"
        alt={token.symbol}
        src={paths.tokenImage(token.address, token.chainId)}
      />
    );

  return (
    <DropdownWrapper
      isOpen={isOpen}
      setIsOpen={setIsOpen}
      content={
        <ul className="p-2">
          {collateralTokens.map((collateralToken) => (
            <li
              key={collateralToken.address}
              onClick={() => {
                setSelectedCollateral(collateralToken);
                setIsOpen(false);
              }}
              className={clsx(
                "px-[15px] py-[10px] border-l-[3px] border-transparent hover:bg-purple-medium dark:hover:bg-neutral hover:border-l-purple-primary flex items-center gap-2 cursor-pointer",
                isTwoStringsEqual(collateralToken.address, selectedCollateral.address) &&
                  "active border-l-[3px] border-l-purple-primary bg-purple-medium dark:bg-neutral",
              )}
            >
              <div className="w-6 h-6 overflow-hidden flex-shrink-0 relative">
                {tokenImage(collateralToken)}
                {showChainLogo && (
                  <img
                    className="absolute w-[10px] h-[10px] bottom-0 right-0 bg-base-100 rounded-full"
                    alt={String(collateralToken.chainId)}
                    src={paths.chainImage(collateralToken.chainId)}
                  />
                )}
              </div>
              <p className="font-semibold text-[16px] whitespace-nowrap">{collateralToken.symbol}</p>
            </li>
          ))}
        </ul>
      }
    >
      <div className="flex items-center gap-1 rounded-full border border-[#f2f2f2] dark:border-neutral px-3 py-1 shadow-[0_0_10px_rgba(34,34,34,0.04)] hover:bg-base-300/60 dark:hover:bg-base-200 cursor-pointer">
        <div className="w-6 h-6 overflow-hidden flex-shrink-0 relative">
          {tokenImage(selectedCollateral)}
          {showChainLogo && (
            <img
              className="absolute w-[10px] h-[10px] bottom-0 right-0 bg-base-100 rounded-full"
              alt={String(selectedCollateral.chainId)}
              src={paths.chainImage(selectedCollateral.chainId)}
            />
          )}
        </div>
        <p className="font-semibold text-[16px] whitespace-nowrap">{selectedCollateral.symbol}</p>
        <ArrowDropDown />
      </div>
    </DropdownWrapper>
  );
}

export function MarketCollateralDropdown(props: MarketCollateralDropdownProps) {
  const { data: collateralTokens } = useTokensInfo(
    getCollateralOptions(props.market, props.type),
    props.market.chainId,
  );

  if (props.market.parentMarket.id !== zeroAddress) {
    return null;
  }

  return <CollateralDropdown {...props} collateralTokens={collateralTokens} />;
}
