/**
 * Fill-to-estimate multi-leg trade execution.
 * Uses primary ERC20 collateral only (e.g. sDAI) — splitPosition + AMM swaps.
 */

import { type Address, type Client, zeroAddress } from "viem";
import { sendTransaction, waitForTransactionReceipt } from "viem/actions";
import type { AmmTrade } from "./amm-trade";
import { fetchNeededApprovals, getApprovals7702 } from "./approvals";
import type { SupportedChain } from "./chains";
import { getActivePrimaryCollateral } from "./collateral";
import { buildAmmTradeExecution, getTradeApprovals7702 } from "./execute-trade";
import type { Execution } from "./execution";
import { type FillToEstimateLeg, type FillToEstimatePlan, getCollateralDrawdown } from "./fill-to-estimate-plan";
import type { Market } from "./market-types";
import { getRouterAddress } from "./router-addresses";
import { getSplitExecution } from "./split-position";
import { getMaximumAmountIn, getMinimumAmountOut, getTradeAmountIn, getTradeAmountOut } from "./trade-utils";
import { isTradingCredits } from "./trading-credits";

export interface FillToEstimateLegTrade {
  kind: "sell" | "buy";
  outcomeIndex: number;
  trade: AmmTrade;
}

export interface FillToEstimateTradeParams {
  plan: FillToEstimatePlan;
  market: Market;
  account: Address;
  collateralToken: Address;
  legTrades: FillToEstimateLegTrade[];
}

export type FillToEstimateLegExecutionStatus = "pending" | "awaiting_wallet" | "confirming" | "complete" | "failed";

export interface FillToEstimateExecutionOptions {
  onLegStatusChange?: (legIndex: number, status: FillToEstimateLegExecutionStatus) => void;
  /** Quotes a swap again when its turn comes: a quote expires in minutes, and the steps before it can take longer. */
  refreshLegTrade?: (legTrade: FillToEstimateLegTrade) => Promise<FillToEstimateLegTrade>;
}

function getLegTrade(legTrades: FillToEstimateLegTrade[], leg: FillToEstimateLeg): FillToEstimateLegTrade {
  const legTrade = legTrades.find((item) => item.kind === leg.kind && item.outcomeIndex === leg.outcomeIndex);
  if (!legTrade) {
    throw new Error(`Missing quoted trade for ${leg.kind} leg on outcome ${leg.outcomeIndex}`);
  }
  return legTrade;
}

/** A plan with the swaps it was quoted at, and what it takes from the wallet if every one fills at its limit. */
export interface QuotedFillToEstimate {
  plan: FillToEstimatePlan;
  legTrades: FillToEstimateLegTrade[];
  /** Negative when even at the limits the order brings collateral back. */
  maxNetSpend: bigint;
  maxPeakCollateralUse: bigint;
}

const MAX_SIZING_ATTEMPTS = 5;

/**
 * Sizes an order so that `limit` holds at the worst prices its swaps accept, not only at the estimated ones.
 * Fees and slippage are known once the legs are quoted, so an order that goes over is planned smaller and
 * quoted again.
 */
export async function quoteFillToEstimateWithin(
  limit: bigint,
  buildPlan: (maxCollateralToUse: bigint) => FillToEstimatePlan | undefined,
  quoteLegs: (legs: FillToEstimateLeg[]) => Promise<FillToEstimateLegTrade[]>,
): Promise<QuotedFillToEstimate> {
  let cap = limit;
  for (let attempt = 0; attempt < MAX_SIZING_ATTEMPTS; attempt++) {
    const plan = buildPlan(cap);
    if (!plan || plan.legs.length === 0) {
      throw new Error(plan?.error ?? "That amount is too small to trade.");
    }
    const legTrades = await quoteLegs(plan.legs);
    const drawdown = (spend: (leg: FillToEstimateLeg, trade: AmmTrade) => bigint) =>
      getCollateralDrawdown(
        plan.legs.map((leg) => (leg.kind === "split" ? leg.amount : spend(leg, getLegTrade(legTrades, leg).trade))),
      );
    const worst = drawdown((leg, trade) =>
      leg.kind === "sell" ? -getMinimumAmountOut(trade) : getMaximumAmountIn(trade),
    );

    if (worst.peak <= limit) {
      const quoted = drawdown((leg, trade) =>
        leg.kind === "sell" ? -getTradeAmountOut(trade) : getTradeAmountIn(trade),
      );
      return {
        plan: {
          ...plan,
          userMaxCollateralToUse: limit,
          estimatedNetSpend: quoted.net > 0n ? quoted.net : 0n,
          estimatedPeakCollateralUse: quoted.peak,
          legEstimates: plan.legs.map((leg) => {
            if (leg.kind === "split") return { leg, estimatedSpend: leg.amount };
            const { trade } = getLegTrade(legTrades, leg);
            return leg.kind === "sell"
              ? { leg, estimatedProceeds: getTradeAmountOut(trade) }
              : { leg, estimatedSpend: getTradeAmountIn(trade) };
          }),
        },
        legTrades,
        maxNetSpend: worst.net,
        maxPeakCollateralUse: worst.peak,
      };
    }

    // The plan may use less than the cap it was given, so shrink from what it does use
    const planned = plan.estimatedPeakCollateralUse < cap ? plan.estimatedPeakCollateralUse : cap;
    cap = (planned * limit * 999n) / (worst.peak * 1000n);
  }
  throw new Error("At these prices and slippage the order goes over your limit. Raise it or lower the slippage.");
}

/**
 * Quotes a reviewed swap again without loosening its limit: a sale still brings back at least the reviewed
 * minimum, and a buy still costs at most the reviewed maximum. `quote` takes the slippage as a percentage.
 */
export async function requoteWithinLimit(
  reviewed: FillToEstimateLegTrade,
  maxSlippage: string,
  quote: (maxSlippage: string) => Promise<AmmTrade>,
): Promise<FillToEstimateLegTrade> {
  const isSell = reviewed.kind === "sell";
  const limit = isSell ? getMinimumAmountOut(reviewed.trade) : getMaximumAmountIn(reviewed.trade);
  const holdsLimit = (trade: AmmTrade) =>
    isSell ? getMinimumAmountOut(trade) >= limit : getMaximumAmountIn(trade) <= limit;

  let trade = await quote(maxSlippage);
  const amount = isSell ? getTradeAmountOut(trade) : getTradeAmountIn(trade);
  const room = isSell ? amount - limit : limit - amount;
  if (!holdsLimit(trade) && room >= 0n) {
    trade = await quote(String(Number((room * 10_000n) / amount) / 100));
  }
  if (!holdsLimit(trade)) {
    throw new Error("The price moved past the limit you reviewed.");
  }
  return { ...reviewed, trade };
}

/**
 * Mints full sets. The router derives a child market's positions from the base collateral and takes the
 * parent's token from the wallet, so the token to approve is not always the one it is called with.
 */
function getSplitLegExecution(market: Market, collateralToken: Address, amount: bigint): Execution {
  const isChild = market.parentMarket.id !== zeroAddress;
  return getSplitExecution({
    router: getRouterAddress(market),
    market,
    collateralToken: isChild ? getActivePrimaryCollateral(market.chainId).address : collateralToken,
    amount,
  });
}

async function getSwapExecution(
  trade: AmmTrade,
  account: Address,
  collateralToken: Address,
  chainId: number,
): Promise<Execution> {
  const isTradingCreditsCollateral = isTradingCredits(chainId, collateralToken);
  return buildAmmTradeExecution(trade, account, isTradingCreditsCollateral);
}

export async function buildFillToEstimateCalls7702(params: FillToEstimateTradeParams): Promise<Execution[]> {
  const { plan, market, account, collateralToken, legTrades } = params;

  if (isTradingCredits(market.chainId, collateralToken)) {
    throw new Error("Fill-to-estimate is not supported with Seer Credits");
  }

  const router = getRouterAddress(market);
  const chainId = market.chainId as SupportedChain;
  const calls: Execution[] = [];

  for (const leg of plan.legs) {
    if (leg.kind === "split") {
      calls.push(
        ...getTradeApprovals7702({
          tokensAddresses: [collateralToken],
          account,
          spender: router,
          amounts: leg.amount,
          chainId,
        }),
      );
      calls.push(getSplitLegExecution(market, collateralToken, leg.amount));
      continue;
    }

    const legTrade = getLegTrade(legTrades, leg);

    const { trade } = legTrade;
    const swapSpender = trade.approveAddress as Address;
    const outcomeToken = market.wrappedTokens[leg.outcomeIndex] as Address;

    if (leg.kind === "sell") {
      calls.push(
        ...getTradeApprovals7702({
          tokensAddresses: [outcomeToken],
          account,
          spender: swapSpender,
          amounts: leg.amount,
          chainId,
        }),
      );
    } else {
      calls.push(
        ...getTradeApprovals7702({
          tokensAddresses: [collateralToken],
          account,
          spender: swapSpender,
          amounts: getMaximumAmountIn(trade),
          chainId,
        }),
      );
    }

    calls.push(await getSwapExecution(trade, account, collateralToken, chainId));
  }

  return calls;
}

type LegStatusReporter = (status: FillToEstimateLegExecutionStatus) => void;

async function sendAndWait(
  client: Client,
  account: Address,
  call: Execution,
  reportStatus: LegStatusReporter,
): Promise<`0x${string}`> {
  reportStatus("awaiting_wallet");
  const hash = await sendTransaction(client, { ...call, account, chain: client.chain });
  reportStatus("confirming");
  let isCancelled = false;
  const receipt = await waitForTransactionReceipt(client, {
    hash,
    onReplaced: ({ reason }) => {
      isCancelled = reason !== "repriced";
    },
  });
  // Each step spends what the one before it left in the wallet, so the ones after a failed step must not run
  if (receipt.status === "reverted" || isCancelled) {
    const message = isCancelled ? "Transaction cancelled" : "Transaction reverted";
    throw Object.assign(new Error(message), { shortMessage: message });
  }
  return receipt.transactionHash;
}

async function sendApprovalCalls(
  client: Client,
  account: Address,
  calls: Execution[],
  reportStatus: LegStatusReporter,
): Promise<void> {
  for (const call of calls) {
    await sendAndWait(client, account, call, reportStatus);
  }
}

export async function executeFillToEstimate(
  client: Client,
  params: FillToEstimateTradeParams,
  options?: FillToEstimateExecutionOptions,
): Promise<`0x${string}`> {
  const { plan, market, account, collateralToken, legTrades } = params;
  const { onLegStatusChange, refreshLegTrade } = options ?? {};

  if (isTradingCredits(market.chainId, collateralToken)) {
    throw new Error("Fill-to-estimate is not supported with Seer Credits");
  }

  const router = getRouterAddress(market);
  const chainId = market.chainId as SupportedChain;
  let lastHash: `0x${string}` = "0x";

  for (let legIndex = 0; legIndex < plan.legs.length; legIndex++) {
    const leg = plan.legs[legIndex];
    const reportStatus: LegStatusReporter = (status) => onLegStatusChange?.(legIndex, status);

    try {
      if (leg.kind === "split") {
        const neededSplit = await fetchNeededApprovals(client, [collateralToken], account, router, [leg.amount]);
        for (const approval of neededSplit) {
          await sendApprovalCalls(
            client,
            account,
            getApprovals7702({
              tokensAddresses: [approval.tokenAddress],
              account,
              spender: router,
              amounts: approval.amount,
              chainId,
            }),
            reportStatus,
          );
        }

        lastHash = await sendAndWait(
          client,
          account,
          getSplitLegExecution(market, collateralToken, leg.amount),
          reportStatus,
        );
        onLegStatusChange?.(legIndex, "complete");
        continue;
      }

      const reviewed = getLegTrade(legTrades, leg);
      const legTrade = refreshLegTrade ? await refreshLegTrade(reviewed) : reviewed;

      const { trade } = legTrade;
      const swapSpender = trade.approveAddress as Address;
      const outcomeToken = market.wrappedTokens[leg.outcomeIndex] as Address;

      if (leg.kind === "sell") {
        const neededSell = await fetchNeededApprovals(client, [outcomeToken], account, swapSpender, [leg.amount]);
        for (const approval of neededSell) {
          await sendApprovalCalls(
            client,
            account,
            getApprovals7702({
              tokensAddresses: [approval.tokenAddress],
              account,
              spender: swapSpender,
              amounts: approval.amount,
              chainId,
            }),
            reportStatus,
          );
        }
      } else {
        const neededBuy = await fetchNeededApprovals(client, [collateralToken], account, swapSpender, [
          getMaximumAmountIn(trade),
        ]);
        for (const approval of neededBuy) {
          await sendApprovalCalls(
            client,
            account,
            getApprovals7702({
              tokensAddresses: [approval.tokenAddress],
              account,
              spender: swapSpender,
              amounts: approval.amount,
              chainId,
            }),
            reportStatus,
          );
        }
      }

      lastHash = await sendAndWait(
        client,
        account,
        await getSwapExecution(trade, account, collateralToken, chainId),
        reportStatus,
      );
      onLegStatusChange?.(legIndex, "complete");
    } catch (error) {
      onLegStatusChange?.(legIndex, "failed");
      throw error;
    }
  }

  if (lastHash === "0x") {
    throw new Error("No transactions executed for empty/no-op plan");
  }

  return lastHash;
}

export function getFillToEstimateApprovalTokens(params: FillToEstimateTradeParams): {
  tokensAddresses: Address[];
  spenders: Address[];
  amounts: bigint[];
} {
  const { plan, market, collateralToken, legTrades } = params;
  const router = getRouterAddress(market);
  const tokensAddresses: Address[] = [];
  const spenders: Address[] = [];
  const amounts: bigint[] = [];

  for (const leg of plan.legs) {
    if (leg.kind === "split") {
      tokensAddresses.push(collateralToken);
      spenders.push(router);
      amounts.push(leg.amount);
      continue;
    }

    const legTrade = getLegTrade(legTrades, leg);

    const outcomeToken = market.wrappedTokens[leg.outcomeIndex] as Address;
    const swapSpender = legTrade.trade.approveAddress as Address;

    if (leg.kind === "sell") {
      tokensAddresses.push(outcomeToken);
      spenders.push(swapSpender);
      amounts.push(leg.amount);
    } else {
      tokensAddresses.push(collateralToken);
      spenders.push(swapSpender);
      amounts.push(getMaximumAmountIn(legTrade.trade));
    }
  }

  return { tokensAddresses, spenders, amounts };
}
