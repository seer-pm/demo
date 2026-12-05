/**
 * Concentrated liquidity on Swapr (Algebra v1) pools on Gnosis. Algebra positions follow the
 * Uniswap V3 liquidity math, so amounts come from the v3 SDK. The SDK only needs a fee tier to know
 * which ticks are usable: the 1-tick tier accepts every tick, and the fee plays no part in the amounts.
 * The caller snaps the ticks to the pool's own spacing, which the pool enforces on mint.
 */
import type { Execution } from "@seer-pm/sdk";
import { Percent, Token } from "@uniswap/sdk-core";
import { FeeAmount, Pool, Position } from "@uniswap/v3-sdk";
import type { Address } from "viem";
import { encodeFunctionData, erc20Abi } from "viem";
import { V4_LIQUIDITY_SLIPPAGE_BPS } from "./order-book";
import { SWAPR_POSITION_MANAGER_ADDRESS, swaprPositionManagerAbi } from "./swapr-config";
import { getTickAtSqrtRatio } from "./tick-helpers";

export * from "./swapr-config";

type SwaprPositionParams = {
  chainId: number;
  token0: Address;
  token1: Address;
  sqrtPriceX96: bigint;
  tickLower: number;
  tickUpper: number;
  token0Decimals?: number;
  token1Decimals?: number;
};

function createSwaprPoolInstance({
  chainId,
  token0,
  token1,
  sqrtPriceX96,
  token0Decimals = 18,
  token1Decimals = 18,
}: Omit<SwaprPositionParams, "tickLower" | "tickUpper">): Pool {
  return new Pool(
    new Token(chainId, token0, token0Decimals),
    new Token(chainId, token1, token1Decimals),
    FeeAmount.LOWEST,
    sqrtPriceX96.toString(),
    "0",
    getTickAtSqrtRatio(sqrtPriceX96),
  );
}

/** The other token amount for a deposit of `amount0` or `amount1` at the pool price. */
export function computeSwaprPositionAmounts({
  amount0,
  amount1,
  ...params
}: SwaprPositionParams & { amount0?: bigint; amount1?: bigint }): { amount0: bigint; amount1: bigint } {
  const pool = createSwaprPoolInstance(params);
  const { tickLower, tickUpper } = params;

  let position: Position;
  if (amount0 !== undefined && amount0 > 0n) {
    position = Position.fromAmount0({
      pool,
      tickLower,
      tickUpper,
      amount0: amount0.toString(),
      useFullPrecision: true,
    });
  } else if (amount1 !== undefined && amount1 > 0n) {
    position = Position.fromAmount1({ pool, tickLower, tickUpper, amount1: amount1.toString() });
  } else {
    throw new Error("At least one token amount must be greater than zero");
  }

  return {
    amount0: BigInt(position.mintAmounts.amount0.toString()),
    amount1: BigInt(position.mintAmounts.amount1.toString()),
  };
}

/** A quote the mint cannot protect; raised before anything is sent, so there is nothing to requote. */
export class LiquidityRangeTooNarrowError extends Error {
  constructor() {
    super("This price range is too narrow to protect the deposit against price moves. Widen the range.");
    this.name = "LiquidityRangeTooNarrowError";
  }
}

export type SwaprMintParams = SwaprPositionParams & {
  amount0: bigint;
  amount1: bigint;
  recipient: Address;
  slippageBps?: number;
};

/**
 * Amounts for the PositionManager `mint`. It pulls at most the desired amounts, so those are what to
 * approve; the minimums let the price move by `slippageBps` before the mint reverts.
 */
export function getSwaprMintAmounts({
  amount0,
  amount1,
  slippageBps = V4_LIQUIDITY_SLIPPAGE_BPS,
  ...params
}: Omit<SwaprMintParams, "recipient">) {
  const position = Position.fromAmounts({
    pool: createSwaprPoolInstance(params),
    tickLower: params.tickLower,
    tickUpper: params.tickUpper,
    amount0: amount0.toString(),
    amount1: amount1.toString(),
    useFullPrecision: true,
  });
  const desired = position.mintAmounts;
  const min = position.mintAmountsWithSlippage(new Percent(slippageBps, 10_000));
  const amounts = {
    amount0Desired: BigInt(desired.amount0.toString()),
    amount1Desired: BigInt(desired.amount1.toString()),
    amount0Min: BigInt(min.amount0.toString()),
    amount1Min: BigInt(min.amount1.toString()),
  };
  // For a two-sided deposit the minimums are the only price protection the mint has. When a
  // slippage-sized move would carry a narrow range out of the current price, one minimum is 0 and the
  // price could move freely before the mint, so such a deposit is refused rather than sent unprotected.
  // A single-sided deposit needs no such bound: if the price moves into the range, the missing token
  // makes the liquidity 0 and the mint reverts.
  if (
    amounts.amount0Desired > 0n &&
    amounts.amount1Desired > 0n &&
    (amounts.amount0Min === 0n || amounts.amount1Min === 0n)
  ) {
    throw new LiquidityRangeTooNarrowError();
  }
  return amounts;
}

export type AddSwaprLiquidityStep = { execution: Execution; title: string };

/**
 * Every call needed to add liquidity, in order: ERC-20 approvals the PositionManager is missing, then
 * one PositionManager `multicall` that creates and initializes the pool when it does not exist yet and
 * mints the position. Send them as one EIP-7702 batch or one by one.
 */
export function buildAddSwaprLiquiditySteps({
  approvals,
  initializePool,
  mint,
}: {
  approvals: { token: Address; amount: bigint; needsApproval: boolean }[];
  initializePool: boolean;
  mint: SwaprMintParams;
}): AddSwaprLiquidityStep[] {
  const { chainId, token0, token1, tickLower, tickUpper, sqrtPriceX96, recipient } = mint;
  const steps: AddSwaprLiquidityStep[] = [];

  for (const { token, amount, needsApproval } of approvals) {
    if (amount === 0n || !needsApproval) continue;
    steps.push({
      execution: {
        to: token,
        value: 0n,
        data: encodeFunctionData({
          abi: erc20Abi,
          functionName: "approve",
          args: [SWAPR_POSITION_MANAGER_ADDRESS, amount],
        }),
        chainId,
      },
      title: "Approving token...",
    });
  }

  const amounts = getSwaprMintAmounts(mint);
  const calls = [
    ...(initializePool
      ? [
          encodeFunctionData({
            abi: swaprPositionManagerAbi,
            functionName: "createAndInitializePoolIfNecessary",
            args: [token0, token1, sqrtPriceX96],
          }),
        ]
      : []),
    encodeFunctionData({
      abi: swaprPositionManagerAbi,
      functionName: "mint",
      args: [
        {
          token0,
          token1,
          tickLower,
          tickUpper,
          ...amounts,
          recipient,
          deadline: BigInt(Math.floor(Date.now() / 1000) + 1200),
        },
      ],
    }),
  ];

  steps.push({
    execution: {
      to: SWAPR_POSITION_MANAGER_ADDRESS,
      value: 0n,
      data: encodeFunctionData({ abi: swaprPositionManagerAbi, functionName: "multicall", args: [calls] }),
      chainId,
    },
    title: initializePool ? "Creating pool and adding liquidity..." : "Adding liquidity...",
  });

  return steps;
}
