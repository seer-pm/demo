import { useMarket } from "@seer-pm/react";
import type { Market } from "@seer-pm/sdk";

/** What a conditional market depends on: the answer its parent market has to get. */
export function MarketCondition({ market }: { market: Market }) {
  const { data: parent } = useMarket(market.parentMarket.id, market.chainId);
  const outcome = parent?.outcomes[Number(market.parentOutcome)];
  if (!parent || !outcome) return null;
  return (
    <p className="mk-cond" title={`If the answer to "${parent.marketName}" is ${outcome}`}>
      If <b>{outcome}</b>: {parent.marketName}
    </p>
  );
}
