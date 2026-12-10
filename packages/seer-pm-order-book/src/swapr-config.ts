import type { Market } from "@seer-pm/sdk";
import { getLiquidityPair } from "@seer-pm/sdk";
import type { Config } from "@wagmi/core";
import { readContract } from "@wagmi/core";
import type { Address } from "viem";
import { parseAbi, zeroAddress } from "viem";
import { gnosis } from "viem/chains";

/**
 * Swapr on Gnosis runs Algebra v1: one pool per token pair with a dynamic fee. A new pool starts at a
 * 60-tick spacing (the V4 order book spacing too), but the factory owner can change it per pool, so
 * an existing pool's spacing is read from the pool.
 */
export const SWAPR_TICK_SPACING = 60;

export const SWAPR_POSITION_MANAGER_ADDRESS = "0x91fd594c46d8b01e62dbdebed2401dde01817834" as Address;
export const SWAPR_FACTORY_ADDRESS = "0xA0864cCA6E114013AB0e27cbd5B6f4c8947da766" as Address;
/** Holds the position NFTs deposited for farming, on behalf of the wallet that deposited them. */
export const SWAPR_FARMING_CENTER_ADDRESS = "0xde51ddf1ae7d5bbd7bf1a0e40aaa1f6c12579106" as Address;

/**
 * The center is itself an ERC721: each deposit mints a receipt NFT (the "L2" token) to the depositor,
 * and whoever holds the receipt controls the deposit. `l2Nfts` maps a receipt to its position;
 * `deposits` gives the position's farm count and limit flag. `collect` lets the receipt holder collect
 * the fees of a deposited position.
 */
export const swaprFarmingCenterAbi = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function tokenOfOwnerByIndex(address owner, uint256 index) view returns (uint256)",
  "function l2Nfts(uint256 l2TokenId) view returns (uint96 nonce, address operator, uint256 tokenId)",
  "function deposits(uint256 tokenId) view returns (uint256 L2TokenId, uint32 numberOfFarms, bool inLimitFarming, address owner)",
  "function collect((uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) returns (uint256 amount0, uint256 amount1)",
]);

export const swaprPositionManagerAbi = parseAbi([
  "function multicall(bytes[] data) payable returns (bytes[] results)",
  "function createAndInitializePoolIfNecessary(address token0, address token1, uint160 sqrtPriceX96) payable returns (address pool)",
  "function mint((address token0, address token1, int24 tickLower, int24 tickUpper, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline) params) payable returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "function decreaseLiquidity((uint256 tokenId, uint128 liquidity, uint256 amount0Min, uint256 amount1Min, uint256 deadline) params) payable returns (uint256 amount0, uint256 amount1)",
  "function collect((uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) payable returns (uint256 amount0, uint256 amount1)",
  "function burn(uint256 tokenId) payable",
  "function positions(uint256 tokenId) view returns (uint96 nonce, address operator, address token0, address token1, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
  "function balanceOf(address owner) view returns (uint256)",
  "function tokenOfOwnerByIndex(address owner, uint256 index) view returns (uint256)",
]);

const algebraFactoryAbi = parseAbi(["function poolByPair(address tokenA, address tokenB) view returns (address)"]);

const algebraPoolAbi = parseAbi([
  "function globalState() view returns (uint160 price, int24 tick, uint16 fee, uint16 timepointIndex, uint8 communityFeeToken0, uint8 communityFeeToken1, bool unlocked)",
  "function liquidity() view returns (uint128)",
  "function tickSpacing() view returns (int24)",
]);

/** In-app Swapr liquidity covers Generic markets, whose outcomes are priced 0 to 1 in collateral. */
export function marketSupportsSwaprLiquidity(market: Market): boolean {
  return market.chainId === gnosis.id && market.type === "Generic";
}

export type SwaprPoolParams = {
  token0: Address;
  token1: Address;
  outcomeToken: Address;
  outcomeIsToken0: boolean;
};

export function getSwaprPoolParams(market: Market, outcomeIndex: number): SwaprPoolParams {
  const { token0, token1 } = getLiquidityPair(market, outcomeIndex);
  const outcomeToken = market.wrappedTokens[outcomeIndex].toLowerCase() as Address;
  return { token0, token1, outcomeToken, outcomeIsToken0: outcomeToken === token0 };
}

export type SwaprPoolState = {
  pool: Address;
  sqrtPriceX96: bigint;
  tick: number;
  liquidity: bigint;
  tickSpacing: number;
};

/** On-chain state of the pair's Algebra pool, or null when the pool does not exist or has no price yet. */
export async function readSwaprPoolState(
  config: Config,
  chainId: number,
  token0: Address,
  token1: Address,
): Promise<SwaprPoolState | null> {
  const pool = await readContract(config, {
    address: SWAPR_FACTORY_ADDRESS,
    abi: algebraFactoryAbi,
    functionName: "poolByPair",
    args: [token0, token1],
    chainId,
  });
  if (pool === zeroAddress) {
    return null;
  }

  const [globalState, liquidity, tickSpacing] = await Promise.all([
    readContract(config, { address: pool, abi: algebraPoolAbi, functionName: "globalState", chainId }),
    readContract(config, { address: pool, abi: algebraPoolAbi, functionName: "liquidity", chainId }),
    readContract(config, { address: pool, abi: algebraPoolAbi, functionName: "tickSpacing", chainId }),
  ]);

  // A deployed pool whose price is still 0 has to be initialized before a mint.
  if (globalState[0] === 0n) {
    return null;
  }

  return { pool, sqrtPriceX96: globalState[0], tick: globalState[1], liquidity, tickSpacing: Number(tickSpacing) };
}
