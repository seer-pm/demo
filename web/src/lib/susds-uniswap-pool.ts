/**
 * USDC <-> sUSDS on Optimism through a Uniswap v3 pool.
 *
 * Spark drained its Optimism PSM3 on 2026-11-23, so the only direct swap there is a small pool funded by Seer.
 * Two things follow, and everything below exists because of them:
 * - The pool may not exist yet, or hold nothing. That is a normal state ("not available yet"), not an error.
 * - An order bigger than one side of the pool gets a *partial* quote, not a failure: the quoter returns whatever was
 *   left to pay out (and reverts when nothing was left). So every quote is compared with the full sUSDS rate and
 *   refused when the gap is too wide.
 */
import { SKY_MAINNET_TOKENS, TOKENS_BY_CHAIN, getPsm3Address } from "@seer-pm/sdk";
import type { Execution, Token } from "@seer-pm/sdk";
import {
  type Address,
  type PublicClient,
  decodeFunctionResult,
  encodeFunctionData,
  erc20Abi,
  formatUnits,
  isAddressEqual,
  multicall3Abi,
  parseAbi,
  parseUnits,
  zeroAddress,
} from "viem";
import { base, optimism } from "viem/chains";

export const UNISWAP_V3_FACTORY: Address = "0x1F98431c8aD98523631AE4a59f267346ea31F984";
export const UNISWAP_V3_QUOTER_V2: Address = "0x61fFE014bA17989E743c5F6cB21bF9697530B21e";
export const UNISWAP_V3_SWAP_ROUTER_02: Address = "0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45";
/** 0.05% fee tier. */
export const SUSDS_POOL_FEE = 500;

/** token0 of the pool. */
export const OPTIMISM_USDC: Token = {
  address: TOKENS_BY_CHAIN[optimism.id].USDC,
  chainId: optimism.id,
  symbol: "USDC",
  decimals: 6,
};
/** token1 of the pool. */
export const OPTIMISM_SUSDS: Token = {
  address: TOKENS_BY_CHAIN[optimism.id].sUSDS,
  chainId: optimism.id,
  symbol: "sUSDS",
  decimals: 18,
};

const BPS = 10_000n;
/** Widest gap between a quote and the full sUSDS rate, pool fee included, before the order is refused. */
export const MAX_RATE_GAP_BPS = 100n; // 1%
/** The minimum received sits this far under the quote. */
export const MIN_RECEIVED_BPS = 20n; // 0.2%
/**
 * Price past which quotes and swaps stop, measured from the full rate. It is wider than `MAX_RATE_GAP_BPS` on
 * purpose: that one judges an order. This one only stops the pool from walking its whole, empty price range when one
 * side runs out, which is slow enough for an RPC to refuse the call.
 */
const PRICE_LIMIT_BPS = 500n; // 5%
/** A side of the pool that can pay out less than this, in dollars, is treated as empty. */
const MIN_USEFUL_USD = 1n;

const WAD = 10n ** 18n;
/** USDC has 6 decimals, sUSDS and the rate 18. */
const USDC_TO_WAD = 10n ** 12n;

const FACTORY_ABI = parseAbi(["function getPool(address, address, uint24) view returns (address)"]);
const POOL_ABI = parseAbi([
  "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16, uint16, uint16, uint8, bool)",
]);
// Declared `view` so it can be read: the quoter simulates the swap and reverts it.
export const QUOTER_V2_ABI = parseAbi([
  "struct QuoteParams { address tokenIn; address tokenOut; uint256 amountIn; uint24 fee; uint160 sqrtPriceLimitX96; }",
  "function quoteExactInputSingle(QuoteParams params) view returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)",
]);
export const SWAP_ROUTER_02_ABI = parseAbi([
  "struct SwapParams { address tokenIn; address tokenOut; uint24 fee; address recipient; uint256 amountIn; uint256 amountOutMinimum; uint160 sqrtPriceLimitX96; }",
  "function exactInputSingle(SwapParams params) payable returns (uint256 amountOut)",
]);
const VAULT_ABI = parseAbi(["function convertToAssets(uint256 shares) view returns (uint256)"]);
const PSM3_PREVIEW_ABI = parseAbi([
  "function previewSwapExactIn(address assetIn, address assetOut, uint256 amountIn) view returns (uint256)",
]);

export type SwapDirection = "buySUSDS" | "sellSUSDS";

/** What "You pay" and "You will get" are in each direction. */
export function getSwapTokens(direction: SwapDirection): { tokenIn: Token; tokenOut: Token } {
  return direction === "buySUSDS"
    ? { tokenIn: OPTIMISM_USDC, tokenOut: OPTIMISM_SUSDS }
    : { tokenIn: OPTIMISM_SUSDS, tokenOut: OPTIMISM_USDC };
}

export function getSwapDirection(tokenIn: Address): SwapDirection {
  return isAddressEqual(tokenIn, OPTIMISM_USDC.address) ? "buySUSDS" : "sellSUSDS";
}

/**
 * Dollars per sUSDS, 18 decimals. Read from the savings vault on Ethereum, which sets the rate, or from Base's PSM3
 * when Ethereum does not answer. Never from Optimism: Spark stopped looking after the rate feed there.
 */
export async function fetchFullSusdsRate(mainnetClient: PublicClient, baseClient: PublicClient): Promise<bigint> {
  const rate = await mainnetClient
    .readContract({
      address: SKY_MAINNET_TOKENS.sUSDS.address,
      abi: VAULT_ABI,
      functionName: "convertToAssets",
      args: [WAD],
    })
    .catch(() =>
      baseClient.readContract({
        address: getPsm3Address(base.id),
        abi: PSM3_PREVIEW_ABI,
        functionName: "previewSwapExactIn",
        args: [TOKENS_BY_CHAIN[base.id].sUSDS, TOKENS_BY_CHAIN[base.id].USDS, WAD],
      }),
    );
  // sUSDS only ever gains value from 1 dollar, so less than that is a bad read.
  if (rate < WAD) {
    throw new Error("Unexpected sUSDS rate");
  }
  return rate;
}

/** What `amountIn` is worth in the other token at the full rate, with no fee and no price impact. */
export function getFullRateOut(direction: SwapDirection, amountIn: bigint, rate: bigint): bigint {
  return direction === "buySUSDS" ? (amountIn * USDC_TO_WAD * WAD) / rate : (amountIn * rate) / WAD / USDC_TO_WAD;
}

/** How far `amountOut` is under the full rate, in basis points. Negative when it is better than the full rate. */
export function getRateGapBps(direction: SwapDirection, amountIn: bigint, amountOut: bigint, rate: bigint): number {
  const full = getFullRateOut(direction, amountIn, rate);
  if (full === 0n) return 0;
  // Two more digits than a basis point, so small impacts still show.
  return Number(((full - amountOut) * BPS * 100n) / full) / 100;
}

/** Whether `amountOut` is close enough to the full rate to be offered. Exact, with no rounding to basis points. */
export function isNearFullRate(direction: SwapDirection, amountIn: bigint, amountOut: bigint, rate: bigint): boolean {
  return amountOut > 0n && amountOut * BPS >= getFullRateOut(direction, amountIn, rate) * (BPS - MAX_RATE_GAP_BPS);
}

export function getMinReceived(amountOut: bigint): bigint {
  return (amountOut * (BPS - MIN_RECEIVED_BPS)) / BPS;
}

function bigintSqrt(value: bigint): bigint {
  if (value < 2n) return value;
  let x = 1n << BigInt(Math.ceil(value.toString(2).length / 2));
  while (true) {
    const next = (x + value / x) >> 1n;
    if (next >= x) return x;
    x = next;
  }
}

/** `sqrtPriceX96` of the pool (sUSDS per USDC, in raw units) when it trades at `rate`, moved by `bps`. */
export function getSqrtPriceAtRate(rate: bigint, bps = 0n): bigint {
  return bigintSqrt(((WAD * USDC_TO_WAD * (BPS + bps)) << 192n) / (rate * BPS));
}

/** Buying sUSDS lowers the pool's sUSDS-per-USDC price, selling it raises the price. */
export function getPriceLimit(direction: SwapDirection, rate: bigint): bigint {
  return getSqrtPriceAtRate(rate, direction === "buySUSDS" ? -PRICE_LIMIT_BPS : PRICE_LIMIT_BPS);
}

/** Whether the pool still trades on the right side of the price limit. Past it, the pool rejects the swap outright. */
function isWithinPriceLimit(direction: SwapDirection, sqrtPriceX96: bigint, rate: bigint): boolean {
  const limit = getPriceLimit(direction, rate);
  return direction === "buySUSDS" ? sqrtPriceX96 > limit : sqrtPriceX96 < limit;
}

/**
 * What the pool pays for each input, or 0 when it cannot take the whole input. A quote that ends on the price limit
 * was filled only in part, and the quoter reverts when the pool has nothing to pay at all. Calling Multicall3 directly
 * keeps that revert apart from a failed request, which throws.
 */
async function fetchAmountsOut(
  client: PublicClient,
  direction: SwapDirection,
  amountsIn: bigint[],
  rate: bigint,
): Promise<bigint[]> {
  const { tokenIn, tokenOut } = getSwapTokens(direction);
  const sqrtPriceLimitX96 = getPriceLimit(direction, rate);
  const quoter = { abi: QUOTER_V2_ABI, functionName: "quoteExactInputSingle" } as const;
  const results = await client.readContract({
    address: optimism.contracts.multicall3.address,
    abi: multicall3Abi,
    functionName: "aggregate3",
    args: [
      amountsIn.map((amountIn) => ({
        target: UNISWAP_V3_QUOTER_V2,
        allowFailure: true,
        callData: encodeFunctionData({
          ...quoter,
          args: [
            {
              tokenIn: tokenIn.address,
              tokenOut: tokenOut.address,
              amountIn,
              fee: SUSDS_POOL_FEE,
              sqrtPriceLimitX96,
            },
          ],
        }),
      })),
    ],
  });
  return results.map(({ success, returnData }) => {
    if (!success) return 0n;
    const [amountOut, sqrtPriceX96After] = decodeFunctionResult({ ...quoter, data: returnData });
    return sqrtPriceX96After === sqrtPriceLimitX96 ? 0n : amountOut;
  });
}

const SEARCH_POINTS = 20n;
const SEARCH_ROUNDS = 3;

type PoolReserves = { sqrtPriceX96: bigint; usdc: bigint; susds: bigint };

/** The pool's price and token balances, or undefined while it does not exist (or has no starting price). */
async function fetchPoolReserves(client: PublicClient): Promise<PoolReserves | undefined> {
  // Any failed read throws, so that an RPC outage never looks like a missing pool.
  const pool = await client.readContract({
    address: UNISWAP_V3_FACTORY,
    abi: FACTORY_ABI,
    functionName: "getPool",
    args: [OPTIMISM_USDC.address, OPTIMISM_SUSDS.address, SUSDS_POOL_FEE],
  });
  if (pool === zeroAddress) return undefined;

  const [slot0, usdc, susds] = await client.multicall({
    allowFailure: false,
    contracts: [
      { address: pool, abi: POOL_ABI, functionName: "slot0" },
      { address: OPTIMISM_USDC.address, abi: erc20Abi, functionName: "balanceOf", args: [pool] },
      { address: OPTIMISM_SUSDS.address, abi: erc20Abi, functionName: "balanceOf", args: [pool] },
    ],
  });
  const sqrtPriceX96 = slot0[0];
  return sqrtPriceX96 === 0n ? undefined : { sqrtPriceX96, usdc, susds };
}

/**
 * Largest input the pool takes in full and near the full rate, rounded down to cents so it can be shown and typed as is.
 * 0 when the pool has nothing useful to pay out in this direction.
 */
async function findMaxAmountIn(
  client: PublicClient,
  direction: SwapDirection,
  rate: bigint,
  reserves: PoolReserves,
): Promise<bigint> {
  if (!isWithinPriceLimit(direction, reserves.sqrtPriceX96, rate)) return 0n;

  const { tokenIn } = getSwapTokens(direction);
  const opposite = direction === "buySUSDS" ? "sellSUSDS" : "buySUSDS";
  const balanceOut = direction === "buySUSDS" ? reserves.susds : reserves.usdc;
  // The pool cannot pay more than it holds, so past this input the quote is always too far under the full rate.
  let high = (getFullRateOut(opposite, balanceOut, rate) * BPS) / (BPS - MAX_RATE_GAP_BPS) + 1n;
  let low = 0n;

  // The average price only gets worse as the order grows, so the good inputs are all below the bad ones.
  for (let round = 0; round < SEARCH_ROUNDS && high - low > SEARCH_POINTS; round++) {
    const start = low;
    const step = (high - low) / SEARCH_POINTS;
    const amounts = Array.from({ length: Number(SEARCH_POINTS) }, (_, i) => start + step * BigInt(i + 1));
    const amountsOut = await fetchAmountsOut(client, direction, amounts, rate);
    const firstBad = amountsOut.findIndex((amountOut, i) => !isNearFullRate(direction, amounts[i], amountOut, rate));
    if (firstBad === -1) {
      low = amounts[amounts.length - 1];
      break;
    }
    high = amounts[firstBad];
    low = firstBad === 0 ? start : amounts[firstBad - 1];
  }

  const cent = 10n ** BigInt(tokenIn.decimals - 2);
  const rounded = low - (low % cent);
  const usdcValue = direction === "buySUSDS" ? rounded : getFullRateOut("sellSUSDS", rounded, rate);
  return usdcValue < parseUnits(String(MIN_USEFUL_USD), OPTIMISM_USDC.decimals) ? 0n : rounded;
}

export type SusdsPoolStatus =
  /** The pool does not exist, or neither side of it can pay anything out. */
  | { available: false }
  /** Largest input per direction right now; 0 when only the other direction works. */
  | { available: true; maxAmountIn: Record<SwapDirection, bigint> };

export async function fetchSusdsPoolStatus(client: PublicClient, rate: bigint): Promise<SusdsPoolStatus> {
  const reserves = await fetchPoolReserves(client);
  if (!reserves) return { available: false };

  const [buySUSDS, sellSUSDS] = await Promise.all([
    findMaxAmountIn(client, "buySUSDS", rate, reserves),
    findMaxAmountIn(client, "sellSUSDS", rate, reserves),
  ]);
  return buySUSDS === 0n && sellSUSDS === 0n
    ? { available: false }
    : { available: true, maxAmountIn: { buySUSDS, sellSUSDS } };
}

export type SusdsPoolQuote = { direction: SwapDirection; amountIn: bigint } & (
  | {
      type: "ok";
      amountOut: bigint;
      minAmountOut: bigint;
      /** Gap with the full sUSDS rate in basis points, pool fee included. */
      priceImpactBps: number;
      sqrtPriceLimitX96: bigint;
    }
  /** The pool cannot take the whole order near the full rate. */
  | { type: "tooLarge"; maxAmountIn: bigint }
  /** The order rounds to nothing, or loses too much to rounding. */
  | { type: "tooSmall" }
);

export type SusdsPoolOrder = Extract<SusdsPoolQuote, { type: "ok" }>;

export async function fetchSusdsPoolQuote(
  client: PublicClient,
  direction: SwapDirection,
  amountIn: bigint,
  rate: bigint,
): Promise<SusdsPoolQuote> {
  const reserves = await fetchPoolReserves(client);
  if (!reserves || !isWithinPriceLimit(direction, reserves.sqrtPriceX96, rate)) {
    return { direction, amountIn, type: "tooLarge", maxAmountIn: 0n };
  }

  const [amountOut] = await fetchAmountsOut(client, direction, [amountIn], rate);
  if (isNearFullRate(direction, amountIn, amountOut, rate)) {
    return {
      direction,
      amountIn,
      type: "ok",
      amountOut,
      minAmountOut: getMinReceived(amountOut),
      priceImpactBps: getRateGapBps(direction, amountIn, amountOut, rate),
      sqrtPriceLimitX96: getPriceLimit(direction, rate),
    };
  }

  const maxAmountIn = await findMaxAmountIn(client, direction, rate, reserves);
  return amountIn <= maxAmountIn
    ? { direction, amountIn, type: "tooSmall" }
    : { direction, amountIn, type: "tooLarge", maxAmountIn };
}

/**
 * The swap itself. If others used up the pool by the time it is mined, so that it pays less than `minAmountOut`, the
 * router reverts and nothing is spent.
 */
export function buildSusdsPoolSwapExecution(order: SusdsPoolOrder, receiver: Address): Execution {
  const { tokenIn, tokenOut } = getSwapTokens(order.direction);
  return {
    to: UNISWAP_V3_SWAP_ROUTER_02,
    value: 0n,
    data: encodeFunctionData({
      abi: SWAP_ROUTER_02_ABI,
      functionName: "exactInputSingle",
      args: [
        {
          tokenIn: tokenIn.address,
          tokenOut: tokenOut.address,
          fee: SUSDS_POOL_FEE,
          recipient: receiver,
          amountIn: order.amountIn,
          amountOutMinimum: order.minAmountOut,
          sqrtPriceLimitX96: order.sqrtPriceLimitX96,
        },
      ],
    }),
    chainId: optimism.id,
  };
}

/** Formats an amount with thousands separators and at most `maxDecimals`, rounding down so it is never overstated. */
export function formatTokenAmount(amount: bigint, decimals: number, maxDecimals = 2): string {
  const unit = 10n ** BigInt(Math.max(decimals - maxDecimals, 0));
  const [whole, fraction] = formatUnits(amount - (amount % unit), decimals).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction ? `${grouped}.${fraction.padEnd(2, "0")}` : grouped;
}

export function formatPriceImpact(bps: number): string {
  if (bps <= 0) return "0%";
  return bps < 1 ? "<0.01%" : `${(bps / 100).toFixed(2)}%`;
}
