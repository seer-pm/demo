import { pickPoolForVolume } from "@/hooks/liquidity/pickPoolForVolume";
import { useTicksData } from "@/hooks/liquidity/useTicksData";
import { displayNumber, isTwoStringsEqual } from "@/lib/utils";
import { useTokenInfo } from "@seer-pm/react";
import { type Market, tickToPrice } from "@seer-pm/sdk";
import type { TradeSummary } from "./SwapTokensMarket";
import { Loading, SidePicker, SummaryRow } from "./components/TradeFields";

/** The proposal's answer without the token it pairs with: "Yes" for the outcome "Yes-GNO". */
export function getFutarchyAnswer(market: Market, outcomeIndex: number): string {
  return market.outcomes[outcomeIndex].split(/[-_]/)[0];
}

/** More or less than the company token's price if the answer wins: buying or selling it for the currency. */
export function FutarchySides({
  market,
  outcomeIndex,
  swapType,
  onChange,
}: {
  market: Market;
  outcomeIndex: number;
  swapType: "buy" | "sell";
  onChange: (swapType: "buy" | "sell") => void;
}) {
  const { data: company } = useTokenInfo(market.collateralToken1, market.chainId);
  const { data: currency } = useTokenInfo(market.collateralToken2, market.chainId);
  const { data: ticksByPool, isLoading } = useTicksData(market, outcomeIndex);
  const poolInfo = ticksByPool && pickPoolForVolume(ticksByPool)?.poolInfo;
  const price =
    poolInfo &&
    Number(
      tickToPrice(poolInfo.tick, 18, true)[
        isTwoStringsEqual(poolInfo.token0, market.wrappedTokens[outcomeIndex]) ? 0 : 1
      ],
    );
  const sub = isLoading ? (
    <Loading />
  ) : price ? (
    `${price.toLocaleString("en-US", { maximumSignificantDigits: 5 })} ${currency?.symbol ?? ""}`
  ) : (
    "No price yet"
  );
  const name = company?.symbol ?? "The company token";
  return (
    <div className="mk-tfield">
      <div className="mk-tfield-l">
        <span>{name} will be worth</span>
      </div>
      <SidePicker
        label={`${name} will be worth`}
        value={swapType === "buy" ? "up" : "down"}
        onChange={(side) => onChange(side === "up" ? "buy" : "sell")}
        up={{ label: "More than", price: sub }}
        down={{ label: "Less than", price: sub }}
      />
    </div>
  );
}

/**
 * Both tokens of the trade belong to one answer, so they are worthless if another one wins. What was put in
 * then comes back only through the tokens of the winning answer that were minted along with them.
 */
export function FutarchySummary({
  market,
  outcomeIndex,
  summary,
}: { market: Market; outcomeIndex: number; summary: TradeSummary }) {
  const { data: company } = useTokenInfo(market.collateralToken1, market.chainId);
  const { data: currency } = useTokenInfo(market.collateralToken2, market.chainId);
  const answer = getFutarchyAnswer(market, outcomeIndex);
  const shares = `${displayNumber(summary.shares, 4)} ${company?.symbol ?? ""}`;
  const paid = `${displayNumber(summary.collateral, 4)} ${currency?.symbol ?? ""}`;
  const isBuy = summary.swapType === "buy";
  return (
    <>
      <SummaryRow label={`If ${answer} wins`} isLoading={summary.isLoading}>
        {summary.hasQuote ? (isBuy ? shares : paid) : "—"}
      </SummaryRow>
      <SummaryRow label="If it does not">These tokens pay nothing</SummaryRow>
      <p className="mk-tnote">
        You gain if {company?.symbol ?? "the company token"} ends up worth {isBuy ? "more" : "less"} than your price. If{" "}
        {answer} does not win, only the other answer's tokens pay: keep the ones you minted to get back what you put in.
      </p>
    </>
  );
}
