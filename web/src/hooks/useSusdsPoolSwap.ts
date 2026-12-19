import { queryClient } from "@/lib/query-client";
import {
  SusdsPoolOrder,
  SwapDirection,
  UNISWAP_V3_SWAP_ROUTER_02,
  buildSusdsPoolSwapExecution,
  fetchFullSusdsRate,
  fetchSusdsPoolQuote,
  fetchSusdsPoolStatus,
  getSwapTokens,
} from "@/lib/susds-uniswap-pool";
import { toastError, toastifyTx } from "@/lib/toastify";
import { config } from "@/wagmi";
import { SupportedChain, fetchNeededApprovals, getApprovals7702 } from "@seer-pm/sdk";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { getPublicClient, sendCalls, sendTransaction } from "@wagmi/core";
import { PublicClient } from "viem";
import { base, mainnet, optimism } from "viem/chains";
import { useAccount } from "wagmi";
import { useApproveTokens } from "./useApproveTokens";
import { useCheck7702Support } from "./useCheck7702Support";

function getClient(chainId: SupportedChain): PublicClient {
  const publicClient = getPublicClient(config, { chainId });
  if (!publicClient) {
    throw new Error("Public client not available");
  }
  return publicClient as PublicClient;
}

/** Dollars per sUSDS at the full rate, 18 decimals. It moves about 0.01% a day. */
export function useFullSusdsRate() {
  return useQuery({
    queryKey: ["fullSusdsRate"],
    queryFn: () => fetchFullSusdsRate(getClient(mainnet.id), getClient(base.id)),
    refetchInterval: 10 * 60_000,
  });
}

/** Whether the pool can be used at all, and how much it takes in each direction. */
export function useSusdsPoolStatus(rate: bigint | undefined) {
  return useQuery({
    queryKey: ["susdsPoolStatus", rate?.toString()],
    enabled: rate !== undefined,
    queryFn: () => fetchSusdsPoolStatus(getClient(optimism.id), rate!),
    // The pool can be created, filled or emptied by others while the page is open.
    staleTime: 0,
    refetchInterval: 30_000,
    // A new rate changes the key; the old status is still right until the new one is in.
    placeholderData: keepPreviousData,
  });
}

export function useSusdsPoolQuote(direction: SwapDirection, amountIn: bigint | undefined, rate: bigint | undefined) {
  return useQuery({
    queryKey: ["susdsPoolQuote", direction, amountIn?.toString(), rate?.toString()],
    enabled: !!amountIn && rate !== undefined,
    queryFn: () => fetchSusdsPoolQuote(getClient(optimism.id), direction, amountIn!, rate!),
    staleTime: 0,
    refetchInterval: 15_000,
  });
}

function invalidate() {
  queryClient.invalidateQueries({ queryKey: ["useTokenBalance"] });
  queryClient.invalidateQueries({ queryKey: ["susdsPoolStatus"] });
  queryClient.invalidateQueries({ queryKey: ["susdsPoolQuote"] });
}

/** Shows why a step before the transaction failed. `toastifyTx` only covers the transaction itself. */
async function withErrorToast<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
    // biome-ignore lint/suspicious/noExplicitAny:
  } catch (error: any) {
    toastError({ title: error.shortMessage ?? error.message });
    throw error;
  }
}

/**
 * Stops before the wallet opens when the pool can no longer pay the minimum the user was shown. Run before the
 * approval and again after it, because approving can take as long as the user likes.
 */
async function assertStillFillable(order: SusdsPoolOrder, rate: bigint): Promise<void> {
  const quote = await fetchSusdsPoolQuote(getClient(optimism.id), order.direction, order.amountIn, rate);
  if (quote.type !== "ok" || quote.amountOut < order.minAmountOut) {
    invalidate();
    throw new Error("The pool's price moved. Check the new amount and try again.");
  }
}

/** Swaps through the pool, approving exactly the amount paid. In one batch when the wallet supports it. */
export function useSusdsPoolSwap() {
  const { address } = useAccount();
  const supports7702 = useCheck7702Support();
  const approveTokens = useApproveTokens();

  return useMutation({
    mutationFn: async ({ order, rate }: { order: SusdsPoolOrder; rate: bigint }) => {
      if (!address) {
        throw new Error("Wallet not connected");
      }
      const chainId = optimism.id;
      const { tokenIn } = getSwapTokens(order.direction);
      const spender = UNISWAP_V3_SWAP_ROUTER_02;

      const needed = await withErrorToast(async () => {
        await assertStillFillable(order, rate);
        return fetchNeededApprovals(getClient(chainId), [tokenIn.address], address, spender, [order.amountIn]);
      });
      const swap = buildSusdsPoolSwapExecution(order, address);

      if (!supports7702 && needed.length > 0) {
        await approveTokens.mutateAsync({
          tokenAddress: tokenIn.address,
          spender,
          amount: order.amountIn,
          chainId,
        });
        await withErrorToast(() => assertStillFillable(order, rate));
      }

      const result = await toastifyTx(
        // `account` makes wagmi refuse if the wallet moved to another account since the order was shown.
        () => {
          if (!supports7702) {
            return sendTransaction(config, { account: address, to: swap.to, data: swap.data, value: 0n, chainId });
          }
          const approvals = getApprovals7702({
            tokensAddresses: needed.map((n) => n.tokenAddress),
            account: address,
            spender,
            amounts: needed.map((n) => n.amount),
            chainId,
          });
          return sendCalls(config, { account: address, calls: [...approvals, swap], chainId });
        },
        {
          txSent: { title: "Swapping..." },
          txSuccess: { title: "Swap completed." },
        },
      );

      if (!result.status) {
        throw result.error;
      }

      invalidate();
      return result;
    },
  });
}
