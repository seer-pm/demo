import { Link } from "@/components/Link";
import { useModal } from "@/hooks/useModal";
import { useSearchParams } from "@/hooks/useSearchParams";
import { useSortedOutcomes } from "@/hooks/useSortedOutcomes";
import { useWinningOutcomes } from "@/hooks/useWinningOutcomes";
import { SUPPORTED_CHAINS } from "@/lib/chains";
import { getFarmingUrl, getPositionUrl } from "@/lib/config";
import { formatDate } from "@/lib/date";
import { CheckCircleIcon, EtherscanIcon, QuestionIcon, RightArrow } from "@/lib/icons";
import { parseOutcomeParam } from "@/lib/outcome-param";
import { paths } from "@/lib/paths";
import { displayBalance, isUndefined } from "@/lib/utils";
import {
  getLiquidityUrl,
  getSwaprPoolParams,
  marketSupportsOrderBook,
  marketSupportsSwaprLiquidity,
} from "@seer-pm/order-book";
import {
  NftPosition,
  PoolInfo,
  useMarketOdds,
  useMarketPools,
  useNftPositions,
  usePoolsDeposits,
  useTokenBalances,
  useTokensInfo,
} from "@seer-pm/react";
import {
  Market,
  MarketStatus,
  MarketTypes,
  displayScalarBound,
  getActivePrimaryCollateral,
  getMarketStatus,
  getMarketType,
  getMultiScalarEstimate,
  isInvalidOutcome,
  isOdd,
} from "@seer-pm/sdk";
import clsx from "clsx";
import { differenceInSeconds, startOfDay } from "date-fns";
import { useEffect, useRef, useState } from "react";
import { Address, formatUnits } from "viem";
import { clientOnly } from "vike-react/clientOnly";
import { useAccount } from "wagmi";
import { Alert } from "../Alert";
import Button from "../Form/Button";
import { Spinner } from "../Spinner";
import { DisplayOdds } from "./DisplayOdds";
import { FarmingActions } from "./FarmingActions";
import { OutcomeActivePanel } from "./OutcomeActivePanel";
import { OutcomeImage } from "./OutcomeImage";
import { getOutcomeActivePanelId } from "./outcomePanelId";

const AddLiquidityAdapter = clientOnly(async () => {
  const mod = await import("./AddLiquidity/AddLiquidityAdapter");
  return mod.AddLiquidityAdapter;
});

/** Markets whose liquidity is added from the in-app form: V4 order book pools, and Swapr pools on Gnosis. */
function marketSupportsInAppLiquidity(market: Market) {
  return marketSupportsOrderBook(market) || marketSupportsSwaprLiquidity(market);
}

function AddLiquidityFallback() {
  return (
    <output className="block space-y-5" aria-busy="true" aria-label="Loading liquidity form">
      <div className="shimmer-container w-[240px] h-[20px]" />
      <div className="shimmer-container w-full h-[56px]" />
      <div className="shimmer-container w-full h-[56px]" />
      <div className="shimmer-container w-full h-[40px]" />
    </output>
  );
}

interface OutcomesProps {
  market: Market;
  images?: string[];
  activeOutcome: number;
  onOutcomeChange: (i: number, openDrawer: boolean) => void;
}

function poolRewardsInfo(pool: PoolInfo) {
  const { poolIncentive, realEndTime, isRewardEnded } =
    pool.incentives.length > 0
      ? {
          poolIncentive:
            pool.incentives[0].apr === 0
              ? `${displayBalance(pool.incentives[0].rewardRate * 86400n, 18, true)} SEER / day`
              : `${pool.incentives[0].apr.toFixed(2)}% APR`,
          realEndTime: formatDate(Number(pool.incentives[0].realEndTime)),
          isRewardEnded: Number(pool.incentives[0].realEndTime) * 1000 < new Date().getTime(),
        }
      : { poolIncentive: "0 SEER / day", realEndTime: "", isRewardEnded: true };
  return (
    <div>
      {!isRewardEnded && (
        <div>
          <span className="font-semibold">{pool.dex}</span> ~ {poolIncentive}
        </div>
      )}
      {pool.incentives.length > 0 ? (
        <div className="flex items-center gap-2">
          <p>
            {isRewardEnded ? "Rewards ended on" : "Rewards end"}:{" "}
            <span className={isRewardEnded ? "text-[#6E6E6E]" : "text-purple-primary"}>{realEndTime}</span>
          </p>
        </div>
      ) : (
        "This pool currently has no active incentives or rewards"
      )}
    </div>
  );
}

const LIQUIDITY_FORM_ID = "liquidity-form";

function AddLiquidityInfo({
  market,
  outcomeIndex,
  pools,
  closeModal,
}: {
  market: Market;
  outcomeIndex: number;
  pools: PoolInfo[];
  closeModal: () => void;
}) {
  const chainId = market.chainId;
  const { address } = useAccount();
  const { data: deposits } = usePoolsDeposits(
    chainId,
    pools.map((p) => p.id),
    address,
  );

  const { data: nftPositionMapping } = useNftPositions(
    chainId,
    Object.values(deposits ?? {})
      .flat()
      .map((x) => x.id),
  );

  // A child outcome may also pool against the main collateral; the form only serves the outcome's own pair.
  const swaprFormPair = marketSupportsSwaprLiquidity(market) ? getSwaprPoolParams(market, outcomeIndex) : undefined;

  return (
    <div>
      <Alert type="info" title="Farming Rewards">
        Earn farming rewards (SEER) by providing liquidity to existing markets.
      </Alert>

      <div className="mt-[32px] mb-[24px] font-semibold">Available Pools:</div>

      <div className="space-y-[12px]">
        {pools.map((pool) => {
          const hasIncentives = pool.incentives.length > 0;
          const isFormPool =
            pool.dex === "UniV4" ||
            (pool.dex === "Swapr" && pool.token0 === swaprFormPair?.token0 && pool.token1 === swaprFormPair.token1);
          const isRewardEnded = hasIncentives
            ? Number(pool.incentives[0].realEndTime) * 1000 < new Date().getTime()
            : true;
          return (
            <div className="border border-separator-100 p-[24px] text-[14px]" key={pool.id}>
              <div className="flex justify-between items-center">
                <div>{poolRewardsInfo(pool)}</div>
                <div>
                  {isFormPool ? (
                    <button
                      type="button"
                      className="text-purple-primary flex items-center space-x-2"
                      onClick={() =>
                        document
                          .getElementById(LIQUIDITY_FORM_ID)
                          ?.scrollIntoView({ behavior: "smooth", block: "start" })
                      }
                    >
                      <span>{pool.dex === "UniV4" ? "Manage in the V4 form" : "Add liquidity in the form"}</span>{" "}
                      <RightArrow />
                    </button>
                  ) : (
                    <a
                      href={getLiquidityUrl(market, outcomeIndex, {
                        dex: pool.dex,
                        isPoolInitialized: true,
                        poolId: pool.id,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-purple-primary flex items-center space-x-2"
                    >
                      <span>Add liquidity</span> <RightArrow />
                    </a>
                  )}
                </div>
              </div>

              {deposits?.[pool.id] && (
                <div className="space-y-[16px] mt-[16px]">
                  {deposits[pool.id].map((deposit) => {
                    const isFarming =
                      deposit.onFarmingCenter && (deposit.limitFarming !== null || deposit.eternalFarming !== null);
                    return (
                      <div key={deposit.id}>
                        <div className="flex items-center justify-between items-center">
                          <div>
                            <a
                              href={getPositionUrl(chainId, deposit.id)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-purple-primary hover:underline block"
                            >
                              Position #{deposit.id}
                            </a>
                            {deposit.onFarmingCenter && (
                              <>
                                {" "}
                                <a
                                  href={getFarmingUrl(chainId, deposit.id)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-purple-primary hover:underline text-[13px]"
                                >
                                  {deposit.limitFarming === null && deposit.eternalFarming === null
                                    ? "(On Farming Center)"
                                    : "(In Farming)"}
                                </a>
                              </>
                            )}
                          </div>
                          <div>
                            {address && (
                              <FarmingActions
                                account={address}
                                chainId={chainId}
                                deposit={deposit}
                                pool={pool}
                                isRewardEnded={isRewardEnded}
                              />
                            )}
                          </div>
                        </div>
                        {nftPositionMapping?.[deposit.id] && !isRewardEnded && isFarming && (
                          <RewardsDisplay
                            position={nftPositionMapping[deposit.id]}
                            totalRewardPerDay={Number(formatUnits(pool.incentives[0].rewardRate * 86400n, 18))}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="text-center my-[32px]">
        <a
          href={paths.farmingProgram()}
          className="text-purple-primary text-[12px]"
          target="_blank"
          rel="noopener noreferrer"
        >
          Learn more about the farming program
        </a>
      </div>

      <div className="text-center">
        <Button text="Return" variant="secondary" type="button" onClick={closeModal} />
      </div>
    </div>
  );
}

function AddLiquidityLinks({
  market,
  outcomeIndex,
  pools,
  openLiquidityModal,
}: {
  market: Market;
  outcomeIndex: number;
  pools: PoolInfo[][];
  openLiquidityModal?: () => void;
}) {
  const useInAppLiquidity = marketSupportsInAppLiquidity(market);

  return (
    <>
      {useInAppLiquidity || (openLiquidityModal && !isUndefined(pools[outcomeIndex])) ? (
        <button
          type="button"
          onClick={() => {
            openLiquidityModal?.();
          }}
          className="text-purple-primary hover:underline text-left"
        >
          Add Liquidity
        </button>
      ) : (
        <a
          href={getLiquidityUrl(market, outcomeIndex)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-purple-primary flex items-center space-x-2 hover:underline text-left"
        >
          Add Liquidity
        </a>
      )}
    </>
  );
}

function RewardsDisplay({
  position,
  totalRewardPerDay,
}: {
  position: NftPosition;
  totalRewardPerDay: number;
}) {
  const {
    pool: { tick },
    tickLower: { tickIdx: tickLowerIdx },
    tickUpper: { tickIdx: tickUpperIdx },
  } = position;
  const [currentReward, setCurrentReward] = useState(0);
  const rewardPerDay = (Number(position.liquidity) / Number(position.pool.liquidity)) * totalRewardPerDay;
  const rewardPerSecond = rewardPerDay / (24 * 60 * 60);
  useEffect(() => {
    const now = new Date();
    const currentReward = differenceInSeconds(now, startOfDay(now)) * rewardPerSecond;
    setCurrentReward(currentReward);
    const interval = setInterval(() => {
      setCurrentReward((curr) => curr + rewardPerSecond);
    }, 1000);
    return () => {
      clearInterval(interval);
    };
  }, []);
  if (Number(tick) <= Number(tickLowerIdx) || Number(tick) >= Number(tickUpperIdx)) {
    return <p className="text-[12px] text-warning-primary">Position out of range.</p>;
  }
  return (
    <p className="text-[12px]">
      Today's reward: <span className="text-purple-primary font-semibold">{currentReward.toFixed(0)}</span> /{" "}
      <span className="text-purple-primary font-semibold">{rewardPerDay.toFixed(0)}</span> SEER
    </p>
  );
}

interface OutcomeDetailProps {
  market: Market;
  marketStatus?: MarketStatus;
  wrappedAddress: Address;
  openModal?: () => void;
  outcomeIndex: number;
  pools: PoolInfo[][];
  loopIndex: number;
  images?: string[];
  isPoolDetailsOpen?: boolean;
  onTogglePoolDetails?: () => void;
}

function OutcomeDetails({
  market,
  marketStatus,
  wrappedAddress,
  openModal,
  outcomeIndex,
  pools,
  loopIndex,
  images,
  isPoolDetailsOpen,
  onTogglePoolDetails,
}: OutcomeDetailProps) {
  const { address } = useAccount();
  const { data: balances } = useTokenBalances(address, market.wrappedTokens, market.chainId);
  const { data: winningOutcomes } = useWinningOutcomes(market, marketStatus);
  const { data: tokensInfo = [] } = useTokensInfo(market.wrappedTokens, market.chainId);

  const blockExplorerUrl = SUPPORTED_CHAINS?.[market.chainId]?.blockExplorers?.default?.url;

  const getTooltipContent = (market: Market, outcomeIndex: number) => {
    const primarySymbol = getActivePrimaryCollateral(market.chainId).symbol;
    const [lowerBound, upperBound] = [displayScalarBound(market.lowerBound), displayScalarBound(market.upperBound)];
    if (outcomeIndex === 1) {
      return `Redeem for (${primarySymbol} per token):\nAnswer ≥ ${upperBound}: 1\nAnswer within [${lowerBound}-${upperBound}]: (answer-${lowerBound})/(${upperBound}-${lowerBound})\nAnswer ≤ ${lowerBound}: 0`;
    }
    if (outcomeIndex === 0) {
      return `Redeem for (${primarySymbol} per token):\nAnswer ≥ ${upperBound}: 0\nAnswer within [${lowerBound}-${upperBound}]: (${upperBound}-answer)/(${upperBound}-${lowerBound})\nAnswer ≤ ${lowerBound}: 1`;
    }
    return "";
  };

  const _isInvalidOutcome = isInvalidOutcome(market, outcomeIndex);

  return (
    <div className="flex items-center space-x-[12px]">
      <div className="flex-shrink-0 max-lg:hidden">
        <OutcomeImage
          image={images?.[outcomeIndex]}
          isInvalidOutcome={_isInvalidOutcome}
          title={market.outcomes[outcomeIndex]}
        />
      </div>
      <div className="space-y-1">
        <div className="text-[16px] flex items-center gap-1">
          <p>
            {market.type === "Generic" && <>#{loopIndex + 1}</>} {market.outcomes[outcomeIndex]}{" "}
            {outcomeIndex <= 1 &&
              getMarketType(market) === MarketTypes.SCALAR &&
              `[${displayScalarBound(market.lowerBound)},${displayScalarBound(market.upperBound)}]`}{" "}
          </p>
          {getMarketType(market) === MarketTypes.SCALAR && outcomeIndex !== market.wrappedTokens.length - 1 && (
            <span className="tooltip">
              <p className="tooltiptext !whitespace-pre-wrap w-[250px] md:w-[400px] !text-left">
                {getTooltipContent(market, outcomeIndex)}
              </p>
              <QuestionIcon fill="#9747FF" />
            </span>
          )}
          {_isInvalidOutcome && (
            <span className="tooltip">
              <p className="tooltiptext !whitespace-pre-wrap w-[300px]">
                Invalid outcome tokens can be redeemed for the underlying tokens when the question is resolved to
                invalid.
              </p>
              <QuestionIcon fill="#9747FF" />
            </span>
          )}

          {winningOutcomes?.[outcomeIndex] === true && <CheckCircleIcon className="text-success-primary" />}
        </div>
        <div className="text-[12px] text-black-secondary">
          {balances && balances[outcomeIndex] > 0n && (
            <div className="w-full">
              {displayBalance(balances[outcomeIndex], 18, true)} {tokensInfo?.[outcomeIndex]?.symbol}
            </div>
          )}
        </div>
        <div className="text-[12px] flex items-center gap-x-4 gap-y-2 flex-wrap flex-row justify-start">
          <a
            href={blockExplorerUrl && `${blockExplorerUrl}/token/${wrappedAddress}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-purple-primary tooltip"
          >
            <p className="tooltiptext">
              View {tokensInfo?.[outcomeIndex]?.symbol} on {SUPPORTED_CHAINS?.[market.chainId]?.name}
            </p>
            <EtherscanIcon width="12" height="12" />
          </a>

          {market.type === "Generic" && (
            <AddLiquidityLinks
              market={market}
              outcomeIndex={outcomeIndex}
              pools={pools}
              openLiquidityModal={openModal}
            />
          )}

          {market.type === "Generic" && onTogglePoolDetails && (
            <button
              type="button"
              aria-expanded={!!isPoolDetailsOpen}
              aria-controls={isPoolDetailsOpen ? getOutcomeActivePanelId(outcomeIndex) : undefined}
              onClick={(e) => {
                e.stopPropagation();
                onTogglePoolDetails();
              }}
              className="text-purple-primary hover:underline"
            >
              {isPoolDetailsOpen ? "Hide pool details" : "View pool details"}
            </button>
          )}

          {market.type === "Generic" && (
            <Link
              to={`/create-market?parentMarket=${market.id}&parentOutcome=${encodeURIComponent(
                market.outcomes[outcomeIndex],
              )}`}
              className="text-purple-primary hover:underline"
            >
              New conditional market
            </Link>
          )}
        </div>
        <div className="text-[12px] flex items-center gap-4 flex-wrap"></div>
      </div>
    </div>
  );
}

function MultiScalarEstimate({
  market,
  odds,
}: {
  market: Market;
  odds: number | null | undefined;
}) {
  if (getMarketType(market) !== MarketTypes.MULTI_SCALAR || !isOdd(odds)) {
    return null;
  }

  const estimate = getMultiScalarEstimate(market, odds!);

  if (estimate === null) {
    return null;
  }

  return (
    <div className="text-[13px] font-normal">
      ~ {estimate.value} {estimate.unit}
    </div>
  );
}

const OUTCOME_CARD_SCROLL_OFFSET = 24;
const OUTCOME_ACTIVE_PANEL_ANIMATION_MS = 300;

const isOutcomeCardFullyVisible = (element: HTMLElement) => {
  const { top, bottom } = element.getBoundingClientRect();
  return top >= OUTCOME_CARD_SCROLL_OFFSET && bottom <= window.innerHeight;
};

export function Outcomes({ market, images, activeOutcome, onOutcomeChange }: OutcomesProps) {
  const { data: odds = [], isLoading } = useMarketOdds(market, true);
  const { data: pools = [] } = useMarketPools(market);
  const { Modal, openModal, closeModal } = useModal("liquidity-modal");
  const marketStatus = getMarketStatus(market);
  const { data: indexesOrderedByOdds } = useSortedOutcomes(odds, market, marketStatus);
  const [searchParams] = useSearchParams();
  const linkedOutcome = parseOutcomeParam(searchParams.get("outcome"), market.wrappedTokens.length);

  const initializedMarketRef = useRef<string>();
  const outcomeCardRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout>>();
  const [poolDetailsOutcomeIndex, setPoolDetailsOutcomeIndex] = useState<number | null>(null);

  const scrollOutcomeCardIntoView = (outcomeIndex: number, waitForPanelAnimation = false) => {
    if (scrollTimeoutRef.current) {
      clearTimeout(scrollTimeoutRef.current);
    }

    const delay = waitForPanelAnimation ? OUTCOME_ACTIVE_PANEL_ANIMATION_MS : 0;

    requestAnimationFrame(() => {
      scrollTimeoutRef.current = setTimeout(() => {
        const element = outcomeCardRefs.current[outcomeIndex];
        if (!element) return;
        if (isOutcomeCardFullyVisible(element)) return;

        const top = element.getBoundingClientRect().top + window.scrollY - OUTCOME_CARD_SCROLL_OFFSET;
        window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      }, delay);
    });
  };

  useEffect(() => {
    return () => {
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
    };
  }, []);

  // Pick the outcome once per market: the one named in the link, else the likeliest one.
  useEffect(() => {
    const i = linkedOutcome ?? indexesOrderedByOdds?.[0];
    if (i !== undefined && initializedMarketRef.current !== market.id) {
      onOutcomeChange(i, false);
      initializedMarketRef.current = market.id;
    }
  }, [market.id, linkedOutcome, indexesOrderedByOdds, onOutcomeChange]);

  return (
    <div>
      <div className="text-[16px] font-semibold mb-[24px]">Outcomes</div>
      <div className="space-y-3">
        {(market.type === "Generic" ? market.wrappedTokens : ["_", "_"]).map((_, j) => {
          const i = indexesOrderedByOdds ? indexesOrderedByOdds[j] : j;
          const openModalCallback =
            market.type !== "Futarchy" &&
            (marketSupportsInAppLiquidity(market) || (!isUndefined(pools[i]) && pools[i].length > 0))
              ? openModal
              : undefined;
          const isActive = activeOutcome === i || (market.type === "Futarchy" && activeOutcome === i + 2);
          return (
            <div
              key={market.wrappedTokens[i]}
              ref={(el) => {
                outcomeCardRefs.current[i] = el;
              }}
              className={clsx("card", isActive ? "card-active" : "")}
            >
              <div
                onClick={(e) => {
                  const isClickOnLinkOrButton = (e.target as HTMLElement).closest?.("a, button");
                  onOutcomeChange(i, !isClickOnLinkOrButton);
                  if (!isClickOnLinkOrButton) {
                    setPoolDetailsOutcomeIndex(null);
                    scrollOutcomeCardIntoView(i);
                  }
                }}
                className={clsx(
                  "flex flex-row justify-between p-[12px] lg:p-[24px] shadow-sm cursor-pointer",
                  market.type === "Futarchy" && "max-md:space-y-[12px]",
                )}
              >
                {market.type === "Generic" ? (
                  <OutcomeDetails
                    market={market}
                    wrappedAddress={market.wrappedTokens[i]}
                    marketStatus={marketStatus}
                    openModal={openModalCallback}
                    outcomeIndex={i}
                    pools={pools}
                    loopIndex={j}
                    images={images}
                    isPoolDetailsOpen={poolDetailsOutcomeIndex === i}
                    onTogglePoolDetails={() => {
                      const willOpen = poolDetailsOutcomeIndex !== i;
                      setPoolDetailsOutcomeIndex((prev) => (prev === i ? null : i));
                      if (willOpen) {
                        scrollOutcomeCardIntoView(i, true);
                      }
                    }}
                  />
                ) : (
                  <div className="grid grid-cols-2 min-w-[50%]">
                    <OutcomeDetails
                      market={market}
                      wrappedAddress={market.wrappedTokens[i]}
                      marketStatus={marketStatus}
                      openModal={openModalCallback}
                      outcomeIndex={i}
                      pools={pools}
                      loopIndex={j}
                      images={images}
                    />
                    <OutcomeDetails
                      market={market}
                      wrappedAddress={market.wrappedTokens[i + 2]}
                      marketStatus={marketStatus}
                      openModal={openModalCallback}
                      outcomeIndex={i + 2}
                      pools={pools}
                      loopIndex={j}
                      images={images}
                    />
                  </div>
                )}
                {market.type === "Futarchy" && (
                  <div className="flex justify-center gap-x-4 w-full text-[12px] pt-[12px] pr-[64px]">
                    <AddLiquidityLinks market={market} outcomeIndex={i} pools={pools} openLiquidityModal={openModal} />
                  </div>
                )}
                <div className="flex space-x-2 min-[400px]:space-x-10 items-center">
                  {market.type === "Generic" && (
                    <div className="text-[20px] min-[400px]:text-[24px] font-semibold text-right">
                      {isLoading ? (
                        <Spinner />
                      ) : (
                        <>
                          <DisplayOdds odd={odds[i]} marketType={getMarketType(market)} />
                          {!isInvalidOutcome(market, i) && <MultiScalarEstimate market={market} odds={odds[i]} />}
                        </>
                      )}
                    </div>
                  )}

                  <input
                    type="radio"
                    name="outcome"
                    className="radio max-lg:hidden"
                    readOnly
                    checked={activeOutcome === i || (market.type === "Futarchy" && activeOutcome === i + 2)}
                  />
                </div>
              </div>
              {poolDetailsOutcomeIndex === i && (
                <OutcomeActivePanel market={market} outcomeIndex={i} onAddLiquidity={openModalCallback} />
              )}
            </div>
          );
        })}
        <Modal
          title={marketSupportsInAppLiquidity(market) ? "Liquidity" : "Add Liquidity"}
          content={
            marketSupportsInAppLiquidity(market) ? (
              <div className="space-y-8" id={LIQUIDITY_FORM_ID}>
                {(pools[activeOutcome]?.length ?? 0) > 0 &&
                  (marketSupportsSwaprLiquidity(market) ? (
                    <Alert type="info" title="Swapr">
                      Add liquidity to the Swapr pool below. Your positions and farming rewards are listed at the
                      bottom.
                    </Alert>
                  ) : (
                    <Alert type="info" title="Uniswap V4">
                      Add liquidity to the V4 pool below. Other pools are listed at the bottom.
                    </Alert>
                  ))}
                <AddLiquidityAdapter
                  key={activeOutcome}
                  market={market}
                  outcomeIndex={activeOutcome}
                  closeModal={closeModal}
                  hideReturnButton={(pools[activeOutcome]?.length ?? 0) > 0}
                  fallback={<AddLiquidityFallback />}
                />
                {(pools[activeOutcome]?.length ?? 0) > 0 && (
                  <AddLiquidityInfo
                    market={market}
                    outcomeIndex={activeOutcome}
                    pools={pools[activeOutcome] || []}
                    closeModal={closeModal}
                  />
                )}
              </div>
            ) : (
              <AddLiquidityInfo
                market={market}
                outcomeIndex={activeOutcome}
                pools={pools[activeOutcome] || []}
                closeModal={closeModal}
              />
            )
          }
        />
      </div>
    </div>
  );
}
