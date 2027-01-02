import { paths } from "@/lib/paths";
import { isTwoStringsEqual, isUndefined } from "@/lib/utils";
import { FUTARCHY_LP_PAIRS_MAPPING, Market } from "@seer-pm/sdk";
import type { Token } from "@seer-pm/sdk";
import { CollateralDropdown, MarketCollateralDropdown } from "../CollateralDropdown";
import { OutcomeImage } from "../OutcomeImage";

interface TokenSelectorProps {
  type: "buy" | "sell";
  sellToken: Token;
  buyToken: Token;
  selectedCollateral: Token;
  market: Market;
  fixedCollateral: Token | undefined;
  setPreferredCollateral: (collateral: Token, chainId: number) => void;
  /** Child markets: every collateral the outcome can be swapped against, see `useChildMarketSwapCollateral`. */
  collateralOptions?: Token[];
  onCollateralChange?: (collateral: Token) => void;
  parentMarket: Market | undefined;
  outcomeIndex: number;
  outcomeImage?: string;
  isInvalidOutcome: boolean;
  outcomeText: string;
  /** How the trade panel names the outcome */
  sideName: string;
}

export const TokenSelector = ({
  type,
  sellToken,
  buyToken,
  selectedCollateral,
  market,
  fixedCollateral,
  setPreferredCollateral,
  collateralOptions,
  onCollateralChange,
  parentMarket,
  outcomeIndex,
  outcomeImage,
  isInvalidOutcome,
  outcomeText,
  sideName,
}: TokenSelectorProps) => {
  const isTokenCollateral = isTwoStringsEqual(
    type === "sell" ? sellToken.address : buyToken.address,
    selectedCollateral.address,
  );
  if (isTokenCollateral && isUndefined(fixedCollateral)) {
    return (
      <MarketCollateralDropdown
        market={market}
        type={type}
        selectedCollateral={selectedCollateral}
        setSelectedCollateral={(selectedCollateral) => setPreferredCollateral(selectedCollateral, market.chainId)}
      />
    );
  }
  const parentTokenImage = parentMarket && (
    <OutcomeImage
      className="w-full h-full"
      image={parentMarket.images?.outcomes?.[Number(market.parentOutcome)]}
      isInvalidOutcome={
        parentMarket.type === "Generic" && Number(market.parentOutcome) === parentMarket.wrappedTokens.length - 1
      }
      title={parentMarket.outcomes[Number(market.parentOutcome)]}
    />
  );
  // The fixed collateral of a child market stays a dropdown while the outcome has more than one pool
  // to trade in. The choice is per market, so it does not touch the persisted preferred collateral.
  if (
    isTokenCollateral &&
    !isUndefined(fixedCollateral) &&
    market.type !== "Futarchy" &&
    collateralOptions &&
    collateralOptions.length > 1 &&
    onCollateralChange
  ) {
    return (
      <CollateralDropdown
        collateralTokens={collateralOptions}
        selectedCollateral={selectedCollateral}
        setSelectedCollateral={onCollateralChange}
        renderTokenImage={(token) =>
          isTwoStringsEqual(token.address, market.collateralToken) ? parentTokenImage || undefined : undefined
        }
      />
    );
  }
  const imageElement = (() => {
    if (isTokenCollateral) {
      if (isUndefined(fixedCollateral)) {
        return (
          <img
            className="w-full h-full"
            alt={selectedCollateral.symbol}
            src={paths.tokenImage(selectedCollateral.address, market.chainId)}
          />
        );
      }
      if (market.type === "Futarchy") {
        return (
          <OutcomeImage
            className="w-full h-full"
            image={market.images?.outcomes?.[FUTARCHY_LP_PAIRS_MAPPING[outcomeIndex]]}
            isInvalidOutcome={false}
            title={market.outcomes[FUTARCHY_LP_PAIRS_MAPPING[outcomeIndex]]}
          />
        );
      }
      if (!parentTokenImage) {
        return <div className="w-full h-full bg-purple-primary"></div>;
      }
      return parentTokenImage;
    }
    return (
      <OutcomeImage
        className="w-full h-full"
        image={outcomeImage}
        isInvalidOutcome={isInvalidOutcome}
        title={outcomeText}
      />
    );
  })();

  // Determine if current token is from parent market
  const hasSameSymbol = sellToken.symbol === buyToken.symbol;
  const isParentToken =
    isTokenCollateral && parentMarket && !isUndefined(fixedCollateral) && market.type !== "Futarchy" && hasSameSymbol;

  return (
    <div className="mk-ttoken">
      <div className="rounded-full w-6 h-6 overflow-hidden flex-shrink-0">{imageElement}</div>
      <p className="mk-ttoken-sym" title={isTokenCollateral ? undefined : outcomeText}>
        {isTokenCollateral ? selectedCollateral.symbol : sideName}
        {isParentToken && <span className="text-[12px] italic text-base-content/70 font-normal ml-1">(parent)</span>}
      </p>
    </div>
  );
};

export function TokenImage({ token }: { token: Token }) {
  return (
    <div className="mk-ttoken">
      <div className="rounded-full w-6 h-6 overflow-hidden flex-shrink-0">
        <img className="w-full h-full" alt={token.symbol} src={paths.tokenImage(token.address, token.chainId)} />
      </div>
      <p className="mk-ttoken-sym">{token.symbol}</p>
    </div>
  );
}
