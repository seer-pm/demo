import { type TokenTransfer, type V4Legs, liquidityPoolTxKey, v4LegKey } from "@seer-pm/sdk";
import type { SupportedChain } from "@seer-pm/sdk/chains";
import { getMarketAllPoolsPairs } from "@seer-pm/sdk/market-pools";
import type { Market } from "@seer-pm/sdk/market-types";
import type { Address } from "viem";
import { base, mainnet, optimism } from "viem/chains";
import { getAllLiquidityEvents } from "./airdropCalculation/getLiquidityBalances";
import { paginateById } from "./dexLiquidityPositions";
import { getUniswapV4SubgraphSdk } from "./goldskyClient";

/** `V4_POOL_MANAGER_ADDRESS` in `@seer-pm/order-book`, which the functions don't bundle. */
export const V4_POOL_MANAGER_ADDRESS: Partial<Record<number, Address>> = {
  [mainnet.id]: "0x000000000004444c5dc75cB358380D2e3dE08A90",
  [optimism.id]: "0x9a13f98cb987694c9f086b1f5eb990eea8264ec3",
  [base.id]: "0x498581ff718922c3f8e6a244956af099b2652b2b",
};

/** `V4_POSITION_MANAGER_ADDRESS` in `@seer-pm/order-book`, which the functions don't bundle. */
export const V4_POSITION_MANAGER_ADDRESS: Partial<Record<number, Address>> = {
  [mainnet.id]: "0xbd216513d74c8cf14cf4747e6aaa6420ff64ee9e",
  [optimism.id]: "0x3c3ea4b57a46241e54610e5f022e5c45859a1017",
  [base.id]: "0x7c5f5a4bbd8fd63184577525326123b519429bdc",
};

/**
 * `(transaction, pool)` keys for every liquidity mint or burn on this market's pools at or after
 * `sinceTimestamp`.
 *
 * What the activity feed needs this for: a wallet moving outcome tokens to a pool has either sold
 * them or deposited them as liquidity, and the ERC20 transfers look identical either way. The
 * counter-leg would settle it, but the Seer indexer only records primary collateral moving with one
 * of its own routers, so an AMM trade's cash side never reaches `tokens_transfers`.
 *
 * Mints and burns rather than the swaps, even though swaps are the larger and simpler set to ask
 * for. Asking which transactions were *not* trades fails safe: a liquidity event this misses leaves
 * a deposit reading as the trade it already reads as, where a swap it missed would have turned a
 * real trade into a deposit. That margin is worth having, because the v3 subgraphs behind Optimism,
 * Base and mainnet key an event on `<txHash>#<pool.txCount>` and so lose one whenever two pools of a
 * transaction sit at the same count, which a route across a market's outcome pools does routinely.
 *
 * Keyed per pool, not per transaction, so a deposit is not relabelled by a trade on another of the
 * market's pools in the same transaction.
 */
export async function fetchMarketLiquidityPoolTxKeys(market: Market, sinceTimestamp: number): Promise<Set<string>> {
  const pairs = getMarketAllPoolsPairs(market);
  const keys = new Set<string>();
  if (pairs.length === 0) return keys;

  const events = await getAllLiquidityEvents(
    market.chainId as SupportedChain,
    pairs.map(({ token0, token1 }) => ({ tokenId: token0, collateralToken: token1 })),
    undefined,
    sinceTimestamp,
  );

  for (const event of events) {
    // Mint and burn ids are `<txHash>#<index>`; the crawl does not select `transaction` separately.
    const transactionHash = event.id.split("#")[0];
    if (!transactionHash || !event.pool?.id) continue;
    keys.add(liquidityPoolTxKey(transactionHash, event.pool.id));
  }
  return keys;
}

/**
 * What the Uniswap V4 legs among `transfers` did, for `reconstructSplitMergeRedeemFromTransfers`.
 * Undefined when none of them touches the chain's PoolManager.
 */
export async function fetchV4Legs(chainId: SupportedChain, transfers: TokenTransfer[]): Promise<V4Legs | undefined> {
  const poolManager = V4_POOL_MANAGER_ADDRESS[chainId];
  const sdk = getUniswapV4SubgraphSdk(chainId);
  if (!poolManager || !sdk) return undefined;

  const poolManagerLc = poolManager.toLowerCase();
  const transactions = [
    ...new Set(
      transfers
        .filter(({ from, to }) => from.toLowerCase() === poolManagerLc || to.toLowerCase() === poolManagerLc)
        .map((transfer) => transfer.tx_hash.toLowerCase()),
    ),
  ];
  if (transactions.length === 0) return undefined;

  const swapLegs = new Set<string>();
  const liquidityLegs = new Set<string>();
  await Promise.all([
    paginateById(
      async (idGt) => (await sdk.GetV4SwapsByTransactions({ transactions, idGt })).swaps,
      (swaps) => {
        for (const { transaction, token0, token1, amount0, amount1 } of swaps) {
          // The subgraph signs swap amounts from the pool's side: positive is paid into it.
          swapLegs.add(v4LegKey(transaction.id, token0.id, Number(amount0) > 0 ? "in" : "out"));
          swapLegs.add(v4LegKey(transaction.id, token1.id, Number(amount1) > 0 ? "in" : "out"));
        }
      },
    ),
    paginateById(
      async (idGt) => (await sdk.GetV4ModifyLiquiditiesByTransactions({ transactions, idGt })).modifyLiquidities,
      (modifications) => {
        for (const { transaction, token0, token1, amount, sender, pool } of modifications) {
          // The LimitOrderHook moves its own pools' liquidity to place, cancel and fill orders.
          if (sender?.toLowerCase() === pool.hooks.toLowerCase()) continue;
          // A zero amount collects fees, which come out like a withdrawal.
          const direction = BigInt(amount) > 0n ? "in" : "out";
          liquidityLegs.add(v4LegKey(transaction.id, token0.id, direction));
          liquidityLegs.add(v4LegKey(transaction.id, token1.id, direction));
        }
      },
    ),
  ]);

  // A leg that both a swap and a position change could explain reads as the trade.
  const legTypes = new Map<string, "swap" | "liquidity">();
  for (const key of liquidityLegs) legTypes.set(key, "liquidity");
  for (const key of swapLegs) legTypes.set(key, "swap");
  return { poolManager, legTypes };
}
