import { Alert } from "@/components/Alert";
import { useCheck7702Support } from "@/hooks/useCheck7702Support";
import { getExitFarmingParams, getWithdrawNftParams } from "@/hooks/useFarmingCenter";
import { SWAPR_CONFIG } from "@/lib/config";
import { toastifyTx } from "@/lib/toastify";
import type { SwaprPoolState } from "@seer-pm/order-book";
import { computeSwaprPositionHeld } from "@seer-pm/order-book/v4";
import { type PoolDeposit, type PoolIncentive, useMarketPools, usePoolsDeposits } from "@seer-pm/react";
import {
  type SwaprPositionPreStep,
  useCollectSwaprFees,
  useRemoveSwaprLiquidity,
  useSwaprPositions,
} from "@seer-pm/react/hooks/useSwaprPositions";
import type { Market, SupportedChain } from "@seer-pm/sdk";
import type { Address, Hex } from "viem";
import { encodeAbiParameters, keccak256 } from "viem";
import { useAccount } from "wagmi";
import { PositionRow, type TokenDisplay } from "./V4PositionsList";

type TokenWithAddress = TokenDisplay & { address: Address };

/** Algebra's `IncentiveId.compute`: the id the farming subgraph stores as a deposit's `eternalFarming`. */
function incentiveId(incentive: PoolIncentive, pool: Address): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: "address" }, { type: "address" }, { type: "address" }, { type: "uint256" }, { type: "uint256" }],
      [incentive.rewardToken, incentive.bonusRewardToken, pool, incentive.startTime, incentive.endTime],
    ),
  );
}

/**
 * Calls that bring a FarmingCenter deposit back to the owner's wallet, where the PositionManager lets
 * them change it: exit the farm (which also claims its main reward) when it is farming, then withdraw
 * the NFT. Undefined when the farm it sits in is not one this app can exit.
 */
function getLeaveFarmingSteps(
  deposit: PoolDeposit,
  incentives: PoolIncentive[],
  pool: Address,
  account: Address,
  chainId: SupportedChain,
): SwaprPositionPreStep[] | undefined {
  const farmingCenter = SWAPR_CONFIG[chainId]?.FARMING_CENTER;
  if (!farmingCenter || deposit.limitFarming !== null) {
    return undefined;
  }
  const tokenId = BigInt(deposit.id);
  const steps: SwaprPositionPreStep[] = [];
  if (deposit.eternalFarming !== null) {
    const incentive = incentives.find((i) => incentiveId(i, pool) === deposit.eternalFarming?.toLowerCase());
    if (!incentive) {
      return undefined;
    }
    steps.push({
      execution: getExitFarmingParams({ farmingCenter, ...incentive, pool, tokenId, chainId, account }),
      title: "Exiting farming and claiming rewards...",
    });
  }
  steps.push({
    execution: getWithdrawNftParams({ farmingCenter, account, tokenId, chainId }),
    title: "Withdrawing the position from farming...",
  });
  return steps;
}

/**
 * The connected wallet's Swapr positions for one outcome pool, including the ones deposited in the
 * FarmingCenter, with remove / collect actions. Renders nothing when the wallet has no position.
 */
export function SwaprPositionsList({
  market,
  outcomeIndex,
  poolState,
  outcomeIsToken0,
  token0,
  token1,
}: {
  market: Market;
  outcomeIndex: number;
  poolState: SwaprPoolState | null | undefined;
  outcomeIsToken0: boolean;
  token0: TokenWithAddress;
  token1: TokenWithAddress;
}) {
  const { address } = useAccount();
  const supports7702 = useCheck7702Support();
  const removeLiquidity = useRemoveSwaprLiquidity(toastifyTx, supports7702);
  const collectFees = useCollectSwaprFees(toastifyTx, supports7702);
  const pool = poolState?.pool.toLowerCase() as Address | undefined;

  const { data: deposits } = usePoolsDeposits(market.chainId, pool ? [pool] : [], address);
  const farmed = (pool ? (deposits?.[pool] ?? []) : []).filter((deposit) => deposit.onFarmingCenter);
  const { data: marketPools } = useMarketPools(market);
  const incentives = marketPools?.[outcomeIndex]?.find((p) => p.id.toLowerCase() === pool)?.incentives ?? [];

  const {
    data: positions = [],
    isLoading,
    error,
    refetch,
    isFetching,
  } = useSwaprPositions(
    market,
    address,
    outcomeIndex,
    farmed.map((deposit) => BigInt(deposit.id)),
  );

  if (!address || !poolState || !pool) {
    return null;
  }

  if (isLoading) {
    return (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading your positions</span>
        <div className="shimmer-container w-full h-[80px]" aria-hidden />
      </div>
    );
  }

  if (error) {
    return (
      <Alert type="error" title="Couldn't load your positions">
        <div className="space-y-2">
          <p>Try again in a moment.</p>
          <button type="button" className="btn btn-sm btn-primary" disabled={isFetching} onClick={() => refetch()}>
            Retry
          </button>
        </div>
      </Alert>
    );
  }

  if (positions.length === 0) {
    return null;
  }

  const context = {
    chainId: market.chainId,
    token0: token0.address,
    token1: token1.address,
    sqrtPriceX96: poolState.sqrtPriceX96,
    token0Decimals: token0.decimals,
    token1Decimals: token1.decimals,
  };

  return (
    <div className="space-y-3">
      <div className="font-semibold">Your positions</div>
      {positions.map((position) => {
        const deposit = farmed.find((d) => BigInt(d.id) === position.tokenId);
        const leaveFarmingSteps = deposit
          ? getLeaveFarmingSteps(deposit, incentives, pool, address, market.chainId)
          : [];
        const isFarming = deposit?.eternalFarming != null || deposit?.limitFarming != null;
        const isThisRemoving =
          removeLiquidity.isPending && removeLiquidity.variables?.position.tokenId === position.tokenId;
        const isThisCollecting = collectFees.isPending && collectFees.variables?.position.tokenId === position.tokenId;
        const params = { ...context, position, recipient: address };

        let removeNote: string | undefined;
        if (deposit && leaveFarmingSteps) {
          removeNote = `${
            isFarming
              ? "This first exits farming, claiming your rewards, and withdraws the position to your wallet."
              : "This first withdraws the position from the farming center to your wallet."
          } If you remove part of it, the rest stays in your wallet and you can farm it again below.`;
        }

        return (
          <PositionRow
            key={position.tokenId.toString()}
            market={market}
            outcomeIndex={outcomeIndex}
            position={position}
            poolState={poolState}
            outcomeIsToken0={outcomeIsToken0}
            token0={token0}
            token1={token1}
            amounts={computeSwaprPositionHeld(position, context)}
            canAct={leaveFarmingSteps !== undefined}
            isRemoving={isThisRemoving}
            isCollecting={isThisCollecting}
            onRemove={(bps, onDone) =>
              leaveFarmingSteps &&
              removeLiquidity.mutate(
                { ...params, percentageBps: bps, preSteps: leaveFarmingSteps },
                { onSuccess: onDone },
              )
            }
            onCollect={deposit ? undefined : () => collectFees.mutate(params)}
            collectUnavailableNote={
              !deposit
                ? undefined
                : leaveFarmingSteps
                  ? "Fees of a position in farming are collected when you remove its liquidity."
                  : "This position is in a farm the app can't exit. Withdraw it on Swapr to change it."
            }
            removeNote={removeNote}
            badge={deposit ? (isFarming ? "Farming" : "In farming center") : undefined}
          />
        );
      })}
    </div>
  );
}
