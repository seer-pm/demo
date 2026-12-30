import { Link } from "@/components/Link";
import { useMenu } from "@/hooks/useMenu";
import { useModal } from "@/hooks/useModal";
import { useMarketTradeDraft, useOnTradeDraftCleared, useTradeOrderType } from "@/hooks/useTradeFormDraft";
import { paths } from "@/lib/paths";
import type { SwapOrderType } from "@/lib/trade-draft";
import {
  getMultiScalarTotal,
  getOrderTypes,
  getShortOutcomeName,
  getTargetOrderType,
  getTradeWidgetKind,
  getYesNoIndexes,
} from "@/lib/trade-widget";
import { getLiquidityUrl, marketSupportsOrderBook, marketSupportsSwaprLiquidity } from "@seer-pm/order-book";
import { Market, MarketStatus, getFillToEstimateCollateral, getMarketStatus, isInvalidOutcome } from "@seer-pm/sdk";
import type { Token } from "@seer-pm/sdk";
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { zeroAddress } from "viem";
import { AddLiquidityAdapter } from "../AddLiquidity/AddLiquidityAdapter";
import { TokenActions } from "../TokenActions";
import { SwapTokensFillToEstimate } from "./SwapTokensFillToEstimate";
import { FutarchySides, FutarchySummary, getFutarchyAnswer } from "./SwapTokensFutarchy";
import { SwapTokensLimitOrder } from "./SwapTokensLimitOrder";
import { SwapTokensLimitUpto } from "./SwapTokensLimitUpTo";
import { SwapTokensMarket } from "./SwapTokensMarket";
import { MultiScalarOutcomes, MultiScalarSummary, SwapTokensNumber } from "./SwapTokensMultiScalar";
import { SwapTokensOdds } from "./SwapTokensOdds";
import { PicksField, SwapTokensPicksOdds } from "./SwapTokensPicks";
import { ScalarGuess, ScalarSides, ScalarSummary, formatScalar, useScalarEstimate } from "./SwapTokensScalar";
import { LoadError } from "./components/TradeFields";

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
   * The orders that trade toward a number read the pools of the parent pair, so on a child market they keep
   * the parent token even when the market and limit forms trade in the main collateral.
   */
  targetCollateral: Token | undefined;
  /**
   * Set while the token this market trades against, when that is not the main collateral, is not known. Nothing
   * can be ordered until then: the main collateral in its place would trade another pool.
   */
  missingCollateral: { isError: boolean; retry: () => void } | undefined;
  onOutcomeChange: (i: number, openDrawer: boolean) => void;
  /** The outcomes gathered from the page, in markets with more than two. */
  picks: number[];
  onRemovePick: (i: number) => void;
  /** Leaves the panel for the page's outcomes, on screens where it covers them. */
  onShowList?: () => void;
}

const ORDER_TYPE_LABELS: Record<SwapOrderType, string> = {
  market: "Market",
  "limit-order": "Limit order",
  limit: "Fill-to-price",
  odds: "Set the odds",
  number: "Set my number",
  "fill-to-estimate": "Move it to my number",
};

function Tab({ isActive, onClick, children }: { isActive: boolean; onClick?: () => void; children: string }) {
  return (
    <button type="button" className="mk-tw-tab" aria-pressed={isActive} title={children} onClick={onClick}>
      {children}
    </button>
  );
}

/** The order types that trade one chosen outcome. Muted while another tab trades toward a number. */
function OrderTypeMenu({
  options,
  value,
  onChange,
}: { options: SwapOrderType[]; value: SwapOrderType; onChange: (orderType: SwapOrderType) => void }) {
  const { open, setOpen, ref } = useMenu();
  const isActive = options.includes(value);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const items = () => [...(menuRef.current?.querySelectorAll("button") ?? [])];

  useEffect(() => {
    if (open) items()[Math.max(0, options.indexOf(value))]?.focus();
  }, [open]);

  const onMenuKeyDown = (e: KeyboardEvent) => {
    const all = items();
    const focused = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: focused + 1, ArrowUp: focused - 1 + all.length, Home: 0, End: all.length - 1 }[e.key];
    if (next !== undefined) {
      e.preventDefault();
      all[next % all.length].focus();
    } else if (e.key === "Escape") {
      buttonRef.current?.focus();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };
  return (
    <div className="mk-tw-otype" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Order type: ${ORDER_TYPE_LABELS[isActive ? value : "market"]}`}
        data-active={isActive}
        onClick={() => setOpen(!open)}
      >
        {ORDER_TYPE_LABELS[isActive ? value : "market"]}
        <svg className="ef-icon ef-icon--14" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="ef-menu mk-tw-menu" role="menu" aria-label="Order type" ref={menuRef} onKeyDown={onMenuKeyDown}>
          {options.map((option) => (
            <button
              key={option}
              type="button"
              className="ef-menu-item"
              role="menuitemradio"
              tabIndex={-1}
              aria-checked={option === value}
              onClick={() => {
                onChange(option);
                setOpen(false);
                buttonRef.current?.focus();
              }}
            >
              {ORDER_TYPE_LABELS[option]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The user's number and budget on a scalar market. Picking a side and moving the estimate share the number. */
function useScalarGuess(market: Market) {
  const { getDraft, setDraft, clearDraft } = useMarketTradeDraft(market);
  const [draft] = useState(() => getDraft()?.fillToEstimate);
  const [guess, setGuess] = useState(draft?.targetEstimate ? Number(draft.targetEstimate) : undefined);
  const [budget, setBudget] = useState(draft?.maxCollateralToUse ?? "");
  useEffect(() => {
    setDraft({
      fillToEstimate: { targetEstimate: guess === undefined ? "" : String(guess), maxCollateralToUse: budget },
    });
  }, [guess, budget, setDraft]);
  useOnTradeDraftCleared(market, "fillToEstimate", () => {
    setGuess(undefined);
    setBudget("");
  });
  return { guess, setGuess, budget, setBudget, clear: () => clearDraft("fillToEstimate") };
}

/** Moves the estimate of a scalar market. The estimate itself is not a number to move it to. */
function ScalarMove({
  market,
  fixedCollateral,
  scalar,
}: { market: Market; fixedCollateral: Token | undefined; scalar: ReturnType<typeof useScalarGuess> }) {
  const { estimate } = useScalarEstimate(market);
  return (
    <SwapTokensFillToEstimate
      market={market}
      fixedCollateral={fixedCollateral}
      target={scalar.guess === estimate ? undefined : scalar.guess}
      budget={scalar.budget}
      onBudgetChange={scalar.setBudget}
      onTraded={scalar.clear}
      formatEstimate={(value) => formatScalar(market, value)}
    >
      <ScalarGuess market={market} guess={scalar.guess} onChange={scalar.setGuess} swapType="buy" />
    </SwapTokensFillToEstimate>
  );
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
  targetCollateral,
  missingCollateral,
  onOutcomeChange,
  picks,
  onRemovePick,
  onShowList,
}: SwapTokensProps) {
  // The order type lives in the draft store so it survives the widget unmounting.
  const orderType = useTradeOrderType(market);
  const { setDraft, setOutcomeDraft } = useMarketTradeDraft(market);
  const setOrderType = (next: SwapOrderType) => setDraft({ orderType: next });
  const scalar = useScalarGuess(market);
  const { Modal: LiquidityModal, openModal, closeModal } = useModal("swap-add-liquidity-modal");

  const kind = getTradeWidgetKind(market);
  const isClosed = getMarketStatus(market) === MarketStatus.CLOSED;
  const isInvalid = isInvalidOutcome(market, outcomeIndex);
  const yesNo = getYesNoIndexes(market);
  const total = getMultiScalarTotal(market);
  const targetType = getTargetOrderType(market);
  const isTarget = orderType === targetType;
  const isEmpty = kind === "picks" && picks.length === 0;
  const name = getShortOutcomeName(market.outcomes[outcomeIndex]);
  const sideName =
    kind === "futarchy"
      ? outcomeToken.symbol
      : kind === "scalar" && !isInvalid
        ? outcomeIndex === 1
          ? "Higher"
          : "Lower"
        : name;
  const collateral = getFillToEstimateCollateral(market, targetCollateral);
  const inAppLiquidity = marketSupportsOrderBook(market) || marketSupportsSwaprLiquidity(market);

  const pick = (i: number) => {
    if (i !== outcomeIndex) onOutcomeChange(i, false);
  };
  /** A tab that names an outcome trades it, with the order type of the menu. */
  const pickTab = (i: number) => {
    if (isTarget) setOrderType("market");
    pick(i);
  };

  const outcomeTabs = (): ReactNode => {
    switch (kind) {
      case "futarchy":
        return [0, 1].map((i) => (
          <Tab key={i} isActive={i === outcomeIndex} onClick={() => pick(i)}>
            {`If ${getFutarchyAnswer(market, i)} wins`}
          </Tab>
        ));
      case "scalar":
        return (
          <Tab isActive={!isTarget} onClick={() => pickTab(outcomeIndex)}>
            Pick a side
          </Tab>
        );
      case "picks":
        return (
          <Tab isActive={!isTarget} onClick={() => pickTab(outcomeIndex)}>
            {isEmpty ? "No picks yet" : picks.length === 1 ? name : `${picks.length} answers`}
          </Tab>
        );
      case "multiscalar":
        return (
          <Tab isActive={!isTarget} onClick={() => pickTab(outcomeIndex)}>
            {name}
          </Tab>
        );
      default: {
        const indexes = yesNo ? [yesNo.yes, yesNo.no] : [0, 1];
        return (isInvalid ? [...indexes, outcomeIndex] : indexes).map((i) => (
          <Tab key={i} isActive={!isTarget && i === outcomeIndex} onClick={() => pickTab(i)}>
            {market.outcomes[i]}
          </Tab>
        ));
      }
    }
  };

  const outcomePicker = (): ReactNode => {
    switch (kind) {
      case "scalar":
        return (
          !isTarget && (
            <ScalarSides
              market={market}
              outcomeIndex={outcomeIndex}
              collateralSymbol={collateral.symbol}
              onPick={pick}
            />
          )
        );
      case "multiscalar":
        return (
          <MultiScalarOutcomes
            market={market}
            outcomeIndex={outcomeIndex}
            collateralSymbol={collateral.symbol}
            onPick={pick}
          />
        );
      case "picks":
        return (
          <PicksField
            market={market}
            picks={picks}
            outcomeIndex={isTarget ? undefined : outcomeIndex}
            onPick={pickTab}
            onRemove={onRemovePick}
            onShowList={onShowList}
          />
        );
    }
  };

  const liquidityWarning = hasEnoughLiquidity === false && !isTarget && !isEmpty && (
    <p className="mk-twarn" role="alert">
      {kind === "futarchy"
        ? "This answer has too little liquidity to trade at a fair price. You can"
        : `${sideName} lacks liquidity for trading. You can mint a full set or`}{" "}
      {inAppLiquidity ? (
        <button type="button" onClick={openModal} className="mk-link">
          add liquidity
        </button>
      ) : (
        <a href={getLiquidityUrl(market, outcomeIndex)} target="_blank" rel="noopener noreferrer" className="mk-link">
          add liquidity
        </a>
      )}
      .
    </p>
  );

  const form = (): ReactNode => {
    if (isEmpty) return null;
    const outcomeProps = {
      market,
      outcomeIndex,
      outcomeToken,
      fixedCollateral,
      outcomeImage,
      isInvalidOutcome: isInvalid,
    };
    switch (orderType) {
      case "limit":
        return (
          <SwapTokensLimitUpto
            key={outcomeToken.address}
            {...outcomeProps}
            collateralOptions={collateralOptions}
            onCollateralChange={onCollateralChange}
          />
        );
      case "limit-order":
        return <SwapTokensLimitOrder key={outcomeToken.address} {...outcomeProps} onAddLiquidity={openModal} />;
      case "fill-to-estimate":
        return <ScalarMove market={market} fixedCollateral={targetCollateral} scalar={scalar} />;
      case "number":
        return isInvalid ? (
          <p>Pick an outcome to set your number for it.</p>
        ) : (
          <SwapTokensNumber
            key={outcomeIndex}
            market={market}
            outcomeIndex={outcomeIndex}
            total={total!}
            fixedCollateral={targetCollateral}
          />
        );
      case "odds":
        return yesNo ? (
          <SwapTokensOdds market={market} yes={yesNo.yes} no={yesNo.no} fixedCollateral={targetCollateral} />
        ) : (
          <SwapTokensPicksOdds
            market={market}
            picks={picks}
            onTradeGap={(i, price) => {
              setOutcomeDraft("limit", market.wrappedTokens[i], { limitPrice: String(price) });
              setOrderType("limit");
              pick(i);
            }}
          />
        );
      default:
        return (
          <SwapTokensMarket
            key={outcomeToken.address}
            {...outcomeProps}
            collateralOptions={collateralOptions}
            onCollateralChange={onCollateralChange}
            sideName={sideName}
            renderTop={
              kind === "futarchy"
                ? ({ swapType, setSwapType }) => (
                    <FutarchySides {...{ market, outcomeIndex, swapType }} onChange={setSwapType} />
                  )
                : kind === "scalar" && !isInvalid
                  ? ({ swapType }) => (
                      <ScalarGuess
                        {...{ market, outcomeIndex, swapType }}
                        guess={scalar.guess}
                        onChange={scalar.setGuess}
                      />
                    )
                  : undefined
            }
            renderSummary={
              kind === "futarchy"
                ? (summary) => <FutarchySummary {...{ market, outcomeIndex, summary }} />
                : kind === "scalar" && !isInvalid
                  ? (summary) => <ScalarSummary {...{ market, outcomeIndex, summary }} guess={scalar.guess} />
                  : total && !isInvalid
                    ? (summary) => (
                        <MultiScalarSummary key={outcomeIndex} {...{ market, outcomeIndex, total, summary }} />
                      )
                    : undefined
            }
          />
        );
    }
  };

  const parent = !missingCollateral && market.type === "Generic" && market.parentMarket.id !== zeroAddress && (
    <p className="mk-tview">
      This market is paid in {collateral.symbol}, an outcome of a parent market.{" "}
      <Link to={paths.market(market.parentMarket.id, market.chainId)} className="mk-link">
        Open it
      </Link>
    </p>
  );
  const orderTypes = getOrderTypes(market).filter((type) => type !== targetType);

  return (
    <section className="if-trade mk-trade mk-tw" aria-label="Trade">
      <div className="mk-tw-tabs">
        {isClosed ? (
          <Tab isActive>Answered</Tab>
        ) : (
          <>
            {outcomeTabs()}
            {targetType && (
              <Tab isActive={isTarget} onClick={() => setOrderType(targetType)}>
                {ORDER_TYPE_LABELS[targetType]}
              </Tab>
            )}
            {orderTypes.length > 1 && <OrderTypeMenu options={orderTypes} value={orderType} onChange={setOrderType} />}
          </>
        )}
      </div>
      <div className="mk-tw-body">
        {parent}
        {isClosed ? (
          <p>This market has its answer, so trading has closed. Redeem what you hold below.</p>
        ) : missingCollateral ? (
          missingCollateral.isError ? (
            <LoadError onRetry={missingCollateral.retry}>The token this market trades in could not be read.</LoadError>
          ) : (
            <div className="shimmer-container w-full h-[56px]" />
          )
        ) : (
          <>
            {outcomePicker()}
            {liquidityWarning}
            {form()}
          </>
        )}
      </div>
      <TokenActions
        market={market}
        liquidity={
          isClosed
            ? undefined
            : inAppLiquidity
              ? { onClick: openModal }
              : { href: getLiquidityUrl(market, outcomeIndex) }
        }
      />
      {inAppLiquidity && (
        <LiquidityModal
          title="Add Liquidity"
          content={
            <AddLiquidityAdapter
              key={outcomeIndex}
              market={market}
              outcomeIndex={outcomeIndex}
              closeModal={closeModal}
            />
          }
        />
      )}
    </section>
  );
}
