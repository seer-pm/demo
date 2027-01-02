import { PillTabs } from "@/components/PillTabs";
import { Spinner } from "@/components/Spinner";
import { useMarketHolders } from "@/hooks/useMarketHolders";
import { marketSupportsOrderBook } from "@seer-pm/order-book";
import { Market } from "@seer-pm/sdk";
import { useState } from "react";
import { clientOnly } from "vike-react/clientOnly";
import { Outcomes } from "../Outcomes";
import Activity from "./Activity";
import { RelatedMarkets } from "./RelatedMarkets";
import TopHolders from "./TopHolders";

const Comments = clientOnly(() => import("./Comments"));
const OpenOrders = clientOnly(() => import("../OpenOrders/OpenOrders"));

function OpenOrdersFallback() {
  return (
    <output className="flex flex-col" aria-busy="true" aria-label="Loading orders">
      <div className="shimmer-container w-full h-[200px]" />
    </output>
  );
}

function CommentsFallback() {
  return (
    <output className="flex w-full justify-center p-8" aria-busy="true" aria-label="Loading comments">
      <Spinner />
    </output>
  );
}

type Tab = "outcomes" | "activity" | "holders" | "related" | "comments" | "orders";

export default function MarketTabs({
  market,
  activeOutcomes,
  onOutcomeChange,
  onTrade,
}: {
  market: Market;
  activeOutcomes: number[];
  onOutcomeChange: (i: number, openDrawer: boolean) => void;
  onTrade: (i: number) => void;
}) {
  // Prefetch holders + activity data while user is on other tabs to avoid Netlify cold start on first request
  useMarketHolders(market);

  const [relatedMarketsCount, setRelatedMarketsCount] = useState(0);
  const showOpenOrders = marketSupportsOrderBook(market);
  const [tab, setTab] = useState<Tab>("outcomes");
  const panel = (t: Tab) => ({ role: "tabpanel", id: `mk-p-${t}`, "aria-labelledby": `mk-t-${t}`, tabIndex: 0 });
  const option = (value: Tab, label: string) => ({ value, label, id: `mk-t-${value}`, controls: `mk-p-${value}` });

  return (
    <>
      <PillTabs
        label="Market details"
        className="ef-tabs mk-tabs"
        value={tab}
        onChange={setTab}
        options={[
          option("outcomes", "Outcomes"),
          option("activity", "Activity"),
          option("holders", "Top holders"),
          option("related", relatedMarketsCount > 0 ? `Related (${relatedMarketsCount})` : "Related"),
          option("comments", "Comments"),
          ...(showOpenOrders ? [option("orders", "Your orders")] : []),
        ]}
      />
      {/* Outcomes stays mounted: it picks the outcome the trade panel opens on, and keeps the pick across tabs */}
      <div className="mk-panel" {...panel("outcomes")} hidden={tab !== "outcomes"}>
        <Outcomes
          market={market}
          images={market.images?.outcomes}
          activeOutcomes={activeOutcomes}
          onOutcomeChange={onOutcomeChange}
          onTrade={onTrade}
        />
      </div>
      {tab === "activity" && (
        <div className="mk-panel" {...panel("activity")}>
          <Activity market={market} />
        </div>
      )}
      {tab === "holders" && (
        <div className="mk-panel" {...panel("holders")}>
          <TopHolders market={market} />
        </div>
      )}
      {tab === "related" && (
        <div className="mk-panel" {...panel("related")}>
          <RelatedMarkets market={market} setRelatedMarketsCount={setRelatedMarketsCount} />
        </div>
      )}
      {tab === "comments" && (
        <div className="mk-panel mk-comments" {...panel("comments")}>
          <Comments market={market} fallback={<CommentsFallback />} />
        </div>
      )}
      {tab === "orders" && showOpenOrders && (
        <div className="mk-panel" {...panel("orders")}>
          <OpenOrders market={market} fallback={<OpenOrdersFallback />} />
        </div>
      )}
    </>
  );
}
