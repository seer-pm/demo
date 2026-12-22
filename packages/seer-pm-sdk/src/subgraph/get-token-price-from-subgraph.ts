import type { Address } from "viem";
import { OrderDirection, Pool_OrderBy, getSdk as getSwaprSdk } from "../../generated/subgraph/swapr";
import { getSdk as getUniswapSdk } from "../../generated/subgraph/uniswap";
import type { Token } from "../collateral";
import { sqrtPriceX96ToPrice } from "../liquidity-utils";
import { getToken0Token1 } from "../market-pools";
import { swaprGraphQLClient, uniswapGraphQLClient } from "./app-subgraph";
import { getV4PoolsStateFromSubgraph } from "./get-market-pools-from-subgraph";
import { CHAIN_IDS } from "./subgraph-endpoints";

/**
 * The outcome's price in the collateral from the deepest pool of the pair: the V3 (Swapr on Gnosis) pool,
 * or the LimitOrderHook's V4 pool when that one is deeper. A V4 pool counts only with liquidity, since an
 * empty one's price is the one it was opened at. NaN when neither prices the pair.
 */
export async function getTokenPriceFromSubgraph(
  wrappedAddress: Address,
  collateralToken: Token,
  chainId: number,
): Promise<number> {
  const pair = getToken0Token1(wrappedAddress, collateralToken.address);
  const [v3Pool, [v4Pool]] = await Promise.all([
    getV3PoolFromSubgraph(wrappedAddress, collateralToken, chainId),
    getV4PoolsStateFromSubgraph([pair], chainId).then((pools) =>
      pools.filter((pool) => pool.liquidity > 0n && pool.sqrtPrice),
    ),
  ]);
  const pool = v4Pool && (!v3Pool || v4Pool.liquidity > v3Pool.liquidity) ? v4Pool : v3Pool;
  if (!pool?.sqrtPrice) {
    return Number.NaN;
  }
  // Full precision: the default form rounds to four decimals, which turns a cheap outcome into a 0 that
  // reads as a valid price and skips the swap-quote fallback.
  const [price0, price1] = sqrtPriceX96ToPrice(pool.sqrtPrice, 18, true);
  return wrappedAddress.toLowerCase() === pair.token0.toLowerCase() ? Number(price0) : Number(price1);
}

/** The pair's deepest V3 (Swapr on Gnosis) pool, null when it has none or the request fails */
async function getV3PoolFromSubgraph(
  wrappedAddress: Address,
  collateralToken: Token,
  chainId: number,
): Promise<{ liquidity: bigint; sqrtPrice: bigint | null } | null> {
  const subgraphClient =
    chainId === CHAIN_IDS.gnosis ? swaprGraphQLClient(chainId, "algebra") : uniswapGraphQLClient(chainId);

  if (!subgraphClient) {
    return null;
  }

  try {
    const graphQLSdk = chainId === CHAIN_IDS.gnosis ? getSwaprSdk(subgraphClient) : getUniswapSdk(subgraphClient);
    const { pools } = await graphQLSdk.GetPools({
      where: {
        ...getToken0Token1(wrappedAddress, collateralToken.address),
      },
      // biome-ignore lint/suspicious/noExplicitAny: generated enum cast
      orderBy: Pool_OrderBy.Liquidity as any,
      // biome-ignore lint/suspicious/noExplicitAny: generated enum cast
      orderDirection: OrderDirection.Desc as any,
      first: 1,
    });
    const pool = pools[0];
    if (!pool) {
      return null;
    }
    return { liquidity: BigInt(pool.liquidity), sqrtPrice: pool.sqrtPrice == null ? null : BigInt(pool.sqrtPrice) };
  } catch (e) {
    console.error(e);
    return null;
  }
}
