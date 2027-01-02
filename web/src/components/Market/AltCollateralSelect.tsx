import { isTwoStringsEqual } from "@/lib/utils";
import { useMarket, useTokensInfo } from "@seer-pm/react";
import { type Market, type Token, getActiveCollateralProfile } from "@seer-pm/sdk";
import { type Address, zeroAddress } from "viem";
import { CollateralDropdown } from "./CollateralDropdown";
import { OutcomeImage } from "./OutcomeImage";
import { TokenImage } from "./SwapTokens/TokenSelector";

function getCollateralPair(market: Market): Address[] {
  if (market.type === "Futarchy") return [market.collateralToken1, market.collateralToken2];
  if (market.parentMarket.id !== zeroAddress) return [];
  const { primary, secondary } = getActiveCollateralProfile(market.chainId);
  return secondary ? [primary.address, secondary.address] : [];
}

/** The token a full set is minted with, or turned back into. Only a choice where the market takes two. */
export function AltCollateralSelect({
  market,
  selected,
  onChange,
}: {
  market: Market;
  selected: Token;
  onChange: (useAltCollateral: boolean) => void;
}) {
  const { data: tokens } = useTokensInfo(getCollateralPair(market), market.chainId);
  const { data: parentMarket } = useMarket(market.parentMarket.id, market.chainId);

  if (market.type === "Generic" && parentMarket) {
    const outcome = Number(market.parentOutcome);
    return (
      <div className="mk-ttoken">
        <OutcomeImage
          className="w-6 h-6 rounded-full flex-shrink-0"
          image={parentMarket.images?.outcomes?.[outcome]}
          isInvalidOutcome={parentMarket.type === "Generic" && outcome === parentMarket.wrappedTokens.length - 1}
          title={parentMarket.outcomes[outcome]}
        />
        <p className="mk-ttoken-sym">{selected.symbol}</p>
      </div>
    );
  }
  if (tokens?.length !== 2) return <TokenImage token={selected} />;
  return (
    <CollateralDropdown
      collateralTokens={tokens}
      selectedCollateral={selected}
      setSelectedCollateral={(token) => onChange(isTwoStringsEqual(token.address, tokens[1].address))}
    />
  );
}
