import { Alert } from "@/components/Alert";
import { useCheck7702Support } from "@/hooks/useCheck7702Support";
import { getExitFarmingParams, getWithdrawNftParams } from "@/hooks/useFarmingCenter";
import { toastifyTx } from "@/lib/toastify";
import { SWAPR_FARMING_CENTER_ADDRESS, type SwaprPoolState } from "@seer-pm/order-book";
import { type SwaprPosition, computeSwaprPositionHeld } from "@seer-pm/order-book/v4";
import {
  type RemoveSwaprLiquidityParams,
  SWAPR_POSITION_ACTION_KEY,
  type SwaprPositionPreStep,
  useCollectSwaprFees,
  useRemoveSwaprLiquidity,
  useSwaprFarmKeys,
  useSwaprPositions,
} from "@seer-pm/react/hooks/useSwaprPositions";
import type { Market, SupportedChain } from "@seer-pm/sdk";
import { useMutationState } from "@tanstack/react-query";
import type { Address } from "viem";
import { useAccount } from "wagmi";
import { PositionRow, type TokenDisplay } from "./V4PositionsList";

type TokenWithAddress = TokenDisplay & { address: Address };

/** Why a deposited position's actions are unavailable; `retry` when rereading its farm may fix it. */
type LeaveFarming = { steps: SwaprPositionPreStep[] } | { blocked: string; retry: boolean } | { loading: true };

/**
 * Calls that bring a deposited position back to the owner's wallet, where the PositionManager lets
 * them change it: exit its eternal farm (claiming the rewards) when it is in one, then withdraw the
 * NFT. Custody and the farm count come from the chain; only the farm's key comes from the subgraph.
 */
function getLeaveFarming(
  position: SwaprPosition,
  farmKeys: ReturnType<typeof useSwaprFarmKeys>,
  account: Address,
  chainId: SupportedChain,
): LeaveFarming {
  const { deposit, tokenId } = position;
  if (!deposit) {
    return { steps: [] };
  }
  // Withdrawing needs the position out of every farm, and the app only exits eternal farms.
  if (deposit.inLimitFarming) {
    return { blocked: "This position is in a limit farm. Exit it on Swapr to remove its liquidity.", retry: false };
  }
  const farmingCenter = SWAPR_FARMING_CENTER_ADDRESS;
  const steps: SwaprPositionPreStep[] = [];
  if (deposit.numberOfFarms > 0) {
    // A failed refresh keeps the previous key, which may belong to a farm the position has left, so
    // it is not trusted until a read succeeds again.
    const key = farmKeys.isError ? undefined : farmKeys.data?.[tokenId.toString()];
    if (!key) {
      if (farmKeys.data === undefined && !farmKeys.isError) {
        return { loading: true };
      }
      // Failed, or the subgraph has not indexed the farm the chain says it is in yet.
      return { blocked: "Couldn't load this position's farm.", retry: true };
    }
    steps.push({
      execution: getExitFarmingParams({ farmingCenter, ...key, tokenId, chainId, account }),
      title: "Exiting farming and claiming rewards...",
    });
  }
  steps.push({
    execution: getWithdrawNftParams({ farmingCenter, account, tokenId, chainId }),
    title: "Withdrawing the position from farming...",
  });
  return { steps };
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
  // Read from the mutation cache rather than this component's observers, so an action started before
  // the modal was closed and reopened still locks the rows until it settles and the list is reread.
  const pendingActions = useMutationState({
    filters: { mutationKey: [SWAPR_POSITION_ACTION_KEY], status: "pending" },
    select: (mutation) => mutation.state.variables as Partial<RemoveSwaprLiquidityParams> | undefined,
  });

  const {
    data: positions = [],
    isLoading,
    error,
    refetch,
    isFetching,
  } = useSwaprPositions(market, address, outcomeIndex);
  const farmKeys = useSwaprFarmKeys(
    market.chainId,
    positions.flatMap((position) => ((position.deposit?.numberOfFarms ?? 0) > 0 ? [position.tokenId] : [])),
  );

  if (!address || !poolState) {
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
  // Only actions on this wallet's positions in this pool lock it.
  const sameAddress = (a: Address | undefined, b: Address) => a?.toLowerCase() === b.toLowerCase();
  const poolActions = pendingActions.filter(
    (v) =>
      v?.chainId === market.chainId &&
      sameAddress(v.recipient, address) &&
      sameAddress(v.token0, token0.address) &&
      sameAddress(v.token1, token1.address),
  );
  const isAnyPending = poolActions.length > 0;
  const isPending = (tokenId: bigint, remove: boolean) =>
    poolActions.some((v) => v?.position?.tokenId === tokenId && (v.percentageBps !== undefined) === remove);
  const retryFarm = () => {
    refetch();
    farmKeys.refetch();
  };

  return (
    <div className="space-y-3">
      <div className="font-semibold">Your positions</div>
      {positions.map((position) => {
        const leave = getLeaveFarming(position, farmKeys, address, market.chainId);
        const leaveSteps = "steps" in leave ? leave.steps : undefined;
        const isFarming = (position.deposit?.numberOfFarms ?? 0) > 0;
        const params = { ...context, position, recipient: address };

        let removeNote: string | undefined;
        if (position.deposit) {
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
            canAct={leaveSteps !== undefined && !isAnyPending}
            canCollect={!isAnyPending}
            isRemoving={isPending(position.tokenId, true)}
            isCollecting={isPending(position.tokenId, false)}
            onRemove={(bps, onDone) =>
              leaveSteps &&
              removeLiquidity.mutate({ ...params, percentageBps: bps, preSteps: leaveSteps }, { onSuccess: onDone })
            }
            onCollect={() => collectFees.mutate(params)}
            actionsNote={
              "blocked" in leave && (
                <div className="flex flex-wrap items-center gap-2">
                  <span>{leave.blocked}</span>
                  {leave.retry && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs border border-separator-100"
                      disabled={farmKeys.isFetching || isFetching}
                      onClick={retryFarm}
                    >
                      Retry
                    </button>
                  )}
                </div>
              )
            }
            removeNote={removeNote}
            badge={position.deposit ? (isFarming ? "Farming" : "In farming center") : undefined}
          />
        );
      })}
    </div>
  );
}
