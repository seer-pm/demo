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
import { type ReactNode, useEffect, useRef, useState } from "react";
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
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // The list opens at the end of the page, so the keyboard is taken there and back
  useEffect(() => {
    if (!isOpen) return;
    const frame = requestAnimationFrame(() => listRef.current?.querySelector("button")?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);
  const close = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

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
        <ul ref={listRef} className="p-2" onKeyDown={(e) => e.key === "Escape" && close()}>
          {collateralTokens.map((collateralToken) => (
            <li key={collateralToken.address}>
              <button
                type="button"
                aria-pressed={isTwoStringsEqual(collateralToken.address, selectedCollateral.address)}
                onClick={() => {
                  setSelectedCollateral(collateralToken);
                  close();
                }}
                className={clsx(
                  "w-full px-[15px] py-[10px] border-l-[3px] border-transparent hover:bg-purple-medium dark:hover:bg-neutral hover:border-l-purple-primary flex items-center gap-2 cursor-pointer",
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
                <span className="font-semibold text-[16px] whitespace-nowrap">{collateralToken.symbol}</span>
              </button>
            </li>
          ))}
        </ul>
      }
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        aria-label={`${selectedCollateral.symbol}, change token`}
        className="mk-ttoken cursor-pointer hover:bg-base-300/60 dark:hover:bg-base-200"
      >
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
        <span className="mk-ttoken-sym">{selectedCollateral.symbol}</span>
        <ArrowDropDown />
      </button>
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
