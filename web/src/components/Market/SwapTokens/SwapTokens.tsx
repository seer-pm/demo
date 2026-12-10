import { PillTabs } from "@/components/PillTabs";
import { useModal } from "@/hooks/useModal";
import { useMarketTradeDraft, useTradeOrderType } from "@/hooks/useTradeFormDraft";
import { SUPPORTED_CHAINS } from "@/lib/chains";
import { getLiquidityUrl, marketSupportsOrderBook, marketSupportsSwaprLiquidity } from "@seer-pm/order-book";
import { isFillToEstimateEnabled } from "@seer-pm/sdk";
import { Market } from "@seer-pm/sdk";
import type { Token } from "@seer-pm/sdk";
import { useState } from "react";
import { Alert } from "../../Alert";
import { AddLiquidityAdapter } from "../AddLiquidity/AddLiquidityAdapter";
import { SwapTokensFillToEstimate } from "./SwapTokensFillToEstimate";
import { SwapTokensLimitOrder } from "./SwapTokensLimitOrder";
import { SwapTokensLimitUpto } from "./SwapTokensLimitUpTo";
import { SwapTokensMarket } from "./SwapTokensMarket";
import SwapTokensMaxSlippage from "./SwapTokensMaxSlippage";

interface SwapTokensProps {
  market: Market;
  outcomeIndex: number;
  outcomeToken: Token;
  hasEnoughLiquidity?: boolean;
  outcomeImage?: string;
  fixedCollateral: Token | undefined;
  /** Child markets: the collaterals the outcome can be swapped against and the setter for the chosen one. */
  collateralOptions?: Token[];
  onCollateralChange?: (collateral: Token) => void;
  /**
   * Fill-to-estimate reads the pools of the parent pair for every outcome, so on a child market it keeps
   * the parent token even when the market and limit forms trade in the main collateral.
   */
  fillToEstimateCollateral?: Token;
  onOutcomeChange: (i: number, isClick: boolean) => void;
}

export function SwapTokens({
  market,
  outcomeIndex,
  outcomeToken,
  hasEnoughLiquidity,
  outcomeImage,
  fixedCollateral,
  collateralOptions,
  onCollateralChange,
  fillToEstimateCollateral,
  onOutcomeChange,
}: SwapTokensProps) {
  // The order type lives in the draft store so it survives the widget unmounting.
  const orderType = useTradeOrderType(market);
  const { setDraft } = useMarketTradeDraft(market);
  const [isShowMaxSlippage, setShowMaxSlippage] = useState(false);
  const {
    Modal: LiquidityModal,
    openModal: openLiquidityModal,
    closeModal: closeLiquidityModal,
  } = useModal("swap-add-liquidity-modal");

  const outcomeText = market.outcomes[outcomeIndex];
  const isInvalidOutcome = market.type === "Generic" && outcomeIndex === market.wrappedTokens.length - 1;
  const showFillToEstimate = isFillToEstimateEnabled(market);
  const supportsOrderBook = marketSupportsOrderBook(market);
  const useInAppLiquidity = supportsOrderBook || marketSupportsSwaprLiquidity(market);
  const chain = SUPPORTED_CHAINS?.[market.chainId];

  const orderTypeOptions = [
    { text: "Market", value: "market" as const },
    ...(supportsOrderBook ? [{ text: "Limit order", value: "limit-order" as const }] : []),
    { text: "Fill-to-price", value: "limit" as const },
    ...(showFillToEstimate ? [{ text: "Fill-to-estimate", value: "fill-to-estimate" as const }] : []),
  ];

  return (
    <section className="if-trade mk-trade" aria-labelledby="mk-trade-h">
      <div className="if-trade-head">
        <h2 className="if-trade-title" id="mk-trade-h">
          Trade
        </h2>
        {chain && (
          <span className="if-trade-coll">
            <span className="if-chain" data-chain={market.chainId}>
              {chain.name}
            </span>
          </span>
        )}
      </div>
      <div className="mk-tout">
        {isInvalidOutcome ? (
          <span className="ef-hatch" aria-hidden="true" />
        ) : (
          outcomeImage && <img src={outcomeImage} alt="" className="mk-oimg" />
        )}
        <span className="mk-tout-name">{outcomeText}</span>
      </div>
      {hasEnoughLiquidity === false && (
        <Alert type="warning">
          This outcome lacks sufficient liquidity for trading. You can mint tokens or{" "}
          {useInAppLiquidity ? (
            <button type="button" onClick={openLiquidityModal} className="mk-link">
              provide liquidity.
            </button>
          ) : (
            <a
              href={getLiquidityUrl(market, outcomeIndex)}
              target="_blank"
              rel="noopener noreferrer"
              className="mk-link"
            >
              provide liquidity.
            </a>
          )}
        </Alert>
      )}
      {!isShowMaxSlippage && (
        <div className="space-y-5">
          {/* Futarchy markets only support Market orders */}
          {market.type === "Generic" && (
            <PillTabs
              kind="radios"
              label="Order type"
              className="if-trade-side mk-tside"
              value={orderType}
              onChange={(value) => setDraft({ orderType: value })}
              options={orderTypeOptions.map((o) => ({ value: o.value, label: o.text }))}
            />
          )}
          {orderType === "market" && (
            <SwapTokensMarket
              market={market}
              outcomeIndex={outcomeIndex}
              outcomeToken={outcomeToken}
              fixedCollateral={fixedCollateral}
              collateralOptions={collateralOptions}
              onCollateralChange={onCollateralChange}
              setShowMaxSlippage={setShowMaxSlippage}
              outcomeImage={outcomeImage}
              isInvalidOutcome={isInvalidOutcome}
              onOutcomeChange={onOutcomeChange}
            />
          )}
          {orderType === "limit" && (
            <SwapTokensLimitUpto
              market={market}
              outcomeIndex={outcomeIndex}
              outcomeToken={outcomeToken}
              fixedCollateral={fixedCollateral}
              collateralOptions={collateralOptions}
              onCollateralChange={onCollateralChange}
              setShowMaxSlippage={setShowMaxSlippage}
              outcomeImage={outcomeImage}
              isInvalidOutcome={isInvalidOutcome}
              onOutcomeChange={onOutcomeChange}
            />
          )}
          {orderType === "fill-to-estimate" && (
            <SwapTokensFillToEstimate
              market={market}
              fixedCollateral={fillToEstimateCollateral ?? fixedCollateral}
              setShowMaxSlippage={setShowMaxSlippage}
            />
          )}
          {orderType === "limit-order" && (
            <SwapTokensLimitOrder
              market={market}
              outcomeIndex={outcomeIndex}
              outcomeToken={outcomeToken}
              fixedCollateral={fixedCollateral}
              outcomeImage={outcomeImage}
              isInvalidOutcome={isInvalidOutcome}
              onAddLiquidity={openLiquidityModal}
            />
          )}
        </div>
      )}
      {isShowMaxSlippage && <SwapTokensMaxSlippage onReturn={() => setShowMaxSlippage(false)} />}
      {useInAppLiquidity && (
        <LiquidityModal
          title="Add Liquidity"
          content={
            <AddLiquidityAdapter
              key={outcomeIndex}
              market={market}
              outcomeIndex={outcomeIndex}
              closeModal={closeLiquidityModal}
            />
          }
        />
      )}
    </section>
  );
}
