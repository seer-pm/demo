/**
 * Concentrated liquidity on Swapr (Algebra v1) pools on Gnosis. Algebra positions follow the
 * Uniswap V3 liquidity math, so amounts come from the v3 SDK. The SDK only needs a fee tier to know
 * which ticks are usable: the 1-tick tier accepts every tick, and the fee plays no part in the amounts.
 * The caller snaps the ticks to the pool's own spacing, which the pool enforces on mint.
 */
import type { Execution } from "@seer-pm/sdk";
import { Percent, Token } from "@uniswap/sdk-core";
import { FeeAmount, Pool, Position } from "@uniswap/v3-sdk";
import type { Config } from "@wagmi/core";
import { getBlockNumber, readContracts } from "@wagmi/core";
import type { Address } from "viem";
import { encodeFunctionData, erc20Abi } from "viem";
import { V4_LIQUIDITY_SLIPPAGE_BPS } from "./order-book";
import {
  SWAPR_FARMING_CENTER_ADDRESS,
  SWAPR_POSITION_MANAGER_ADDRESS,
  swaprFarmingCenterAbi,
  swaprPositionManagerAbi,
} from "./swapr-config";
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

/** A Swapr PositionManager NFT position in one outcome pool. */
export type SwaprPosition = {
  tokenId: bigint;
  tickLower: number;
  tickUpper: number;
  liquidity: bigint;
  /** Set when the FarmingCenter holds the NFT for the owner (who holds its receipt); null when in the wallet. */
  deposit: { numberOfFarms: number; inLimitFarming: boolean } | null;
};

const MAX_UINT128 = (1n << 128n) - 1n;

/**
 * The positions in the `token0`/`token1` pool that `owner` holds: the NFTs in its wallet, plus the
 * ones it deposited in the FarmingCenter, found through the center's receipt NFTs it holds. Custody is
 * read on-chain, all at one block, so a position withdrawn, burned or moved between the reads cannot
 * hide or mislabel the others. Positions with no liquidity left are skipped.
 */
export async function readSwaprPositions(
  config: Config,
  { chainId, owner, token0, token1 }: { chainId: number; owner: Address; token0: Address; token1: Address },
): Promise<SwaprPosition[]> {
  // Uncached: a reread right after a transaction has to see the block that includes it.
  const blockNumber = await getBlockNumber(config, { chainId, cacheTime: 0 });
  const [walletBalance, receiptBalance] = await readContracts(config, {
    allowFailure: false,
    blockNumber,
    contracts: [
      {
        address: SWAPR_POSITION_MANAGER_ADDRESS,
        abi: swaprPositionManagerAbi,
        functionName: "balanceOf",
        args: [owner],
        chainId,
      },
      {
        address: SWAPR_FARMING_CENTER_ADDRESS,
        abi: swaprFarmingCenterAbi,
        functionName: "balanceOf",
        args: [owner],
        chainId,
      },
    ],
  });
  // Both contracts are ERC721Enumerable, so one `tokenOfOwnerByIndex` fragment reads either.
  const enumerate = (address: Address, count: bigint) =>
    readContracts(config, {
      allowFailure: false,
      blockNumber,
      contracts: Array.from({ length: Number(count) }, (_, index) => ({
        address,
        abi: swaprPositionManagerAbi,
        functionName: "tokenOfOwnerByIndex" as const,
        args: [owner, BigInt(index)] as const,
        chainId,
      })),
    });
  const [owned, receipts] = await Promise.all([
    enumerate(SWAPR_POSITION_MANAGER_ADDRESS, walletBalance),
    enumerate(SWAPR_FARMING_CENTER_ADDRESS, receiptBalance),
  ]);
  const deposited = (
    await readContracts(config, {
      allowFailure: false,
      blockNumber,
      contracts: receipts.map((receipt) => ({
        address: SWAPR_FARMING_CENTER_ADDRESS,
        abi: swaprFarmingCenterAbi,
        functionName: "l2Nfts" as const,
        args: [receipt] as const,
        chainId,
      })),
    })
  ).map(([, , tokenId]) => tokenId);
  const depositDetails = await readContracts(config, {
    allowFailure: false,
    blockNumber,
    contracts: deposited.map((tokenId) => ({
      address: SWAPR_FARMING_CENTER_ADDRESS,
      abi: swaprFarmingCenterAbi,
      functionName: "deposits" as const,
      args: [tokenId] as const,
      chainId,
    })),
  });
  const held: { tokenId: bigint; deposit: SwaprPosition["deposit"] }[] = [
    ...owned.map((tokenId) => ({ tokenId, deposit: null })),
    ...deposited.map((tokenId, index) => {
      const [, numberOfFarms, inLimitFarming] = depositDetails[index];
      return { tokenId, deposit: { numberOfFarms, inLimitFarming } };
    }),
  ];
  const details = await readContracts(config, {
    allowFailure: false,
    blockNumber,
    contracts: held.map(({ tokenId }) => ({
      address: SWAPR_POSITION_MANAGER_ADDRESS,
      abi: swaprPositionManagerAbi,
      functionName: "positions" as const,
      args: [tokenId] as const,
      chainId,
    })),
  });

  return held.flatMap(({ tokenId, deposit }, index) => {
    const [, , positionToken0, positionToken1, tickLower, tickUpper, liquidity] = details[index];
    const samePool =
      positionToken0.toLowerCase() === token0.toLowerCase() && positionToken1.toLowerCase() === token1.toLowerCase();
    return samePool && liquidity > 0n ? [{ tokenId, tickLower, tickUpper, liquidity, deposit }] : [];
  });
}

type SwaprPositionContext = {
  chainId: number;
  token0: Address;
  token1: Address;
  sqrtPriceX96: bigint;
  token0Decimals?: number;
  token1Decimals?: number;
};

function toSdkSwaprPosition(position: SwaprPosition, liquidity: bigint, context: SwaprPositionContext): Position {
  return new Position({
    pool: createSwaprPoolInstance(context),
    liquidity: liquidity.toString(),
    tickLower: position.tickLower,
    tickUpper: position.tickUpper,
  });
}

/** Token amounts currently backing the position at the given pool price, fees excluded. */
export function computeSwaprPositionHeld(position: SwaprPosition, context: SwaprPositionContext) {
  const sdkPosition = toSdkSwaprPosition(position, position.liquidity, context);
  return {
    amount0: BigInt(sdkPosition.amount0.quotient.toString()),
    amount1: BigInt(sdkPosition.amount1.quotient.toString()),
  };
}

/**
 * PositionManager `multicall` that removes `percentageBps / 10_000` of the position's liquidity and
 * collects it to `recipient` with every uncollected fee, burning the NFT when removing everything.
 * The minimums allow `slippageBps` of price movement from `sqrtPriceX96`. Must be sent by the NFT owner.
 */
export function buildRemoveSwaprPositionExecution({
  position,
  percentageBps,
  recipient,
  slippageBps = V4_LIQUIDITY_SLIPPAGE_BPS,
  ...context
}: SwaprPositionContext & {
  position: SwaprPosition;
  percentageBps: number;
  recipient: Address;
  slippageBps?: number;
}): Execution {
  if (percentageBps <= 0 || percentageBps > 10_000) {
    throw new Error("percentageBps must be in (0, 10000]");
  }
  const full = percentageBps === 10_000;
  const liquidity = full ? position.liquidity : (position.liquidity * BigInt(percentageBps)) / 10_000n;
  const min = toSdkSwaprPosition(position, liquidity, context).burnAmountsWithSlippage(
    new Percent(slippageBps, 10_000),
  );
  const { tokenId } = position;

  const calls = [
    encodeFunctionData({
      abi: swaprPositionManagerAbi,
      functionName: "decreaseLiquidity",
      args: [
        {
          tokenId,
          liquidity,
          amount0Min: BigInt(min.amount0.toString()),
          amount1Min: BigInt(min.amount1.toString()),
          deadline: BigInt(Math.floor(Date.now() / 1000) + 1200),
        },
      ],
    }),
    encodeFunctionData({
      abi: swaprPositionManagerAbi,
      functionName: "collect",
      args: [{ tokenId, recipient, amount0Max: MAX_UINT128, amount1Max: MAX_UINT128 }],
    }),
    ...(full ? [encodeFunctionData({ abi: swaprPositionManagerAbi, functionName: "burn", args: [tokenId] })] : []),
  ];

  return {
    to: SWAPR_POSITION_MANAGER_ADDRESS,
    value: 0n,
    data: encodeFunctionData({ abi: swaprPositionManagerAbi, functionName: "multicall", args: [calls] }),
    chainId: context.chainId,
  };
}

/**
 * `collect` of every uncollected fee of the position, sent by the wallet that owns it: to the
 * PositionManager when the NFT is in that wallet, to the FarmingCenter (same call) when deposited.
 */
export function buildCollectSwaprFeesExecution({
  chainId,
  tokenId,
  recipient,
  deposited,
}: { chainId: number; tokenId: bigint; recipient: Address; deposited: boolean }): Execution {
  return {
    to: deposited ? SWAPR_FARMING_CENTER_ADDRESS : SWAPR_POSITION_MANAGER_ADDRESS,
    value: 0n,
    data: encodeFunctionData({
      abi: swaprPositionManagerAbi,
      functionName: "collect",
      args: [{ tokenId, recipient, amount0Max: MAX_UINT128, amount1Max: MAX_UINT128 }],
    }),
    chainId,
  };
}
