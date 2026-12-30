import { useBuyToPrice } from "@/hooks/trade/useBuyToPrice";
import { useCollateralUsd } from "@/hooks/trade/useCollateralUsd";
import { useTargetDraft } from "@/hooks/useTradeFormDraft";
import { displayNumber } from "@/lib/utils";
import { useMarketOdds, useTokenBalance } from "@seer-pm/react";
import { type Market, type Token, getFillToEstimateCollateral, isOdd } from "@seer-pm/sdk";
import { useAccount } from "wagmi";
import { BuyToPriceOrder } from "./BuyToPriceOrder";
import { Loading, RangeField, SpendField, SummaryRow } from "./components/TradeFields";

/** Moves a yes/no market toward the user's chance: buys Yes up to it, or No up to what is left of 100%. */
export function SwapTokensOdds({
  market,
  yes,
  no,
  fixedCollateral,
}: { market: Market; yes: number; no: number; fixedCollateral: Token | undefined }) {
  const { address: account } = useAccount();
  const collateral = getFillToEstimateCollateral(market, fixedCollateral);
  const { data: odds = [], isLoading: isLoadingOdds } = useMarketOdds(market, true);
  const { data: balance, isFetching: isFetchingBalance } = useTokenBalance(account, collateral.address, market.chainId);
  const usdPerToken = useCollateralUsd(collateral, market.chainId);
  const { value, setValue, budget, setBudget, clearDraft } = useTargetDraft(market, market.wrappedTokens[yes]);

  const [yesOdd, noOdd] = [odds[yes], odds[no]];
  const chance = isOdd(yesOdd) ? yesOdd : isOdd(noOdd) ? 100 - noOdd : undefined;
  const marketChance = chance === undefined ? undefined : Math.round(chance);
  const target = value ?? Math.min(99, Math.max(1, marketChance ?? 50));
  const isSame = value === undefined || target === marketChance;
  const buysYes = marketChance === undefined || target > marketChance;
  const side = buysYes ? "Yes" : "No";
  const targetPrice = (buysYes ? target : 100 - target) / 100;

  const order = useBuyToPrice({
    market,
    outcomeIndex: buysYes ? yes : no,
    targetPrice: isSame ? undefined : targetPrice,
    budget,
    collateral,
    onTraded: clearDraft,
  });

  const renderPlan = () => {
    if (isLoadingOdds || order.isLoadingPool) return <Loading width={180} />;
    if (isSame) return <p>That is what the market says now, so there is nothing to trade.</p>;
    if (!order.pool) return <p>{side} has no pool with liquidity yet, so there is nothing to buy from.</p>;
    if (order.costToTarget <= 0) {
      return (
        <p>
          {side} already costs more than {targetPrice.toFixed(2)} {collateral.symbol}, so buying it does not move the
          market toward your number.
        </p>
      );
    }
    return (
      <>
        <p>
          You think Yes is {buysYes ? "more" : "less"} likely
          {marketChance !== undefined && ` than the market's ${marketChance}%`}. Seer buys {side} until its price
          reaches {targetPrice.toFixed(2)} {collateral.symbol}, then stops.
        </p>
        <SummaryRow label="Reaching it takes about">
          {displayNumber(order.costToTarget)} {collateral.symbol}
        </SummaryRow>
        {order.spend && (
          <>
            <SummaryRow label="Seer spends">
              {displayNumber(Number(order.spend))} {collateral.symbol}
            </SummaryRow>
            <SummaryRow label="You get about" isLoading={order.isQuoting}>
              {displayNumber(order.shares)} {side}
            </SummaryRow>
            {(order.isQuoting || order.priceAfter !== undefined) && (
              <SummaryRow label="Chance of Yes after" isLoading={order.isQuoting}>
                {((buysYes ? order.priceAfter! : 1 - order.priceAfter!) * 100).toFixed(1)}%
              </SummaryRow>
            )}
          </>
        )}
        <p className="mk-tnote">
          It goes as one market order sized to stop there. The amount above is the most you will spend.
        </p>
      </>
    );
  };

  return (
    <div className="mk-tw-form">
      <RangeField
        label="What do you think the chance of Yes is?"
        inputLabel="Your chance of Yes, in percent"
        aside={
          isLoadingOdds ? <Loading width={44} /> : `Market ${marketChance === undefined ? "—" : `${marketChance}%`}`
        }
        min={1}
        max={99}
        step={1}
        value={target}
        onChange={setValue}
        unit="%"
      />
      <SpendField
        amount={budget}
        onChange={setBudget}
        token={collateral}
        balance={balance ?? 0n}
        isFetchingBalance={isFetchingBalance}
        usdPerToken={usdPerToken}
      />
      <div className="mk-tquote">{renderPlan()}</div>
      <BuyToPriceOrder {...{ order, collateral, budget, target, balance }} />
    </div>
  );
}
