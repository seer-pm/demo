import { toastifyTx } from "@/lib/toastify";
import { getLensV4HookParams } from "@seer-pm/order-book";
import { invalidateAfterTrade } from "@seer-pm/react";
import {
  AmmTrade,
  type FillToEstimateLegExecutionStatus,
  type FillToEstimateLegTrade,
  type FillToEstimatePlan,
  type FillToEstimateTradeParams,
  type QuotedFillToEstimate,
  TradeType,
  buildFillToEstimateCalls7702,
  executeFillToEstimate,
  fetchAmmQuote,
  fetchPsm3AmmQuote,
  isPsm3SwapToken,
  quoteFillToEstimateWithin,
  requoteWithinLimit,
} from "@seer-pm/sdk";
import type { Market, Token } from "@seer-pm/sdk";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getPublicClient } from "@wagmi/core";
import { useState } from "react";
import { type Address, type Client, formatUnits } from "viem";
import { sendCalls } from "viem/actions";
import { type Config, useConfig, useConnectorClient } from "wagmi";
import { useCheck7702Support } from "../useCheck7702Support";
import { useGlobalState } from "../useGlobalState";
import { getOutcomeTokenForIndex } from "./useFillToEstimatePlan";

interface TradeContext {
  market: Market;
  account: Address;
  collateralToken: Token;
}

export type FillToEstimateOrder = TradeContext & QuotedFillToEstimate;

async function quoteLeg(
  config: Config,
  { market, account, collateralToken }: TradeContext,
  leg: { kind: "sell" | "buy"; outcomeIndex: number; amount: bigint },
  maxSlippage: string,
): Promise<AmmTrade> {
  const publicClient = getPublicClient(config, { chainId: market.chainId });
  if (!publicClient) {
    throw new Error("Public client not available");
  }
  const fetchQuote = isPsm3SwapToken(market.chainId, collateralToken.address) ? fetchPsm3AmmQuote : fetchAmmQuote;
  const quote = await fetchQuote(
    publicClient,
    leg.kind === "buy" ? TradeType.EXACT_OUTPUT : TradeType.EXACT_INPUT,
    market.chainId,
    account,
    formatUnits(leg.amount, 18),
    getOutcomeTokenForIndex(market, leg.outcomeIndex),
    collateralToken,
    leg.kind,
    maxSlippage,
    getLensV4HookParams(market),
  );
  if (!(quote?.trade instanceof AmmTrade)) {
    throw new Error(`Unable to quote ${leg.kind} leg for ${market.outcomes[leg.outcomeIndex]}`);
  }
  return quote.trade;
}

export function useFillToEstimateTrade(onSuccess: () => unknown) {
  const supports7702 = useCheck7702Support();
  const queryClient = useQueryClient();
  const config = useConfig();
  const maxSlippage = useGlobalState((state) => state.maxSlippage);
  const { data: walletClient } = useConnectorClient();
  const [legExecutionStatuses, setLegExecutionStatuses] = useState<FillToEstimateLegExecutionStatus[] | null>(null);

  /** Quotes an order that takes at most `limit` from the wallet, with nothing sent to it yet. */
  const review = useMutation({
    mutationFn: async ({
      limit,
      buildPlan,
      ...context
    }: TradeContext & {
      limit: bigint;
      buildPlan: (maxCollateralToUse: bigint) => FillToEstimatePlan | undefined;
    }): Promise<FillToEstimateOrder> => {
      const quoted = await quoteFillToEstimateWithin(limit, buildPlan, async (legs) => {
        const legTrades: FillToEstimateLegTrade[] = [];
        for (const { kind, outcomeIndex, amount } of legs) {
          if (kind === "split") continue;
          const trade = await quoteLeg(config, context, { kind, outcomeIndex, amount }, maxSlippage);
          legTrades.push({ kind, outcomeIndex, trade });
        }
        return legTrades;
      });
      return { ...context, ...quoted };
    },
  });

  const trade = useMutation({
    mutationFn: async (order: FillToEstimateOrder) => {
      if (!walletClient) {
        throw new Error("No wallet client connected");
      }

      const params: FillToEstimateTradeParams = { ...order, collateralToken: order.collateralToken.address };
      const refreshLegTrade = (reviewed: FillToEstimateLegTrade) => {
        const leg = order.plan.legs.find((l) => l.kind === reviewed.kind && l.outcomeIndex === reviewed.outcomeIndex)!;
        return requoteWithinLimit(reviewed, maxSlippage, (slippage) =>
          quoteLeg(config, order, { ...reviewed, amount: leg.amount }, slippage),
        );
      };

      if (!supports7702) {
        setLegExecutionStatuses(order.plan.legs.map(() => "pending" as const));
      }
      const result = await toastifyTx(
        async () => {
          if (supports7702) {
            const legTrades = await Promise.all(order.legTrades.map(refreshLegTrade));
            return sendCalls(walletClient as Client, {
              calls: await buildFillToEstimateCalls7702({ ...params, legTrades }),
              chain: walletClient.chain,
              account: walletClient.account,
              // A sale left without its mint, or a buy without its sale, is not the order reviewed
              forceAtomic: true,
            });
          }
          return executeFillToEstimate(walletClient as Client, params, {
            refreshLegTrade,
            onLegStatusChange: (legIndex, status) =>
              setLegExecutionStatuses((prev) => prev?.map((s, i) => (i === legIndex ? status : s)) ?? null),
          });
        },
        {
          txSent: { title: "Executing order..." },
          txSuccess: { title: "Order executed!" },
        },
      );
      if (!result.status) {
        throw result.error;
      }
      return result.receipt;
    },
    // The steps before a failed one stay done, so the balances and prices moved either way
    onSettled: (_data, error, { market }) => {
      invalidateAfterTrade(queryClient, { market, onSuccess: error ? undefined : onSuccess });
    },
  });

  return {
    review,
    trade,
    /** One per step, kept after a failure so the user sees which ones went through. */
    legExecutionStatuses,
    clear: () => {
      review.reset();
      trade.reset();
      setLegExecutionStatuses(null);
    },
  };
}
