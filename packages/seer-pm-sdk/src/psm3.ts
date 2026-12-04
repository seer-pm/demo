import type { Address, PublicClient } from "viem";
import { encodeFunctionData, erc20Abi, formatUnits } from "viem";
import { readContract } from "viem/actions";
import { base, optimism } from "viem/chains";
import { TOKENS_BY_CHAIN, getActiveCollateralProfile } from "./collateral";
import type { Execution } from "./execution";
import { PSM3_ABI, PSM3_REFERRAL_CODE } from "./psm3-abi";
import { isTwoStringsEqual } from "./quote-utils";
import type { Token } from "./tokens";

/** PSM3 contract for sUSDS <-> USDC/USDS on Optimism and Base */
export const PSM3_ADDRESS: Partial<Record<number, Address>> = {
  [optimism.id]: "0xe0F9978b907853F354d79188A3dEfbD41978af62",
  [base.id]: "0x1601843c5E9bC251A3272907010AFa41Fa18347E",
};

export { PSM3_ABI, PSM3_REFERRAL_CODE };

export function getPsm3Address(chainId: number): Address {
  const address = PSM3_ADDRESS[chainId];
  if (!address) {
    throw new Error(`PSM3 not available on chain ${chainId}`);
  }
  return address;
}

export function isPsm3SwapToken(chainId: number, tokenAddress: Address): boolean {
  const swapTokens = getActiveCollateralProfile(chainId).swap;
  if (!swapTokens?.length) {
    return false;
  }
  return swapTokens.some((token) => isTwoStringsEqual(token.address, tokenAddress));
}

export function applySlippageToleranceDown(amount: bigint, maxSlippagePercent: string): bigint {
  const bps = BigInt(Math.round(Number(maxSlippagePercent) * 100));
  return (amount * (10000n - bps)) / 10000n;
}

export function applySlippageToleranceUp(amount: bigint, maxSlippagePercent: string): bigint {
  const bps = BigInt(Math.round(Number(maxSlippagePercent) * 100));
  return (amount * (10000n + bps)) / 10000n;
}

export async function previewPsm3SwapExactIn(
  client: PublicClient,
  chainId: number,
  assetIn: Address,
  assetOut: Address,
  amountIn: bigint,
): Promise<bigint> {
  return readContract(client, {
    address: getPsm3Address(chainId),
    abi: PSM3_ABI,
    functionName: "previewSwapExactIn",
    args: [assetIn, assetOut, amountIn],
  });
}

export async function previewPsm3SwapExactOut(
  client: PublicClient,
  chainId: number,
  assetIn: Address,
  assetOut: Address,
  amountOut: bigint,
): Promise<bigint> {
  return readContract(client, {
    address: getPsm3Address(chainId),
    abi: PSM3_ABI,
    functionName: "previewSwapExactOut",
    args: [assetIn, assetOut, amountOut],
  });
}

const PSM3_USDC: Partial<Record<number, Address>> = {
  [optimism.id]: TOKENS_BY_CHAIN[optimism.id].USDC,
  [base.id]: TOKENS_BY_CHAIN[base.id].USDC,
};

/**
 * Amount of `assetOut` the PSM3 can pay out right now. The preview functions only apply the exchange
 * rate, so a swap above this amount gets a valid quote and then reverts with "SafeERC20/transfer-failed".
 */
export async function fetchPsm3AvailableLiquidity(
  client: PublicClient,
  chainId: number,
  assetOut: Address,
): Promise<bigint> {
  const psm3Address = getPsm3Address(chainId);
  // The PSM3 pays USDC from its `pocket`, which can be another contract, and the other assets from itself.
  const holder = isTwoStringsEqual(assetOut, PSM3_USDC[chainId])
    ? await readContract(client, { address: psm3Address, abi: PSM3_ABI, functionName: "pocket" })
    : psm3Address;
  return readContract(client, {
    address: assetOut,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [holder],
  });
}

/**
 * Largest `assetIn` amount whose output fits in `availableOut`. The reverse preview rounds down, so
 * swapping the result does not ask for more than `availableOut`.
 */
export async function fetchPsm3MaxAmountIn(
  client: PublicClient,
  chainId: number,
  assetIn: Address,
  assetOut: Address,
  availableOut: bigint,
): Promise<bigint> {
  if (availableOut === 0n) {
    return 0n;
  }
  return previewPsm3SwapExactIn(client, chainId, assetOut, assetIn, availableOut);
}

export type Psm3LiquidityErrorParams = {
  assetInSymbol: string;
  assetOutSymbol: string;
  /** Largest amount that can be swapped right now, expressed in `limitToken`. */
  limit: bigint;
  limitToken: Pick<Token, "symbol" | "decimals">;
};

const LIMIT_DISPLAY_DECIMALS = 4;

/** Truncates instead of rounding, so that the amount shown can actually be swapped. */
function formatLimit(limit: bigint, decimals: number): string {
  const unit = 10n ** BigInt(Math.max(decimals - LIMIT_DISPLAY_DECIMALS, 0));
  return formatUnits(limit - (limit % unit), decimals);
}

export function getPsm3LiquidityErrorMessage(params: Psm3LiquidityErrorParams): string {
  const limit = formatLimit(params.limit, params.limitToken.decimals);
  return `Not enough ${params.assetOutSymbol} liquidity to swap from ${params.assetInSymbol}. Current limit: ${limit} ${params.limitToken.symbol}.`;
}

export class Psm3InsufficientLiquidityError extends Error {
  constructor(params: Psm3LiquidityErrorParams) {
    super(getPsm3LiquidityErrorMessage(params));
    this.name = "Psm3InsufficientLiquidityError";
  }
}

export type BuildPsm3SwapParams = {
  chainId: number;
  assetIn: Address;
  assetOut: Address;
  receiver: Address;
};

export type BuildPsm3SwapExactInParams = BuildPsm3SwapParams & {
  amountIn: bigint;
  minAmountOut: bigint;
};

export type BuildPsm3SwapExactOutParams = BuildPsm3SwapParams & {
  amountOut: bigint;
  maxAmountIn: bigint;
};

export function buildPsm3SwapExactInExecution(params: BuildPsm3SwapExactInParams): Execution {
  const psm3Address = getPsm3Address(params.chainId);
  return {
    to: psm3Address,
    value: 0n,
    data: encodeFunctionData({
      abi: PSM3_ABI,
      functionName: "swapExactIn",
      args: [
        params.assetIn,
        params.assetOut,
        params.amountIn,
        params.minAmountOut,
        params.receiver,
        PSM3_REFERRAL_CODE,
      ],
    }),
    chainId: params.chainId,
  };
}

export function buildPsm3SwapExactOutExecution(params: BuildPsm3SwapExactOutParams): Execution {
  const psm3Address = getPsm3Address(params.chainId);
  return {
    to: psm3Address,
    value: 0n,
    data: encodeFunctionData({
      abi: PSM3_ABI,
      functionName: "swapExactOut",
      args: [
        params.assetIn,
        params.assetOut,
        params.amountOut,
        params.maxAmountIn,
        params.receiver,
        PSM3_REFERRAL_CODE,
      ],
    }),
    chainId: params.chainId,
  };
}

export function buildPsm3SwapExecution(
  leg: {
    tradeType: "exactIn" | "exactOut";
    assetIn: Address;
    assetOut: Address;
    amountIn: bigint;
    amountOut: bigint;
    limitAmount: bigint;
  },
  chainId: number,
  receiver: Address,
): Execution {
  if (leg.tradeType === "exactIn") {
    return buildPsm3SwapExactInExecution({
      chainId,
      assetIn: leg.assetIn,
      assetOut: leg.assetOut,
      amountIn: leg.amountIn,
      minAmountOut: leg.limitAmount,
      receiver,
    });
  }
  return buildPsm3SwapExactOutExecution({
    chainId,
    assetIn: leg.assetIn,
    assetOut: leg.assetOut,
    amountOut: leg.amountOut,
    maxAmountIn: leg.limitAmount,
    receiver,
  });
}
