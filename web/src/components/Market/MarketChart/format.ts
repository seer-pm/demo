import { Market, MarketTypes, getMarketType, getMarketUnit } from "@seer-pm/sdk";

/**
 * A scalar market charts its estimate in the market's own unit (the one in its name, e.g. "[gwei]"),
 * formatted like the header's Market Estimate. A futarchy market charts one token priced in another, and
 * every other market the price of each outcome in cents of its collateral.
 */
export function formatChartValue(market: Market, value: number, decimalPlaces: number) {
  if (market.type === "Futarchy") return value.toFixed(decimalPlaces);
  if (getMarketType(market) === MarketTypes.SCALAR) {
    const unit = getMarketUnit(market);
    return unit ? `${value.toLocaleString()} ${unit}` : value.toLocaleString();
  }
  return value % 1 === 0 ? `${value}¢` : `${value.toFixed(decimalPlaces)}¢`;
}
