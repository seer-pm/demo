import { Alert } from "@/components/Alert";
import { Drawer } from "@/components/Drawer";
import { ConditionalMarketAlert } from "@/components/Market/ConditionalMarketAlert";
import { MarketAnswerCard } from "@/components/Market/Header/MarketAnswerCard";
import MarketFavorite from "@/components/Market/Header/MarketFavorite";
import MarketChart from "@/components/Market/MarketChart/MarketChart";
import { MarketLife } from "@/components/Market/MarketLife";
import MarketTabs from "@/components/Market/MarketTabs/MarketTabs";
import { SeatsChart } from "@/components/Market/SeatsChart";
import { getOutcomeTokenForIndex } from "@/hooks/fill-to-estimate/useFillToEstimatePlan";
import { useChildMarketSwapCollateral } from "@/hooks/trade/useChildMarketSwapCollateral";
import { useIsSmallScreen } from "@/hooks/useIsSmallScreen";
import { useTradeOrderType } from "@/hooks/useTradeFormDraft";
import { SUPPORTED_CHAINS } from "@/lib/chains";
import { queryClient } from "@/lib/query-client";
import { getTradeWidgetKind } from "@/lib/trade-widget";
import { config } from "@/wagmi";
import {
  getUseGraphMarketKey,
  useMarket,
  useMarketHasLiquidity,
  useMarketQuestions,
  useTokenInfo,
  useTokensInfo,
} from "@seer-pm/react";
import type { SupportedChain } from "@seer-pm/sdk";
import {
  Market,
  MarketStatus,
  getLiquidityPairForToken,
  getMarketStatus,
  isMarketReliable,
  isOfficialMarketFactory,
} from "@seer-pm/sdk";
import { switchChain } from "@wagmi/core";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Address, zeroAddress } from "viem";
import { clientOnly } from "vike-react/clientOnly";
import { usePageContext } from "vike-react/usePageContext";
import { useAccount, useSwitchChain } from "wagmi";

const SwapTokens = clientOnly(async () => {
  const mod = await import("@/components/Market/SwapTokens/SwapTokens");
  return mod.SwapTokens;
});

/** Same container as SwapTokens so the page keeps its shape while the trade chunk loads. */
function SwapTokensFallback() {
  return (
    <output className="if-trade mk-trade" aria-busy="true" aria-label="Loading trade form">
      <div className="shimmer-container w-full h-[32px]" />
      <div className="shimmer-container w-full h-[56px]" />
      <div className="shimmer-container w-full h-[56px]" />
      <div className="shimmer-container w-full h-[40px]" />
    </output>
  );
}

function SwapWidget({
  market,
  outcomeIndex: selectedIndex,
  images,
  ...rest
}: {
  market: Market;
  outcomeIndex: number;
  images?: string[];
  onOutcomeChange: (i: number, openDrawer: boolean) => void;
  picks: number[];
  onRemovePick: (i: number) => void;
  onShowList?: () => void;
}) {
  // A proposal's answer has a company token and a currency token, and trades as the first against the second
  const outcomeIndex = market.type === "Futarchy" ? selectedIndex % 2 : selectedIndex;
  // Preload all outcome tokens to populate cache and avoid flicker while loading
  useTokensInfo(market.wrappedTokens, market.chainId);
  const { data: tokenInfo, isError } = useTokenInfo(market.wrappedTokens[outcomeIndex], market.chainId);
  // Every outcome token has the same shape, and a closed market must offer Redeem even if this lookup fails
  const outcomeToken =
    tokenInfo ??
    (isError || getMarketStatus(market) === MarketStatus.CLOSED
      ? getOutcomeTokenForIndex(market, outcomeIndex)
      : undefined);

  const hasLiquidity = useMarketHasLiquidity(market, outcomeIndex);

  // Futarchy markets buy/sell with the associated outcome token. Child markets buy/sell with the parent
  // outcome token, or with the main collateral when the outcome has a pool against it.
  const isChildMarket = market.type === "Generic" && market.parentMarket.id !== zeroAddress;
  const pairQuery = useTokenInfo(
    market.type === "Futarchy"
      ? getLiquidityPairForToken(market, outcomeIndex)
      : isChildMarket
        ? market.collateralToken
        : undefined,
    market.chainId,
  );
  const pairCollateral = pairQuery.data;
  const childSwapCollateral = useChildMarketSwapCollateral(market, outcomeIndex);
  const fixedCollateral = isChildMarket ? childSwapCollateral.collateral || pairCollateral : pairCollateral;
  if (!outcomeToken) {
    return null;
  }

  return (
    <SwapTokens
      market={market}
      outcomeIndex={outcomeIndex}
      outcomeToken={outcomeToken}
      fixedCollateral={fixedCollateral}
      collateralOptions={isChildMarket ? childSwapCollateral.options : undefined}
      onCollateralChange={isChildMarket ? childSwapCollateral.setCollateral : undefined}
      targetCollateral={isChildMarket ? pairCollateral : undefined}
      missingCollateral={
        (isChildMarket || market.type === "Futarchy") && !pairCollateral
          ? { isError: pairQuery.isLoadingError, retry: pairQuery.refetch }
          : undefined
      }
      outcomeImage={images?.[outcomeIndex]}
      hasEnoughLiquidity={hasLiquidity}
      {...rest}
      fallback={<SwapTokensFallback />}
    />
  );
}

/** The sticky trade column. Its height goes to --mk-side-h, which seer.css uses to pick the edge it sticks by. */
function TradeColumn({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => el.style.setProperty("--mk-side-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <aside ref={ref} className="mk-side" aria-label="Trade">
      {children}
    </aside>
  );
}

function MarketPage() {
  const { routeParams } = usePageContext();
  const { chainId: connectedChainId } = useAccount();
  const { isPending: isSwitchPending } = useSwitchChain();
  // Guard: only one auto-switch attempt per market (per chainId). Never reset when on correct chain
  // so that if the wallet flips back to the wrong chain we don't re-enter a loop.
  const lastAutoSwitchChainIdRef = useRef<number | null>(null);
  const [outcomeIndex, setOutcomeIndex] = useState(0);
  // The outcomes that Set the odds compares in markets with more than two, in the order they were chosen.
  // Until the user changes the list, it is the outcome the other orders trade.
  const [chosenPicks, setPicks] = useState<number[]>();
  const picks = chosenPicks ?? [outcomeIndex];
  const idOrSlug = routeParams.id as Address;
  const chainId = Number(routeParams.chainId) as SupportedChain;
  const isMobile = useIsSmallScreen(1200);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Auto-switch to the market's chain when the wallet is connected but on a different chain.
  // Only once per market view: if we already requested switch to this chainId, do not request again.
  useEffect(() => {
    if (connectedChainId == null || !SUPPORTED_CHAINS?.[chainId]) return;
    if (chainId === connectedChainId) return;
    if (lastAutoSwitchChainIdRef.current === chainId) return;
    lastAutoSwitchChainIdRef.current = chainId;
    switchChain(config, { chainId });
  }, [chainId, connectedChainId]);

  let {
    data: market,
    isError: isMarketError,
    isLoading: isMarketLoading,
    isPlaceholderData,
  } = useMarket(idOrSlug, chainId);

  market = useMarketQuestions(market, chainId);
  const orderType = useTradeOrderType(market);
  const isPicking = !!market && orderType === "odds" && getTradeWidgetKind(market) === "picks";

  useEffect(() => {
    //update latest data since onBeforeRender cached
    queryClient.invalidateQueries({ queryKey: getUseGraphMarketKey(idOrSlug, chainId) });
  }, []);

  // Effect for closing drawer when switching to desktop
  useEffect(() => {
    if (!isMobile && drawerOpen) {
      setDrawerOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile]);

  const onOutcomeChange = useCallback(
    (i: number, openDrawer: boolean) => {
      setOutcomeIndex(i);
      if (openDrawer && isMobile) {
        setDrawerOpen(true);
      }
    },
    [isMobile],
  );

  const onRemovePick = (i: number) => setPicks(picks.filter((pick) => pick !== i));

  /** Trade in the outcomes table: chooses the outcome to trade, or adds and removes picks in Set the odds. */
  const onTrade = (i: number) => {
    if (!isPicking) return onOutcomeChange(i, true);
    if (picks.includes(i)) return onRemovePick(i);
    setPicks([...picks, i]);
    if (isMobile) setDrawerOpen(true);
  };

  if (isMarketError) {
    return (
      <div className="if-main mk-main">
        <div className="mk-empty">
          <p className="mk-empty-t">Market not found</p>
          <p>
            Check the link, or <a href="/">browse every market</a>.
          </p>
        </div>
      </div>
    );
  }

  if ((isMarketLoading && !isPlaceholderData) || !market) {
    return (
      <div className="if-main mk-main" aria-busy="true">
        <div className="mk-bar">
          <a className="mk-back" href="/">
            ← Markets
          </a>
        </div>
        <div className="mk-grid">
          <div className="mk-col space-y-8">
            <div className="shimmer-container h-[380px] rounded-panel" />
            <div className="shimmer-container h-[300px] rounded-card" />
          </div>
          <div className="mk-side">
            <div className="shimmer-container h-[520px] rounded-panel" />
          </div>
        </div>
      </div>
    );
  }

  const marketStatus = getMarketStatus(market);
  const reliableMarket = isMarketReliable(market);
  const swapWidget = (
    <SwapWidget
      market={market}
      outcomeIndex={outcomeIndex}
      images={market.images?.outcomes}
      onOutcomeChange={onOutcomeChange}
      picks={picks}
      onRemovePick={onRemovePick}
      onShowList={isMobile ? () => setDrawerOpen(false) : undefined}
    />
  );

  return (
    <div className="if-main mk-main">
      <div className="mk-bar">
        <a className="mk-back" href="/">
          ← Markets
        </a>
        <div className="mk-bar-actions">{market.id !== "0x000" && <MarketFavorite market={market} label />}</div>
      </div>
      <div className="mk-alerts">
        {marketStatus !== MarketStatus.CLOSED && !isOfficialMarketFactory(market.factory, market.chainId) && (
          <Alert type="warning" title="This market was not created through an official Seer factory.">
            It could be malicious or contain misleading information. Proceed with extreme caution.
          </Alert>
        )}
        {chainId && connectedChainId && chainId !== connectedChainId && (
          <Alert type="warning">
            {isSwitchPending ? (
              <>Switching to {SUPPORTED_CHAINS?.[chainId]?.name}…</>
            ) : (
              <>
                This market does not exist on the selected network.{" "}
                <button type="button" className="mk-link" onClick={() => switchChain(config, { chainId })}>
                  Switch to {SUPPORTED_CHAINS?.[chainId]?.name}
                </button>
                .
              </>
            )}
          </Alert>
        )}
        {market.verification?.status === "not_verified" && (
          <Alert type="warning" title="This market is unverified (it didn't go through the curation process)">
            It may be invalid, tricky and have misleading token names. Exercise caution while interacting with it.
          </Alert>
        )}
        {!reliableMarket && (
          <Alert
            type="error"
            title="There is a discrepancy between the market information and the Reality.eth questions"
          >
            It could lead to the market being resolved to an invalid or unexpected outcome. Proceed with caution.
          </Alert>
        )}
        <ConditionalMarketAlert
          parentMarket={market.parentMarket.id}
          parentOutcome={market.parentOutcome}
          chainId={chainId}
        />
      </div>

      <div className="mk-grid">
        <div className="mk-col">
          <MarketAnswerCard market={market} />

          <SeatsChart
            market={market}
            onSelect={marketStatus === MarketStatus.CLOSED ? undefined : (i) => onOutcomeChange(i, true)}
          />

          <section className="mk-sec" aria-labelledby="mk-price-h">
            <div className="mk-sec-head">
              <h2 className="if-h2" id="mk-price-h">
                Price over time
              </h2>
            </div>
            <MarketChart market={market} />
          </section>

          <MarketLife market={market} />

          <section className="mk-sec" aria-label="Market details">
            <MarketTabs
              market={market}
              activeOutcomes={isPicking ? picks : [outcomeIndex]}
              onOutcomeChange={onOutcomeChange}
              onTrade={onTrade}
            />
          </section>
        </div>

        <TradeColumn>
          {/* Below 1200px the trade panel lives in the drawer */}
          {!isMobile && swapWidget}
        </TradeColumn>
      </div>

      {isMobile && (
        <>
          <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title="Trade">
            {swapWidget}
          </Drawer>
          {!drawerOpen && (
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="ef-btn ef-btn--primary ef-btn--pill mk-trade-fab"
            >
              Trade
            </button>
          )}
        </>
      )}
    </div>
  );
}

// The router keeps this page mounted when a link leads to another market, and the selected outcome (and the
// rest of the page's state) belongs to one market: an index past the next market's outcomes breaks its widgets.
export default function Page() {
  const { routeParams } = usePageContext();
  return <MarketPage key={`${routeParams.chainId}-${routeParams.id}`} />;
}
