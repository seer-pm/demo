import { queryClient } from "@/lib/query-client";
import { toastifyTx } from "@/lib/toastify";
import { config } from "@/wagmi";
import {
  Execution,
  SkyMainnetQuote,
  buildSkyMainnetSteps,
  fetchNeededApprovals,
  fetchSkyMainnetLiquidity,
  getApprovals7702,
  quoteSkyMainnet,
} from "@seer-pm/sdk";
import { useMutation, useQuery } from "@tanstack/react-query";
import { getConnectorClient, getPublicClient, readContract, sendCalls, sendTransaction } from "@wagmi/core";
import { Address, erc20Abi } from "viem";
import { mainnet } from "viem/chains";
import { useAccount } from "wagmi";
import { useApproveTokens } from "./useApproveTokens";
import { useCheck7702Support } from "./useCheck7702Support";

function getMainnetClient() {
  const publicClient = getPublicClient(config, { chainId: mainnet.id });
  if (!publicClient) {
    throw new Error("Public client not available");
  }
  return publicClient;
}

export function useSkyMainnetQuote(
  assetIn: Address | undefined,
  assetOut: Address | undefined,
  amountIn: bigint | undefined,
) {
  return useQuery({
    queryKey: ["skyMainnetQuote", assetIn, assetOut, amountIn?.toString()],
    enabled: !!assetIn && !!assetOut && !!amountIn && amountIn > 0n,
    queryFn: () => quoteSkyMainnet(getMainnetClient(), assetIn!, assetOut!, amountIn!),
  });
}

/** What Sky's USDC LitePSM can pay out right now. */
export function useSkyMainnetLiquidity() {
  return useQuery({
    queryKey: ["skyMainnetLiquidity"],
    queryFn: () => fetchSkyMainnetLiquidity(getMainnetClient()),
    refetchInterval: 60_000,
  });
}

function invalidate() {
  queryClient.invalidateQueries({ queryKey: ["useTokenBalance"] });
  queryClient.invalidateQueries({ queryKey: ["skyMainnetQuote"] });
  queryClient.invalidateQueries({ queryKey: ["skyMainnetLiquidity"] });
}

/** One transaction per step, each preceded by its approval if the allowance is short. */
const useSkyMainnetConvertLegacy = () => {
  const { address } = useAccount();
  const approveTokens = useApproveTokens();

  return useMutation({
    mutationFn: async (quote: SkyMainnetQuote) => {
      if (!address) {
        throw new Error("Wallet not connected");
      }
      const steps = buildSkyMainnetSteps(quote, address);

      for (const [index, step] of steps.entries()) {
        if (step.approval) {
          const allowance = await readContract(config, {
            address: step.approval.token,
            abi: erc20Abi,
            functionName: "allowance",
            args: [address, step.approval.spender],
            chainId: mainnet.id,
          });
          if (allowance < step.approval.amount) {
            await approveTokens.mutateAsync({
              tokenAddress: step.approval.token,
              spender: step.approval.spender,
              amount: step.approval.amount,
              chainId: mainnet.id,
            });
          }
        }

        const progress = steps.length > 1 ? ` (${index + 1}/${steps.length})` : "";
        const result = await toastifyTx(
          () =>
            sendTransaction(config, {
              to: step.call.to,
              data: step.call.data,
              value: step.call.value,
              chainId: mainnet.id,
            }),
          {
            txSent: { title: `Converting${progress}...` },
            txSuccess: { title: index === steps.length - 1 ? "Conversion completed." : `Step ${index + 1} done.` },
          },
        );
        if (!result.status) {
          // The steps before this one stay done; the user holds the intermediate token and can convert it again.
          invalidate();
          throw result.error;
        }
      }

      invalidate();
    },
  });
};

/** All approvals and steps in one batch. */
const useSkyMainnetConvert7702 = () => {
  return useMutation({
    mutationFn: async (quote: SkyMainnetQuote) => {
      const client = await getConnectorClient(config, { chainId: mainnet.id });
      const address = client?.account?.address;
      if (!address) {
        throw new Error("Wallet client not connected");
      }
      const steps = buildSkyMainnetSteps(quote, address);

      const calls: Execution[] = [];
      for (const step of steps) {
        if (step.approval) {
          const needed = await fetchNeededApprovals(client, [step.approval.token], address, step.approval.spender, [
            step.approval.amount,
          ]);
          calls.push(
            ...getApprovals7702({
              tokensAddresses: needed.map((n) => n.tokenAddress),
              account: address,
              spender: step.approval.spender,
              amounts: needed.map((n) => n.amount),
              chainId: mainnet.id,
            }),
          );
        }
        calls.push(step.call);
      }

      const result = await toastifyTx(() => sendCalls(config, { calls, chainId: mainnet.id }), {
        txSent: { title: "Converting..." },
        txSuccess: { title: "Conversion completed." },
      });
      if (!result.status) {
        throw result.error;
      }
      invalidate();
    },
  });
};

export function useSkyMainnetConvert() {
  const supports7702 = useCheck7702Support();
  const legacy = useSkyMainnetConvertLegacy();
  const eip7702 = useSkyMainnetConvert7702();

  return supports7702 ? eip7702 : legacy;
}
