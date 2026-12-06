import { SWAPR_CONFIG } from "@/lib/config";
import { queryClient } from "@/lib/query-client";
import { toastifySendCallsTx, toastifyTx } from "@/lib/toastify";
import { config } from "@/wagmi";
import { PoolDeposit, PoolIncentive, PoolInfo } from "@seer-pm/react";
import type { SupportedChain } from "@seer-pm/sdk";
import type { Execution } from "@seer-pm/sdk";
import { useMutation } from "@tanstack/react-query";
import { sendTransaction } from "@wagmi/core";
import { Address, TransactionReceipt, encodeFunctionData, zeroAddress } from "viem";

interface FarmingProps {
  farmingCenter: Address;
  rewardToken: Address;
  bonusRewardToken: Address;
  pool: Address;
  startTime: bigint;
  endTime: bigint;
  tokenId: bigint;
  chainId: SupportedChain;
}

interface EnterFarmingProps extends FarmingProps {}

export interface ExitFarmingProps extends FarmingProps {
  account: Address;
}

interface DepositNftProps {
  nonFungiblePositionManager: Address;
  farmingCenter: Address;
  account: Address;
  tokenId: bigint;
  chainId: SupportedChain;
}

export interface WithdrawNftProps {
  farmingCenter: Address;
  account: Address;
  tokenId: bigint;
  chainId: SupportedChain;
}

const FARMING_CENTER_ABI = [
  {
    inputs: [
      {
        components: [
          {
            internalType: "contract IERC20Minimal",
            name: "rewardToken",
            type: "address",
          },
          {
            internalType: "contract IERC20Minimal",
            name: "bonusRewardToken",
            type: "address",
          },
          {
            internalType: "contract IAlgebraPool",
            name: "pool",
            type: "address",
          },
          {
            internalType: "uint256",
            name: "startTime",
            type: "uint256",
          },
          {
            internalType: "uint256",
            name: "endTime",
            type: "uint256",
          },
        ],
        internalType: "struct IIncentiveKey.IncentiveKey",
        name: "key",
        type: "tuple",
      },
      {
        internalType: "uint256",
        name: "tokenId",
        type: "uint256",
      },
      {
        internalType: "uint256",
        name: "tokensLocked",
        type: "uint256",
      },
      {
        internalType: "bool",
        name: "isLimit",
        type: "bool",
      },
    ],
    name: "enterFarming",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
  {
    inputs: [
      {
        components: [
          {
            internalType: "contract IERC20Minimal",
            name: "rewardToken",
            type: "address",
          },
          {
            internalType: "contract IERC20Minimal",
            name: "bonusRewardToken",
            type: "address",
          },
          {
            internalType: "contract IAlgebraPool",
            name: "pool",
            type: "address",
          },
          {
            internalType: "uint256",
            name: "startTime",
            type: "uint256",
          },
          {
            internalType: "uint256",
            name: "endTime",
            type: "uint256",
          },
        ],
        internalType: "struct IIncentiveKey.IncentiveKey",
        name: "key",
        type: "tuple",
      },
      {
        internalType: "uint256",
        name: "tokenId",
        type: "uint256",
      },
      {
        internalType: "bool",
        name: "isLimit",
        type: "bool",
      },
    ],
    name: "exitFarming",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
  {
    inputs: [
      {
        internalType: "uint256",
        name: "tokenId",
        type: "uint256",
      },
      {
        internalType: "address",
        name: "to",
        type: "address",
      },
      {
        internalType: "bytes",
        name: "data",
        type: "bytes",
      },
    ],
    name: "withdrawToken",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
  {
    inputs: [
      {
        internalType: "bytes[]",
        name: "data",
        type: "bytes[]",
      },
    ],
    name: "multicall",
    outputs: [
      {
        internalType: "bytes[]",
        name: "results",
        type: "bytes[]",
      },
    ],
    stateMutability: "payable",
    type: "function",
  },
  {
    inputs: [
      {
        internalType: "contract IERC20Minimal",
        name: "rewardToken",
        type: "address",
      },
      {
        internalType: "address",
        name: "to",
        type: "address",
      },
      {
        internalType: "uint256",
        name: "amountRequestedIncentive",
        type: "uint256",
      },
      {
        internalType: "uint256",
        name: "amountRequestedEternal",
        type: "uint256",
      },
    ],
    name: "claimReward",
    outputs: [
      {
        internalType: "uint256",
        name: "reward",
        type: "uint256",
      },
    ],
    stateMutability: "nonpayable",
    type: "function",
  },
] as const;

const NON_FUNGIBLE_POSITION_MANAGER_ABI = [
  {
    inputs: [
      {
        internalType: "address",
        name: "from",
        type: "address",
      },
      {
        internalType: "address",
        name: "to",
        type: "address",
      },
      {
        internalType: "uint256",
        name: "tokenId",
        type: "uint256",
      },
    ],
    name: "safeTransferFrom",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
] as const;

function getEnterFarmingParams(props: EnterFarmingProps): Execution {
  const incentiveKey = {
    rewardToken: props.rewardToken,
    bonusRewardToken: props.bonusRewardToken,
    pool: props.pool,
    startTime: props.startTime,
    endTime: props.endTime,
  };

  return {
    to: props.farmingCenter,
    value: 0n,
    data: encodeFunctionData({
      abi: FARMING_CENTER_ABI,
      functionName: "enterFarming",
      args: [incentiveKey, props.tokenId, 0n, false],
    }),
    chainId: props.chainId,
  };
}

async function enterFarming(props: EnterFarmingProps): Promise<TransactionReceipt> {
  const result = await toastifyTx(() => sendTransaction(config, getEnterFarmingParams(props)), {
    txSent: { title: "Enter farming..." },
    txSuccess: { title: "Token entered!" },
  });

  if (!result.status) {
    throw result.error;
  }
  //delay to update subgraph
  await new Promise((res) => setTimeout(res, 3000));
  return result.receipt;
}

export function getExitFarmingParams(props: ExitFarmingProps): Execution {
  const incentiveKey = {
    rewardToken: props.rewardToken,
    bonusRewardToken: props.bonusRewardToken,
    pool: props.pool,
    startTime: props.startTime,
    endTime: props.endTime,
  };

  const MAX_ETERNAL_AMOUNT = 0xffffffffffffffffffffffffffffffffn;

  const exitFarmingData = encodeFunctionData({
    abi: FARMING_CENTER_ABI,
    functionName: "exitFarming",
    args: [incentiveKey, props.tokenId, false],
  });

  const claimMainRewardData = encodeFunctionData({
    abi: FARMING_CENTER_ABI,
    functionName: "claimReward",
    args: [props.rewardToken, props.account, 0n, MAX_ETERNAL_AMOUNT],
  });

  // Exiting credits both reward tokens to the account; each one is claimed on its own.
  const claimBonusRewardData =
    props.bonusRewardToken !== zeroAddress && props.bonusRewardToken.toLowerCase() !== props.rewardToken.toLowerCase()
      ? [
          encodeFunctionData({
            abi: FARMING_CENTER_ABI,
            functionName: "claimReward",
            args: [props.bonusRewardToken, props.account, 0n, MAX_ETERNAL_AMOUNT],
          }),
        ]
      : [];

  return {
    to: props.farmingCenter,
    value: 0n,
    data: encodeFunctionData({
      abi: FARMING_CENTER_ABI,
      functionName: "multicall",
      args: [[exitFarmingData, claimMainRewardData, ...claimBonusRewardData]],
    }),
    chainId: props.chainId,
  };
}

async function exitFarming(props: ExitFarmingProps): Promise<TransactionReceipt> {
  const result = await toastifyTx(() => sendTransaction(config, getExitFarmingParams(props)), {
    txSent: { title: "Exit farming and claiming rewards..." },
    txSuccess: { title: "Exited and claimed rewards!" },
  });

  if (!result.status) {
    throw result.error;
  }
  //delay to update subgraph
  await new Promise((res) => setTimeout(res, 3000));
  return result.receipt;
}

function getDepositNftParams(props: DepositNftProps): Execution {
  return {
    to: props.nonFungiblePositionManager,
    value: 0n,
    data: encodeFunctionData({
      abi: NON_FUNGIBLE_POSITION_MANAGER_ABI,
      functionName: "safeTransferFrom",
      args: [props.account, props.farmingCenter, props.tokenId],
    }),
    chainId: props.chainId,
  };
}

async function depositNft(props: DepositNftProps): Promise<TransactionReceipt> {
  const result = await toastifyTx(() => sendTransaction(config, getDepositNftParams(props)), {
    txSent: { title: "Depositing token..." },
    txSuccess: { title: "Token deposited!" },
  });

  if (!result.status) {
    throw result.error;
  }
  //delay to update subgraph
  await new Promise((res) => setTimeout(res, 3000));
  return result.receipt;
}

export function getWithdrawNftParams(props: WithdrawNftProps): Execution {
  return {
    to: props.farmingCenter,
    value: 0n,
    data: encodeFunctionData({
      abi: FARMING_CENTER_ABI,
      functionName: "withdrawToken",
      args: [props.tokenId, props.account, "0x0000000000000000000000000000000000000000000000000000000000000000"],
    }),
    chainId: props.chainId,
  };
}

async function withdrawNft(props: WithdrawNftProps): Promise<TransactionReceipt> {
  const result = await toastifyTx(() => sendTransaction(config, getWithdrawNftParams(props)), {
    txSent: { title: "Withdrawing token..." },
    txSuccess: { title: "Token withdrawn!" },
  });

  if (!result.status) {
    throw result.error;
  }
  //delay to update subgraph
  await new Promise((res) => setTimeout(res, 3000));
  return result.receipt;
}

/**
 * Every read of who holds a position and which farm it is in, including the liquidity modal's. The
 * keys are spelled out because this file renders on the server, and importing them from
 * `useSwaprPositions` would bring `@seer-pm/order-book/v4` (Uniswap SDK) into SSR.
 */
function invalidateFarmingQueries() {
  for (const key of ["usePoolsDeposits", "useSwaprPositions", "useSwaprFarmKeys"]) {
    queryClient.invalidateQueries({ queryKey: [key] });
  }
}

export const useEnterFarming = () => {
  return useMutation({
    mutationFn: enterFarming,
    onSettled: () => {
      invalidateFarmingQueries();
    },
  });
};

export const useExitFarming = () => {
  return useMutation({
    mutationFn: exitFarming,
    onSettled: () => {
      invalidateFarmingQueries();
    },
  });
};

export const useDepositNft = () => {
  return useMutation({
    mutationFn: depositNft,
    onSettled: () => {
      invalidateFarmingQueries();
    },
  });
};

export const useWithdrawNft = () => {
  return useMutation({
    mutationFn: withdrawNft,
    onSettled: () => {
      invalidateFarmingQueries();
    },
  });
};

type FarmAction = {
  text: string;
  calls: Execution[];
  sentTitle: string;
  successTitle: string;
};

function getFarmActions(
  chainId: SupportedChain,
  account: Address,
  deposit: PoolDeposit,
  poolInfo: PoolInfo,
  poolIncentive: PoolIncentive,
  tokenId: string,
  isRewardEnded: boolean,
): FarmAction[] {
  const depositNftProps: DepositNftProps = {
    nonFungiblePositionManager: SWAPR_CONFIG[chainId]?.NON_FUNGIBLE_POSITION_MANAGER!,
    farmingCenter: SWAPR_CONFIG[chainId]?.FARMING_CENTER!,
    account: account,
    tokenId: BigInt(tokenId),
    chainId,
  };

  const enterFarmingProps: EnterFarmingProps = {
    farmingCenter: SWAPR_CONFIG[chainId]?.FARMING_CENTER!,
    rewardToken: poolIncentive.rewardToken,
    bonusRewardToken: poolIncentive.bonusRewardToken,
    pool: poolInfo.id,
    startTime: poolIncentive.startTime,
    endTime: poolIncentive.endTime,
    tokenId: BigInt(tokenId),
    chainId,
  };

  const withdrawNftProps: WithdrawNftProps = {
    farmingCenter: SWAPR_CONFIG[chainId]?.FARMING_CENTER!,
    account,
    tokenId: BigInt(tokenId),
    chainId,
  };

  const exitFarmingProps: ExitFarmingProps = {
    account,
    farmingCenter: SWAPR_CONFIG[chainId]?.FARMING_CENTER!,
    rewardToken: poolIncentive.rewardToken,
    bonusRewardToken: poolIncentive.bonusRewardToken,
    pool: poolInfo.id,
    startTime: poolIncentive.startTime,
    endTime: poolIncentive.endTime,
    tokenId: BigInt(tokenId),
    chainId,
  };

  if (!deposit.onFarmingCenter && !isRewardEnded) {
    return [
      {
        text: "Deposit & Enter Farming",
        calls: [getDepositNftParams(depositNftProps), getEnterFarmingParams(enterFarmingProps)],
        sentTitle: "Depositing and entering farming...",
        successTitle: "Successfully deposited and entered farming!",
      },
    ];
  }

  if (deposit.onFarmingCenter) {
    // withdraw or enter farming
    if (deposit.limitFarming === null && deposit.eternalFarming === null) {
      return [
        {
          text: "Withdraw",
          calls: [getWithdrawNftParams(withdrawNftProps)],
          sentTitle: "Withdrawing NFT...",
          successTitle: "Successfully withdrew NFT!",
        },
        {
          text: "Enter Farming",
          calls: [getEnterFarmingParams(enterFarmingProps)],
          sentTitle: "Entering farming...",
          successTitle: "Successfully entered farming!",
        },
      ];
    }
    return [
      {
        text: "Exit Farming & Withdraw",
        calls: [getExitFarmingParams(exitFarmingProps), getWithdrawNftParams(withdrawNftProps)],
        sentTitle: "Exiting farming and withdrawing...",
        successTitle: "Successfully exited farming and withdrew!",
      },
    ];
  }
  return [];
}

export const useFarmPosition7702 = (
  chainId: SupportedChain,
  account: Address,
  deposit: PoolDeposit,
  poolInfo: PoolInfo,
  poolIncentive: PoolIncentive,
  tokenId: string,
  isRewardEnded: boolean,
  onSuccess?: () => unknown,
) => {
  const actions = getFarmActions(chainId, account, deposit, poolInfo, poolIncentive, tokenId, isRewardEnded);

  return {
    actions,
    mutation: useMutation({
      mutationFn: async (farmAction: FarmAction) => {
        const result = await toastifySendCallsTx(farmAction.calls, chainId, config, {
          txSent: { title: farmAction.sentTitle },
          txSuccess: { title: farmAction.successTitle },
        });

        if (!result.status) {
          throw result.error;
        }

        //delay to update subgraph
        await new Promise((res) => setTimeout(res, 3000));

        return result.receipt;
      },
      // A batch that fails after some calls landed (a wallet that does not run it atomically) still
      // changed custody or the farm count, so the reads refresh whatever the outcome.
      onSettled: () => {
        invalidateFarmingQueries();
      },
      onSuccess: async () => {
        onSuccess?.();
      },
    }),
  };
};
