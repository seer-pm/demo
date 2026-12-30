import { Alert } from "@/components/Alert";
import { Drawer } from "@/components/Drawer";
import { ConditionalMarketAlert } from "@/components/Market/ConditionalMarketAlert";
import { ConditionalTokenActions } from "@/components/Market/ConditionalTokenActions";
import { MarketAnswerCard } from "@/components/Market/Header/MarketAnswerCard";
import MarketFavorite from "@/components/Market/Header/MarketFavorite";
import MarketChart from "@/components/Market/MarketChart/MarketChart";
import { MarketLife } from "@/components/Market/MarketLife";
import MarketTabs from "@/components/Market/MarketTabs/MarketTabs";
import { MobileMarketActions } from "@/components/Market/MobileMarketActions";
import { SeatsChart } from "@/components/Market/SeatsChart";
import { useChildMarketSwapCollateral } from "@/hooks/trade/useChildMarketSwapCollateral";
import { useIsSmallScreen } from "@/hooks/useIsSmallScreen";
import { SUPPORTED_CHAINS } from "@/lib/chains";
import { queryClient } from "@/lib/query-client";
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
    <output className="block space-y-5 bg-base-100 p-[24px] shadow-md" aria-busy="true" aria-label="Loading trade form">
      <div className="flex items-center space-x-[12px]">
        <div className="shimmer-container w-[40px] h-[40px] rounded-full" />
        <div className="shimmer-container w-[120px] h-[20px]" />
      </div>
      <div className="shimmer-container w-[140px] h-[32px]" />
      <div className="shimmer-container w-full h-[56px]" />
      <div className="shimmer-container w-full h-[56px]" />
      <div className="shimmer-container w-full h-[40px]" />
    </output>
  );
}

function SwapWidget({
  market,
  outcomeIndex,
  images,
  onOutcomeChange,
}: {
  market: Market;
  outcomeIndex: number;
  images?: string[];
  onOutcomeChange: (i: number, openDrawer: boolean) => void;
}) {
  // Preload all outcome tokens to populate cache and avoid flicker while loading
  useTokensInfo(market.wrappedTokens, market.chainId);
  const { data: outcomeToken } = useTokenInfo(market.wrappedTokens[outcomeIndex], market.chainId);

  const hasLiquidity = useMarketHasLiquidity(market, outcomeIndex);

  // Futarchy markets buy/sell with the associated outcome token. Child markets buy/sell with the parent
  // outcome token, or with the main collateral when the outcome has a pool against it; fill-to-estimate
  // stays on the parent token because its plan reads the parent pair.
  const isChildMarket = market.type === "Generic" && market.parentMarket.id !== zeroAddress;
  const { data: pairCollateral } = useTokenInfo(
    market.type === "Futarchy"
      ? getLiquidityPairForToken(market, outcomeIndex)
      : isChildMarket
        ? market.collateralToken
        : undefined,
    market.chainId,
  );
  const childSwapCollateral = useChildMarketSwapCollateral(market, outcomeIndex);
  const fixedCollateral = isChildMarket ? childSwapCollateral.collateral || pairCollateral : pairCollateral;
  const marketStatus = getMarketStatus(market);

  if (marketStatus === MarketStatus.CLOSED) {
    return (
      <Alert type="info">
        The trade widget is hidden for closed markets. But you can still interact with your ERC20 outcome tokens onchain
        as well as mint, merge, redeem.
      </Alert>
    );
  }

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
      fillToEstimateCollateral={isChildMarket ? pairCollateral : undefined}
      outcomeImage={images?.[outcomeIndex]}
      hasEnoughLiquidity={hasLiquidity}
      onOutcomeChange={onOutcomeChange}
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
  const { address: account, chainId: connectedChainId } = useAccount();
  const { isPending: isSwitchPending } = useSwitchChain();
  // Guard: only one auto-switch attempt per market (per chainId). Never reset when on correct chain
  // so that if the wallet flips back to the wrong chain we don't re-enter a loop.
  const lastAutoSwitchChainIdRef = useRef<number | null>(null);
  const [outcomeIndex, setOutcomeIndex] = useState(0);
  const idOrSlug = routeParams.id as Address;
  const chainId = Number(routeParams.chainId) as SupportedChain;
  const isMobile = useIsSmallScreen(1200);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTabs, setDrawerTabs] = useState<React.ReactNode>(null);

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

          <SeatsChart market={market} />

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
            <MarketTabs market={market} activeOutcome={outcomeIndex} onOutcomeChange={onOutcomeChange} />
          </section>
        </div>

        <TradeColumn>
          {/* Below 1200px the trade panel lives in the drawer */}
          {!isMobile && (
            <>
              <SwapWidget
                market={market}
                outcomeIndex={outcomeIndex}
                images={market?.images?.outcomes}
                onOutcomeChange={onOutcomeChange}
              />
              <ConditionalTokenActions market={market} account={account} outcomeIndex={outcomeIndex} />
            </>
          )}
        </TradeColumn>
      </div>

      {isMobile && (
        <>
          <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} tabs={drawerTabs}>
            <MobileMarketActions
              account={account}
              market={market}
              swapWidget={
                <SwapWidget
                  market={market}
                  outcomeIndex={outcomeIndex}
                  images={market?.images?.outcomes}
                  onOutcomeChange={onOutcomeChange}
                />
              }
              onTabsChange={setDrawerTabs}
              drawerOpen={drawerOpen}
            />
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
