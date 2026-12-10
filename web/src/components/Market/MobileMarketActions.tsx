import { PillTabs } from "@/components/PillTabs";
import { Market } from "@seer-pm/sdk";
import React, { useMemo, useEffect, useState } from "react";
import { Address } from "viem";
import { TOKEN_ACTION_TABS, TokenAction, TokenActionForm } from "./ConditionalTokenActions";

interface MobileMarketActionsProps {
  account?: Address;
  market: Market;
  swapWidget: React.ReactNode;
  onTabsChange?: (tabs: React.ReactNode) => void;
  drawerOpen: boolean;
}

export function MobileMarketActions({
  account,
  market,
  swapWidget,
  onTabsChange,
  drawerOpen,
}: MobileMarketActionsProps) {
  const [activeTab, setActiveTab] = useState<"trade" | TokenAction>("trade");
  const prevDrawerOpenRef = React.useRef<boolean | undefined>(drawerOpen);

  // Reset to "trade" tab whenever drawer opens
  useEffect(() => {
    if (drawerOpen && prevDrawerOpenRef.current === false) {
      // Drawer just opened (transitioned from closed to open)
      setActiveTab("trade");
    }
    prevDrawerOpenRef.current = drawerOpen;
  }, [drawerOpen]);

  const tabs = useMemo(
    () => (
      <PillTabs
        options={[{ value: "trade" as const, label: "Trade" }, ...TOKEN_ACTION_TABS]}
        value={activeTab}
        onChange={setActiveTab}
        label="Trade or manage outcome tokens"
        className="if-trade-side"
      />
    ),
    [activeTab],
  );

  useEffect(() => {
    if (onTabsChange) {
      onTabsChange(tabs);
    }
  }, [tabs, onTabsChange]);

  if (activeTab === "trade") {
    return swapWidget;
  }
  return (
    <section className="if-trade mk-trade" aria-label={TOKEN_ACTION_TABS.find((t) => t.value === activeTab)?.label}>
      <TokenActionForm action={activeTab} account={account} market={market} />
    </section>
  );
}
