import { Alert } from "@/components/Alert";
import { useCheck7702Support } from "@/hooks/useCheck7702Support";
import { getExitFarmingParams, getWithdrawNftParams } from "@/hooks/useFarmingCenter";
import { toastifyTx } from "@/lib/toastify";
import { SWAPR_FARMING_CENTER_ADDRESS, type SwaprPoolState } from "@seer-pm/order-book";
import { type SwaprPosition, computeSwaprPositionHeld } from "@seer-pm/order-book/v4";
import {
  type EternalFarmingKey,
  type SwaprPositionPreStep,
  useCollectSwaprFees,
  useEternalFarmingKeys,
  useFarmingCenterDeposits,
  useRemoveSwaprLiquidity,
  useSwaprPositions,
} from "@seer-pm/react/hooks/useSwaprPositions";
import type { Market, SupportedChain } from "@seer-pm/sdk";
import type { Address } from "viem";
import { useAccount } from "wagmi";
import { PositionRow, type TokenDisplay } from "./V4PositionsList";

type TokenWithAddress = TokenDisplay & { address: Address };

type LeaveFarming = { steps: SwaprPositionPreStep[] } | { blocked: string | undefined };

/**
 * Calls that bring a deposited position back to the owner's wallet, where the PositionManager lets
 * them change it: exit its eternal farm (claiming the rewards) when it is in one, then withdraw the
 * NFT. Custody and the farm count come from the chain; only the farm's key comes from the subgraph.
 * `blocked` says why the app cannot do it (undefined while the key is still loading).
 */
function getLeaveFarming(
  position: SwaprPosition,
  farmId: string | null | undefined,
  farmKeys: Record<string, EternalFarmingKey> | undefined,
  farmKeysFailed: boolean,
  account: Address,
  chainId: SupportedChain,
): LeaveFarming {
  const { deposit, tokenId } = position;
  if (!deposit) {
    return { steps: [] };
  }
  // Withdrawing needs the position out of every farm, and the app only exits eternal farms.
  if (deposit.inLimitFarming) {
    return { blocked: "This position is in a limit farm. Exit it on Swapr to remove its liquidity." };
  }
  const farmingCenter = SWAPR_FARMING_CENTER_ADDRESS;
  const steps: SwaprPositionPreStep[] = [];
  if (deposit.numberOfFarms > 0) {
    const key = farmId ? farmKeys?.[farmId.toLowerCase()] : undefined;
    if (!key) {
      // The subgraph can trail the chain right after the position entered its farm.
      const isLoadingKey = Boolean(farmId) && farmKeys === undefined && !farmKeysFailed;
      return { blocked: isLoadingKey ? undefined : "Couldn't load this position's farm. Try again in a moment." };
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
  const pool = poolState?.pool;

  const {
    data: deposits = [],
    isError: depositsFailed,
    isFetching: isFetchingDeposits,
    refetch: refetchDeposits,
  } = useFarmingCenterDeposits(market.chainId, pool, address);
  const farmIds = [...new Set(deposits.flatMap((deposit) => (deposit.eternalFarming ? [deposit.eternalFarming] : [])))];
  const { data: farmKeys, isError: farmKeysFailed } = useEternalFarmingKeys(market.chainId, farmIds);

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
    deposits.map((deposit) => BigInt(deposit.id)),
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

  // Without the deposits list, positions in the FarmingCenter are missing, so the gap is said out loud.
  const depositsAlert = depositsFailed && (
    <Alert type="error" title="Couldn't load your farmed positions">
      <div className="space-y-2">
        <p>Positions you deposited for farming may be missing below.</p>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={isFetchingDeposits}
          onClick={() => refetchDeposits()}
        >
          Retry
        </button>
      </div>
    </Alert>
  );

  if (positions.length === 0) {
    return depositsAlert || null;
  }

  const context = {
    chainId: market.chainId,
    token0: token0.address,
    token1: token1.address,
    sqrtPriceX96: poolState.sqrtPriceX96,
    token0Decimals: token0.decimals,
    token1Decimals: token1.decimals,
  };
  // One action at a time across rows: the pending one keeps the rows locked until the list is reread.
  const isAnyPending = removeLiquidity.isPending || collectFees.isPending;

  return (
    <div className="space-y-3">
      <div className="font-semibold">Your positions</div>
      {depositsAlert}
      {positions.map((position) => {
        const farmId = deposits.find((d) => BigInt(d.id) === position.tokenId)?.eternalFarming;
        const leave = getLeaveFarming(position, farmId, farmKeys, farmKeysFailed, address, market.chainId);
        const leaveSteps = "steps" in leave ? leave.steps : undefined;
        const isFarming = (position.deposit?.numberOfFarms ?? 0) > 0;
        const isThisRemoving =
          removeLiquidity.isPending && removeLiquidity.variables?.position.tokenId === position.tokenId;
        const isThisCollecting = collectFees.isPending && collectFees.variables?.position.tokenId === position.tokenId;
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
            isRemoving={isThisRemoving}
            isCollecting={isThisCollecting}
            onRemove={(bps, onDone) =>
              leaveSteps &&
              removeLiquidity.mutate({ ...params, percentageBps: bps, preSteps: leaveSteps }, { onSuccess: onDone })
            }
            onCollect={() => collectFees.mutate(params)}
            actionsNote={"blocked" in leave ? leave.blocked : undefined}
            removeNote={removeNote}
            badge={position.deposit ? (isFarming ? "Farming" : "In farming center") : undefined}
          />
        );
      })}
    </div>
  );
}
