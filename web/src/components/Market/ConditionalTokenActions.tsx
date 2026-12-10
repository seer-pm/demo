import { PillTabs } from "@/components/PillTabs";
import { ArrowDropDown } from "@/lib/icons";
import { useTokenInfo } from "@seer-pm/react";
import { Market, MarketStatus, getMarketStatus } from "@seer-pm/sdk";
import { useState } from "react";
import { Address } from "viem";
import { MergeForm } from "./MergeForm";
import { RedeemForm } from "./RedeemForm";
import { SplitForm } from "./SplitForm";

interface ConditionalTokenActionsProps {
  account?: Address;
  market: Market;
  outcomeIndex: number;
}

export type TokenAction = "mint" | "merge" | "redeem";

export const TOKEN_ACTION_TABS: { value: TokenAction; label: string }[] = [
  { value: "mint", label: "Mint" },
  { value: "merge", label: "Merge" },
  { value: "redeem", label: "Redeem" },
];

export function TokenActionForm({
  action,
  account,
  market,
}: { action: TokenAction; account?: Address; market: Market }) {
  if (action === "mint") return <SplitForm account={account} market={market} />;
  if (action === "merge") return <MergeForm account={account} market={market} />;
  if (getMarketStatus(market) === MarketStatus.CLOSED) return <RedeemForm account={account} market={market} />;
  return <p className="mk-tnote">Redemptions open once the market resolves.</p>;
}

export function ConditionalTokenActions({ account, market, outcomeIndex }: ConditionalTokenActionsProps) {
  const [activeTab, setActiveTab] = useState<TokenAction>("mint");
  const { data: outcomeToken, isPending } = useTokenInfo(market.wrappedTokens[outcomeIndex], market.chainId);
  const closed = getMarketStatus(market) === MarketStatus.CLOSED;

  const body = (
    <>
      <PillTabs
        options={TOKEN_ACTION_TABS.map((t) => ({ ...t, id: `mk-ctk-${t.value}`, controls: "mk-ctk-panel" }))}
        value={activeTab}
        onChange={setActiveTab}
        label="Outcome token actions"
        className="if-trade-side"
      />
      <div role="tabpanel" id="mk-ctk-panel" aria-labelledby={`mk-ctk-${activeTab}`}>
        <TokenActionForm action={activeTab} account={account} market={market} />
      </div>
    </>
  );

  // A resolved market has nothing left to trade, so redeeming is the panel's main job and stays open
  if (closed) {
    if (isPending) {
      return <div className="shimmer-container w-full h-[400px]"></div>;
    }
    return (
      <section className="if-trade mk-trade" aria-labelledby="mk-ctk-h">
        <div className="if-trade-head">
          <h2 className="if-trade-title" id="mk-ctk-h">
            Mint, merge, redeem
          </h2>
        </div>
        {body}
      </section>
    );
  }
  if (!outcomeToken) {
    return null;
  }

  return (
    <section className="if-trade mk-trade mk-ctk" aria-label="Mint, merge, redeem">
      <details className="if-trade-more">
        <summary>
          More: mint, merge, redeem
          <span className="mk-ctk-chev" aria-hidden="true">
            <ArrowDropDown fill="currentColor" />
          </span>
        </summary>
        <div className="mk-ctk-body">{body}</div>
      </details>
    </section>
  );
}
