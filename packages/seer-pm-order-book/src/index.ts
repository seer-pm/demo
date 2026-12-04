/**
 * @seer-pm/order-book – Uniswap-free config + URLs for Seer prediction markets.
 * For V4 ops that depend on @uniswap/* (limit orders, mint, pool instances), use `@seer-pm/order-book/v4`.
 */
export * from "./order-book-config";
export * from "./swapr-config";
export { getLiquidityUrl, getV4PoolExplorerUrl } from "./explorer-urls";
