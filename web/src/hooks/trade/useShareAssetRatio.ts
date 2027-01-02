import { toastifyTx } from "@/lib/toastify";
import { config } from "@/wagmi";
import type { SupportedChain } from "@seer-pm/sdk";
import { PSM3_ABI, PSM3_ADDRESS, getActiveCollateralProfile } from "@seer-pm/sdk";
import { useQuery } from "@tanstack/react-query";
import { readContract, writeContract } from "@wagmi/core";
import { Address, formatUnits, parseUnits } from "viem";

interface Props {
  amount: bigint;
  chainId: SupportedChain;
  owner: Address;
}

const SDAI_ABI = [
  {
    inputs: [
      {
        internalType: "uint256",
        name: "shares",
        type: "uint256",
      },
    ],
    name: "convertToAssets",
    outputs: [
      {
        internalType: "uint256",
        name: "",
        type: "uint256",
      },
    ],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [
      {
        internalType: "uint256",
        name: "assets",
        type: "uint256",
      },
    ],
    name: "convertToShares",
    outputs: [
      {
        internalType: "uint256",
        name: "",
        type: "uint256",
      },
    ],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [
      {
        internalType: "uint256",
        name: "assets",
        type: "uint256",
      },
      {
        internalType: "address",
        name: "receiver",
        type: "address",
      },
    ],
    name: "deposit",
    outputs: [
      {
        internalType: "uint256",
        name: "shares",
        type: "uint256",
      },
    ],
    stateMutability: "nonpayable",
    type: "function",
  },
  {
    inputs: [
      {
        internalType: "uint256",
        name: "shares",
        type: "uint256",
      },
      {
        internalType: "address",
        name: "receiver",
        type: "address",
      },
      {
        internalType: "address",
        name: "owner",
        type: "address",
      },
    ],
    name: "redeem",
    outputs: [
      {
        internalType: "uint256",
        name: "",
        type: "uint256",
      },
    ],
    stateMutability: "nonpayable",
    type: "function",
  },
] as const;

const ADAPTER_ABI = [
  {
    inputs: [{ internalType: "address", name: "receiver", type: "address" }],
    name: "depositXDAI",
    outputs: [{ internalType: "uint256", name: "", type: "uint256" }],
    stateMutability: "payable",
    type: "function",
  },
  {
    inputs: [
      {
        internalType: "uint256",
        name: "shares",
        type: "uint256",
      },
      {
        internalType: "address",
        name: "receiver",
        type: "address",
      },
    ],
    name: "redeemXDAI",
    outputs: [
      {
        internalType: "uint256",
        name: "",
        type: "uint256",
      },
    ],
    stateMutability: "payable",
    type: "function",
  },
] as const;

export const S_DAI_ADAPTER = "0xD499b51fcFc66bd31248ef4b28d656d67E591A94";

/**
 * Converts between the primary collateral's shares and its assets. Where that token is bridged it is no vault
 * and has no rate of its own: the PSM3 that trades it for USDS gives it.
 */
async function convert(functionName: "convertToAssets" | "convertToShares", amount: bigint, chainId: SupportedChain) {
  const { primary, swap } = getActiveCollateralProfile(chainId);
  const psm3 = PSM3_ADDRESS[chainId];
  const usds = swap?.find((token) => token.symbol === "USDS");
  if (psm3 && usds) {
    const [assetIn, assetOut] =
      functionName === "convertToAssets" ? [primary.address, usds.address] : [usds.address, primary.address];
    return readContract(config, {
      address: psm3,
      abi: PSM3_ABI,
      functionName: "previewSwapExactIn",
      args: [assetIn, assetOut, amount],
      chainId,
    });
  }
  return readContract(config, { address: primary.address, abi: SDAI_ABI, functionName, args: [amount], chainId });
}

export async function convertFromSDAI({ chainId, amount }: Omit<Props, "owner">) {
  return convert("convertToAssets", amount, chainId);
}

export async function convertToSDAI({ chainId, amount }: Omit<Props, "owner">) {
  return convert("convertToShares", amount, chainId);
}

export async function redeemFromSDAI({ chainId, amount, owner }: Props) {
  const unwrappedResult = await toastifyTx(
    () =>
      writeContract(config, {
        address: getActiveCollateralProfile(chainId).primary.address,
        abi: SDAI_ABI,
        functionName: "redeem",
        args: [amount, owner, owner],
        chainId,
      }),
    { txSent: { title: "Redeeming..." }, txSuccess: { title: "Redeemed!" } },
  );
  if (!unwrappedResult.status) {
    throw unwrappedResult.error;
  }
  return unwrappedResult.receipt;
}

export async function depositToSDAI({ chainId, amount, owner }: Props) {
  const wrappedResult = await toastifyTx(
    () =>
      writeContract(config, {
        address: getActiveCollateralProfile(chainId).primary.address,
        abi: SDAI_ABI,
        functionName: "deposit",
        args: [amount, owner],
        chainId,
      }),
    { txSent: { title: "Depositing..." }, txSuccess: { title: "Deposited!" } },
  );
  if (!wrappedResult.status) {
    throw wrappedResult.error;
  }
  return wrappedResult.receipt;
}

export async function redeemFromSDAIToNative({ chainId, amount, owner }: Props) {
  const unwrappedResult = await toastifyTx(
    () =>
      writeContract(config, {
        address: S_DAI_ADAPTER,
        abi: ADAPTER_ABI,
        functionName: "redeemXDAI",
        args: [amount, owner],
        chainId,
      }),
    { txSent: { title: "Redeeming..." }, txSuccess: { title: "Redeemed!" } },
  );
  if (!unwrappedResult.status) {
    throw unwrappedResult.error;
  }
  return unwrappedResult.receipt;
}

export async function depositFromNativeToSDAI({ chainId, amount, owner }: Props) {
  const wrappedResult = await toastifyTx(
    () =>
      writeContract(config, {
        address: S_DAI_ADAPTER,
        abi: ADAPTER_ABI,
        functionName: "depositXDAI",
        args: [owner],
        value: amount,
        chainId,
      }),
    { txSent: { title: "Depositing..." }, txSuccess: { title: "Deposited!" } },
  );
  if (!wrappedResult.status) {
    throw wrappedResult.error;
  }
  return wrappedResult.receipt;
}

export function useConvertToShares(amount: bigint, chainId: SupportedChain) {
  return useQuery<bigint | undefined, Error>({
    enabled: amount > 0,
    queryKey: ["useConvertToShares", amount.toString(), chainId],
    queryFn: async () => {
      return convertToSDAI({ chainId, amount });
    },
  });
}

export function useConvertToAssets(amount: bigint, chainId: SupportedChain) {
  return useQuery<bigint | undefined, Error>({
    enabled: amount > 0,
    queryKey: ["useConvertToAssets", amount.toString(), chainId],
    queryFn: async () => {
      return convertFromSDAI({ chainId, amount });
    },
  });
}

export function useShareAssetRatio(chainId: SupportedChain) {
  const { data: sharesToAssets, isFetching: isFetchingSharesToAssets } = useConvertToAssets(
    parseUnits("1", 18),
    chainId,
  );
  const { data: assetsToShares, isFetching: isFetchingAssetsToShares } = useConvertToShares(
    parseUnits("1", 18),
    chainId,
  );
  return {
    isFetching: isFetchingAssetsToShares || isFetchingSharesToAssets,
    sharesToAssets: sharesToAssets ? Number(formatUnits(sharesToAssets, 18)) : 0,
    assetsToShares: assetsToShares ? Number(formatUnits(assetsToShares, 18)) : 0,
  };
}
