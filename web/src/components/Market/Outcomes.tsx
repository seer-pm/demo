import { Link } from "@/components/Link";
import { useModal } from "@/hooks/useModal";
import { useSearchParams } from "@/hooks/useSearchParams";
import { useSortedOutcomes } from "@/hooks/useSortedOutcomes";
import { useWinningOutcomes } from "@/hooks/useWinningOutcomes";
import { SUPPORTED_CHAINS } from "@/lib/chains";
import { getFarmingUrl, getPositionUrl } from "@/lib/config";
import { formatDate } from "@/lib/date";
import { CheckCircleIcon, QuestionIcon, RightArrow } from "@/lib/icons";
import { parseOutcomeParam } from "@/lib/outcome-param";
import { paths } from "@/lib/paths";
import { displayBalance } from "@/lib/utils";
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
import { type CSSProperties, Fragment, useEffect, useRef, useState } from "react";
import { formatUnits } from "viem";
import { clientOnly } from "vike-react/clientOnly";
import { useAccount } from "wagmi";
import { Alert } from "../Alert";
import Button from "../Form/Button";
import { Spinner } from "../Spinner";
import Tooltip from "../Tooltip";
import { DisplayOdds } from "./DisplayOdds";
import { FarmingActions } from "./FarmingActions";
import { OutcomeActivePanel } from "./OutcomeActivePanel";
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
  /** The outcome the trade panel trades, or all the ones it compares */
  activeOutcomes: number[];
  onOutcomeChange: (i: number, openDrawer: boolean) => void;
  onTrade: (i: number) => void;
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
    <small className="mk-oest">
      ~ {estimate.value} {estimate.unit}
    </small>
  );
}

function OutcomeHelp({ market, outcomeIndex }: { market: Market; outcomeIndex: number }) {
  if (isInvalidOutcome(market, outcomeIndex)) {
    return (
      <Tooltip
        trigger={<QuestionIcon fill="currentColor" />}
        content="Invalid outcome tokens can be redeemed for the underlying tokens when the question is resolved to invalid."
      />
    );
  }
  if (getMarketType(market) !== MarketTypes.SCALAR || outcomeIndex > 1) {
    return null;
  }
  const primarySymbol = getActivePrimaryCollateral(market.chainId).symbol;
  const [lower, upper] = [displayScalarBound(market.lowerBound), displayScalarBound(market.upperBound)];
  const [high, mid, low] =
    outcomeIndex === 1
      ? ["1", `(answer-${lower})/(${upper}-${lower})`, "0"]
      : ["0", `(${upper}-answer)/(${upper}-${lower})`, "1"];
  return (
    <Tooltip
      trigger={<QuestionIcon fill="currentColor" />}
      content={
        <div className="whitespace-pre-wrap">
          {`Redeem for (${primarySymbol} per token):\nAnswer ≥ ${upper}: ${high}\nAnswer within [${lower}-${upper}]: ${mid}\nAnswer ≤ ${lower}: ${low}`}
        </div>
      }
    />
  );
}

function MoreIcon() {
  return (
    <svg className="ef-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
      <circle cx="5" cy="12" r="1" />
    </svg>
  );
}

type Menu = { index: number; top: number; right: number };

/**
 * The outcomes as the design's table: name, a price bar, the price, Trade, and a menu with the token's
 * explorer page, adding liquidity, its pool details and a new conditional market. Trade chooses
 * the outcome for the trade panel. A Futarchy row holds one proposal outcome and its two tokens.
 */
export function Outcomes({ market, images, activeOutcomes, onOutcomeChange, onTrade }: OutcomesProps) {
  const { address } = useAccount();
  const { data: odds = [], isLoading } = useMarketOdds(market, true);
  const { data: pools = [] } = useMarketPools(market);
  const { data: balances } = useTokenBalances(address, market.wrappedTokens, market.chainId);
  const { data: tokensInfo = [] } = useTokensInfo(market.wrappedTokens, market.chainId);
  const { Modal, openModal, closeModal } = useModal("liquidity-modal");
  const marketStatus = getMarketStatus(market);
  const { data: winningOutcomes } = useWinningOutcomes(market, marketStatus);
  const { data: indexesOrderedByOdds } = useSortedOutcomes(odds, market, marketStatus);
  const marketType = getMarketType(market);
  const isFutarchy = market.type === "Futarchy";
  const canTrade = marketStatus !== MarketStatus.CLOSED;
  const explorer = SUPPORTED_CHAINS?.[market.chainId]?.blockExplorers?.default;

  const [searchParams] = useSearchParams();
  const linkedOutcome = parseOutcomeParam(searchParams.get("outcome"), market.wrappedTokens.length);

  const initializedMarketRef = useRef<string>();
  const panelRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [poolDetailsIndex, setPoolDetailsIndex] = useState<number | null>(null);
  const [liquidityIndex, setLiquidityIndex] = useState(0);

  // Pick the outcome once per market: the one named in the link, else the likeliest one.
  useEffect(() => {
    const i = linkedOutcome ?? indexesOrderedByOdds?.[0];
    if (i !== undefined && initializedMarketRef.current !== market.id) {
      onOutcomeChange(i, false);
      initializedMarketRef.current = market.id;
    }
  }, [market.id, linkedOutcome, indexesOrderedByOdds, onOutcomeChange]);

  // The menu sits outside the scrolling table, so the table cannot clip it; it closes on a click
  // anywhere but itself and its button, and on Escape
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!menuRef.current?.contains(t) && !t.closest("[data-more]")) setMenu(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  const openMenu = (index: number, button: HTMLElement) => {
    if (menu?.index === index) return setMenu(null);
    const box = panelRef.current?.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    if (box) setMenu({ index, top: b.bottom - box.top + 4, right: box.right - b.right });
  };

  const rows = (isFutarchy ? [0, 1] : market.wrappedTokens.map((_, j) => j)).map((j) =>
    indexesOrderedByOdds && !isFutarchy ? indexesOrderedByOdds[j] : j,
  );
  const isPercent = marketType !== MarketTypes.SCALAR && marketType !== MarketTypes.MULTI_CATEGORICAL;

  const name = (i: number) => (
    <>
      {market.outcomes[i]}
      {i <= 1 &&
        marketType === MarketTypes.SCALAR &&
        ` [${displayScalarBound(market.lowerBound)},${displayScalarBound(market.upperBound)}]`}
    </>
  );
  const holding = (i: number) =>
    balances && balances[i] > 0n ? (
      <small className="mk-obal">
        You hold {displayBalance(balances[i], 18, true)} {tokensInfo[i]?.symbol}
      </small>
    ) : null;

  const menuFor = menu ? menu.index : null;
  const menuTokens = menuFor === null ? [] : isFutarchy ? [menuFor, menuFor + 2] : [menuFor];
  const inAppLiquidity = marketSupportsInAppLiquidity(market);
  const opensLiquidityModal = (i: number) => !isFutarchy && (inAppLiquidity || (pools[i]?.length ?? 0) > 0);
  const openLiquidity = (i: number) => {
    setLiquidityIndex(i);
    openModal();
  };
  const liquidityPools = pools[liquidityIndex] ?? [];
  const liquidityInfo = (
    <AddLiquidityInfo market={market} outcomeIndex={liquidityIndex} pools={liquidityPools} closeModal={closeModal} />
  );

  return (
    <div ref={panelRef} className="relative">
      {!isFutarchy && (
        <p className="mk-panel-lead">
          {isPercent
            ? "The price of each outcome token. Each pool sets its own, so they need not add up to 100%."
            : "The price of each outcome token, in the market's collateral."}
        </p>
      )}
      <div className="ef-table-wrap mk-otable">
        <table className="ef-table ef-table--dense">
          <caption className="ef-sr-only">Outcomes of this market</caption>
          <thead>
            <tr>
              <th scope="col">Outcome</th>
              <th scope="col">
                <span className="ef-sr-only">Price bar</span>
              </th>
              <th scope="col" className="num">
                {isFutarchy ? <span className="ef-sr-only">Price</span> : "Price"}
              </th>
              <th scope="col">
                <span className="ef-sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i, j) => {
              const invalid = !isFutarchy && isInvalidOutcome(market, i);
              const active = activeOutcomes.includes(i) || (isFutarchy && activeOutcomes.includes(i + 2));
              const odd = odds[i];
              return (
                <Fragment key={market.wrappedTokens[i]}>
                  <tr className={clsx(active && canTrade && "is-active", invalid && "is-invalid")}>
                    <th scope="row">
                      <span className="mk-oname">
                        {invalid ? (
                          <span className="ef-hatch" aria-hidden="true" />
                        ) : (
                          images?.[i] && <img src={images[i]} alt="" className="mk-oimg" />
                        )}
                        <span className="mk-otext">
                          {isFutarchy ? (
                            <>
                              <span>{name(i)}</span>
                              <span>{name(i + 2)}</span>
                            </>
                          ) : (
                            <span>
                              {market.type === "Generic" && <span className="mk-orank">#{j + 1}</span>}
                              {name(i)}
                            </span>
                          )}
                          {holding(i)}
                          {isFutarchy && holding(i + 2)}
                        </span>
                        {!isFutarchy && <OutcomeHelp market={market} outcomeIndex={i} />}
                        {winningOutcomes?.[i] === true && (
                          <CheckCircleIcon className="text-success-primary flex-none" aria-label="Winning outcome" />
                        )}
                      </span>
                    </th>
                    <td className="mk-obar-cell">
                      {!isFutarchy && isOdd(odd) && (
                        <span className="ef-bar mk-obar">
                          <i style={{ "--v": `${Math.min(100, Math.max(0, odd!))}%` } as CSSProperties} />
                        </span>
                      )}
                    </td>
                    <td className="num">
                      {isFutarchy ? null : isLoading ? (
                        <Spinner />
                      ) : (
                        <span className="mk-oprice">
                          <DisplayOdds odd={odd} marketType={marketType} />
                          {!invalid && <MultiScalarEstimate market={market} odds={odd} />}
                        </span>
                      )}
                    </td>
                    <td className="mk-oact">
                      {canTrade ? (
                        <button
                          type="button"
                          className="ef-btn ef-btn--ghost ef-btn--sm"
                          aria-pressed={active}
                          onClick={() => onTrade(i)}
                        >
                          Trade
                        </button>
                      ) : (
                        <span className="mk-oact-gap" aria-hidden="true" />
                      )}
                      <button
                        type="button"
                        className="ef-btn ef-btn--icon ef-btn--ghost ef-btn--sm"
                        data-more={i}
                        aria-haspopup="menu"
                        aria-expanded={menuFor === i}
                        aria-label={`More for ${market.outcomes[i]}`}
                        onClick={(e) => openMenu(i, e.currentTarget)}
                      >
                        <MoreIcon />
                      </button>
                    </td>
                  </tr>
                  {poolDetailsIndex === i && (
                    <tr className="mk-opool">
                      <td colSpan={4}>
                        <OutcomeActivePanel
                          market={market}
                          outcomeIndex={i}
                          onAddLiquidity={opensLiquidityModal(i) ? () => openLiquidity(i) : undefined}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {menu && menuFor !== null && (
        <div
          ref={menuRef}
          className="ef-menu mk-menu"
          role="menu"
          aria-label={`More for ${market.outcomes[menuFor]}`}
          style={{ top: menu.top, right: menu.right }}
        >
          {menuTokens.map((t) => (
            <a
              key={t}
              className="ef-menu-item"
              role="menuitem"
              href={explorer && `${explorer.url}/token/${market.wrappedTokens[t]}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMenu(null)}
            >
              View {tokensInfo[t]?.symbol ?? "token"} on {explorer?.name ?? "the explorer"} ↗
            </a>
          ))}
          {opensLiquidityModal(menuFor) ? (
            <button
              type="button"
              className="ef-menu-item"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                openLiquidity(menuFor);
              }}
            >
              Add liquidity
            </button>
          ) : (
            <a
              className="ef-menu-item"
              role="menuitem"
              href={getLiquidityUrl(market, menuFor)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMenu(null)}
            >
              Add liquidity ↗
            </a>
          )}
          {market.type === "Generic" && (
            <>
              <button
                type="button"
                className="ef-menu-item"
                role="menuitem"
                aria-expanded={poolDetailsIndex === menuFor}
                aria-controls={poolDetailsIndex === menuFor ? getOutcomeActivePanelId(menuFor) : undefined}
                onClick={() => {
                  setPoolDetailsIndex(poolDetailsIndex === menuFor ? null : menuFor);
                  setMenu(null);
                }}
              >
                {poolDetailsIndex === menuFor ? "Hide pool details" : "Pool details"}
              </button>
              <Link
                to={`/create-market?parentMarket=${market.id}&parentOutcome=${encodeURIComponent(market.outcomes[menuFor])}`}
                className="ef-menu-item"
                role="menuitem"
              >
                New conditional market
              </Link>
            </>
          )}
        </div>
      )}

      <Modal
        title={inAppLiquidity ? "Liquidity" : "Add Liquidity"}
        content={
          inAppLiquidity ? (
            <div className="space-y-8" id={LIQUIDITY_FORM_ID}>
              {liquidityPools.length > 0 &&
                (marketSupportsSwaprLiquidity(market) ? (
                  <Alert type="info" title="Swapr">
                    Add liquidity to the Swapr pool below. Your positions and farming rewards are listed at the bottom.
                  </Alert>
                ) : (
                  <Alert type="info" title="Uniswap V4">
                    Add liquidity to the V4 pool below. Other pools are listed at the bottom.
                  </Alert>
                ))}
              <AddLiquidityAdapter
                key={liquidityIndex}
                market={market}
                outcomeIndex={liquidityIndex}
                closeModal={closeModal}
                hideReturnButton={liquidityPools.length > 0}
                fallback={<AddLiquidityFallback />}
              />
              {liquidityPools.length > 0 && liquidityInfo}
            </div>
          ) : (
            liquidityInfo
          )
        }
      />
    </div>
  );
}
