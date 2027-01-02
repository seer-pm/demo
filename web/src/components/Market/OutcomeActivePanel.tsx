import MarketChart from "@/components/Market/MarketChart/MarketChart";
import PoolTab from "@/components/Market/PoolDetails/PoolTab";
import { PillTabs } from "@/components/PillTabs";
import { Market, MarketTypes, getMarketType } from "@seer-pm/sdk";
import { useEffect, useRef, useState } from "react";
import { getOutcomeActivePanelId } from "./outcomePanelId";

type ActiveTab = "liquidity" | "chart";

export function OutcomeActivePanel({
  market,
  outcomeIndex,
  onAddLiquidity,
}: {
  market: Market;
  outcomeIndex: number;
  onAddLiquidity?: () => void;
}) {
  const isScalar = getMarketType(market) === MarketTypes.SCALAR;
  const [activeTab, setActiveTab] = useState<ActiveTab>("liquidity");
  const contentRef = useRef<HTMLDivElement>(null);
  const [maxHeight, setMaxHeight] = useState(0);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;

    const syncHeight = () => setMaxHeight(el.scrollHeight);
    syncHeight();

    const observer = new ResizeObserver(syncHeight);
    observer.observe(el);

    const frame = requestAnimationFrame(() => setIsOpen(true));

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return (
    <div
      id={getOutcomeActivePanelId(outcomeIndex)}
      className="overflow-hidden transition-[max-height,opacity] duration-300 ease-in-out bg-surface-2"
      style={{
        maxHeight: isOpen ? maxHeight : 0,
        opacity: isOpen ? 1 : 0,
      }}
    >
      <div ref={contentRef}>
        {!isScalar && (
          <PillTabs
            label="Pool details"
            className="ef-tabs mx-4 mt-3"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: "liquidity", label: "Liquidity" },
              { value: "chart", label: "Chart" },
            ]}
          />
        )}
        <div className="p-4">
          {/* No inner max-height scroll here: the order book scrolls on its own, and a second scroll
              area around it left three nested scrollers on phones. */}
          {activeTab === "liquidity" || isScalar ? (
            <PoolTab market={market} outcomeIndex={outcomeIndex} onAddLiquidity={onAddLiquidity} />
          ) : (
            <MarketChart market={market} outcomeIndex={outcomeIndex} embedded />
          )}
        </div>
      </div>
    </div>
  );
}
