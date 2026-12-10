import type { MarketStatus } from "@seer-pm/sdk/market-types";

/** The app a market belongs to, which sets its mark's shape on the home's chart */
export type MarketsMapApp = "seer" | "futarchy" | "deep" | "opportunity";

/** One market on the home's "Every market on one chart": only what the chart draws and its tooltip reads */
export type MarketsMapPoint = {
  id: string;
  chainId: number;
  /** Market slug for `/markets/<chainId>/<url>`, or "" to use the id */
  url: string;
  name: string;
  status: MarketStatus;
  /** The payout is reported */
  resolved: boolean;
  liquidityUSD: number;
  /** The most its pools ever held, in USD */
  maxLiquidityUSD: number;
  volumeUSD: number;
  /** When answers open, in seconds; 0 when the market has no date */
  opensAt: number;
  /** Creation time in seconds */
  createdAt: number;
  app: MarketsMapApp;
  /** The leading outcome and its price in percent */
  lead: { name: string; odds: number } | null;
};

export type MarketsMap = {
  /** The chart holds markets whose pools ever held at least this much, in USD */
  minMaxLiquidity: number;
  /** Every market Seer holds, by chain id */
  byChain: Record<string, number>;
  markets: MarketsMapPoint[];
};
