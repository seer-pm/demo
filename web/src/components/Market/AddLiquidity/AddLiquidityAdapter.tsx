import Button from "@/components/Form/Button";
import { useCheck7702Support } from "@/hooks/useCheck7702Support";
import { toastifyTx } from "@/lib/toastify";
import {
  V4_TICK_SPACING,
  getLiquidityUrl,
  getSwaprPoolParams,
  marketSupportsSwaprLiquidity,
} from "@seer-pm/order-book";
import {
  OUTCOME_TOKEN_DECIMALS,
  SWAPR_TICK_SPACING,
  computeSwaprPositionAmounts,
  getOutcomePriceAtTick,
  getStartingPoolState,
  probabilityRangeToTicks,
} from "@seer-pm/order-book/v4";
import { useTokenBalance, useTokensInfo } from "@seer-pm/react";
import { useAddSwaprLiquidity, useSwaprPoolState } from "@seer-pm/react/hooks/useAddSwaprLiquidity";
import { computeV4DerivedAmounts, useAddV4Liquidity } from "@seer-pm/react/hooks/useAddV4Liquidity";
import { useOrderBookPoolParams, useV4PoolState } from "@seer-pm/react/hooks/useIsOrderBookPoolInitialized";
import { type Market, getActivePrimaryCollateral, getPoolExplorerUrl } from "@seer-pm/sdk";
import { useCallback, useMemo } from "react";
import { formatUnits, parseUnits } from "viem";
import { useAccount } from "wagmi";
import { AddLiquidityForm, type AddLiquidityFormValues } from "./AddLiquidityForm";
import { SwaprPositionsList } from "./SwaprPositionsList";
import { V4PositionsList } from "./V4PositionsList";

interface AddLiquidityAdapterProps {
  market: Market;
  outcomeIndex: number;
  closeModal: () => void;
  hideReturnButton?: boolean;
}

/**
 * In-app concentrated liquidity for an outcome pool: the Uniswap V4 order book pool on Ethereum,
 * Optimism and Base, the Swapr (Algebra) pool on Gnosis. Both price outcomes 0 to 1 on a tick grid,
 * so the form and its range math are shared; only the pool reads, the tick spacing and the mint differ.
 */
export function AddLiquidityAdapter({ market, outcomeIndex, closeModal, hideReturnButton }: AddLiquidityAdapterProps) {
  const { address } = useAccount();
  const isSwapr = marketSupportsSwaprLiquidity(market);
  const supports7702 = useCheck7702Support();

  const v4PoolParams = useOrderBookPoolParams(market, outcomeIndex);
  // One read gives both whether the pool exists (null when it does not) and its price, so a pool shown
  // as existing always carries the price its amounts are quoted at.
  const v4PoolState = useV4PoolState(market, outcomeIndex);
  const addV4Liquidity = useAddV4Liquidity(toastifyTx, supports7702);

  const swaprPoolState = useSwaprPoolState(market, outcomeIndex);
  const addSwaprLiquidity = useAddSwaprLiquidity(toastifyTx, supports7702);

  const poolParams = isSwapr ? getSwaprPoolParams(market, outcomeIndex) : v4PoolParams;
  const poolStatus = isSwapr ? swaprPoolState : v4PoolState;
  // Without a successful read the pool may well exist, so it is not offered for creation: a failed
  // first read shows an error, and a read not done yet (loading, or paused offline) shows as pending.
  // Only a successful `null` means there is no pool.
  const poolStatusFailed = poolStatus.isError && poolStatus.data === undefined;
  const isPoolStatusLoading = poolStatus.data === undefined && !poolStatusFailed;
  // A failed refetch keeps its old data. That data may be the quote a mint just failed with, so the
  // form stays up with what the user typed but cannot submit until a retry reads the pool again.
  const isRefreshFailed = poolStatus.isError && poolStatus.data !== undefined;
  const poolState = poolStatus.data ?? undefined;
  const isPoolInitialized = poolState !== undefined;
  // The submit also waits while the pool is being reread, so it never sends a quote that a pending
  // refresh is about to replace; a read paused offline or failed blocks it without a spinner.
  const isSubmitting = (isSwapr ? addSwaprLiquidity.isPending : addV4Liquidity.isPending) || poolStatus.isFetching;
  const isSubmitBlocked = poolStatus.isPaused || isRefreshFailed;
  const tickSpacing = isSwapr ? (swaprPoolState.data?.tickSpacing ?? SWAPR_TICK_SPACING) : V4_TICK_SPACING;

  const outcomeTokenAddress = market.wrappedTokens[outcomeIndex];
  const outcomeIsToken0 = poolParams?.outcomeIsToken0 ?? true;
  const fallbackCollateral = getActivePrimaryCollateral(market.chainId);
  const collateralAddress = poolParams
    ? outcomeIsToken0
      ? poolParams.token1
      : poolParams.token0
    : fallbackCollateral.address;

  const { data: outcomeBalance = 0n } = useTokenBalance(address, outcomeTokenAddress, market.chainId);
  const { data: collateralBalance = 0n } = useTokenBalance(address, collateralAddress, market.chainId);
  const { data: tokensInfo = [] } = useTokensInfo([outcomeTokenAddress, collateralAddress], market.chainId);

  const currentTick = poolState?.tick;
  const currentPrice = useMemo(
    () => (currentTick === undefined ? undefined : getOutcomePriceAtTick(currentTick, outcomeIsToken0)),
    [currentTick, outcomeIsToken0],
  );

  const outcome = {
    symbol: tokensInfo[0]?.symbol ?? "Outcome",
    decimals: tokensInfo[0]?.decimals ?? OUTCOME_TOKEN_DECIMALS,
    balance: outcomeBalance,
  };
  const collateral = {
    symbol: tokensInfo[1]?.symbol ?? fallbackCollateral.symbol,
    decimals: tokensInfo[1]?.decimals ?? fallbackCollateral.decimals,
    balance: collateralBalance,
  };
  const token0Info = {
    address: poolParams?.token0 ?? outcomeTokenAddress,
    ...(outcomeIsToken0 ? outcome : collateral),
  };
  const token1Info = {
    address: poolParams?.token1 ?? collateralAddress,
    ...(outcomeIsToken0 ? collateral : outcome),
  };

  // Hooks stay above the early return so their order never changes between renders.
  const computeDerived = useCallback(
    (values: AddLiquidityFormValues, editedField: "amount0" | "amount1") => {
      const amount0 =
        editedField === "amount0" && values.amount0 ? parseUnits(values.amount0, token0Info.decimals) : undefined;
      const amount1 =
        editedField === "amount1" && values.amount1 ? parseUnits(values.amount1, token1Info.decimals) : undefined;
      const initialPrice = isPoolInitialized ? undefined : values.initialPrice;
      const poolSqrtPriceX96 = isPoolInitialized ? poolState?.sqrtPriceX96 : undefined;

      let derived: { amount0: bigint; amount1: bigint };
      if (isSwapr) {
        const sqrtPriceX96 =
          poolSqrtPriceX96 ??
          (initialPrice === undefined
            ? undefined
            : getStartingPoolState(initialPrice, outcomeIsToken0, tickSpacing).sqrtPriceX96);
        if (sqrtPriceX96 === undefined) {
          throw new Error("initialPrice is required when pool is not initialized");
        }
        derived = computeSwaprPositionAmounts({
          chainId: market.chainId,
          token0: token0Info.address,
          token1: token1Info.address,
          sqrtPriceX96,
          ...probabilityRangeToTicks(values.minPrice, values.maxPrice, outcomeIsToken0, tickSpacing),
          amount0,
          amount1,
          token0Decimals: token0Info.decimals,
          token1Decimals: token1Info.decimals,
        });
      } else {
        derived = computeV4DerivedAmounts(market, outcomeIndex, {
          minPrice: values.minPrice,
          maxPrice: values.maxPrice,
          amount0,
          amount1,
          initialPrice,
          poolSqrtPriceX96,
          token0Decimals: token0Info.decimals,
          token1Decimals: token1Info.decimals,
        });
      }

      return {
        ...values,
        amount0:
          editedField === "amount0"
            ? values.amount0
            : derived.amount0 > 0n
              ? formatUnits(derived.amount0, token0Info.decimals)
              : "",
        amount1:
          editedField === "amount1"
            ? values.amount1
            : derived.amount1 > 0n
              ? formatUnits(derived.amount1, token1Info.decimals)
              : "",
      };
    },
    [
      market,
      outcomeIndex,
      isSwapr,
      outcomeIsToken0,
      tickSpacing,
      isPoolInitialized,
      poolState?.sqrtPriceX96,
      token0Info.address,
      token1Info.address,
      token0Info.decimals,
      token1Info.decimals,
    ],
  );

  if (!poolParams) {
    return null;
  }

  if (poolStatusFailed) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-[14px] text-error-primary">Could not load the pool status.</p>
        <Button text="Retry" variant="secondary" type="button" onClick={() => poolStatus.refetch()} />
        {!hideReturnButton && (
          <div>
            <Button text="Return" variant="secondary" type="button" onClick={closeModal} />
          </div>
        )}
      </div>
    );
  }

  const handleSubmit = async (values: AddLiquidityFormValues) => {
    if (!address) {
      throw new Error("Connect your wallet");
    }

    const params = {
      market,
      outcomeIndex,
      account: address,
      minPrice: values.minPrice,
      maxPrice: values.maxPrice,
      amount0: parseUnits(values.amount0 || "0", token0Info.decimals),
      amount1: parseUnits(values.amount1 || "0", token1Info.decimals),
      ...(isPoolInitialized || values.initialPrice === undefined ? {} : { initialPrice: values.initialPrice }),
    };

    if (isSwapr) {
      const sqrtPriceX96 = isPoolInitialized
        ? poolState?.sqrtPriceX96
        : values.initialPrice !== undefined
          ? getStartingPoolState(values.initialPrice, outcomeIsToken0, tickSpacing).sqrtPriceX96
          : undefined;
      if (sqrtPriceX96 === undefined) {
        throw new Error("Pool price unavailable");
      }
      await addSwaprLiquidity.mutateAsync({
        ...params,
        quote: { poolInitialized: isPoolInitialized, sqrtPriceX96, tickSpacing },
        token0Decimals: token0Info.decimals,
        token1Decimals: token1Info.decimals,
      });
    } else {
      await addV4Liquidity.mutateAsync({ ...params, quotedSqrtPriceX96: poolState?.sqrtPriceX96 });
    }
  };

  return (
    <div className="space-y-8">
      {isSwapr ? (
        <SwaprPositionsList
          market={market}
          outcomeIndex={outcomeIndex}
          poolState={swaprPoolState.data}
          outcomeIsToken0={outcomeIsToken0}
          token0={token0Info}
          token1={token1Info}
        />
      ) : (
        <V4PositionsList
          market={market}
          outcomeIndex={outcomeIndex}
          poolState={v4PoolState.data ?? null}
          outcomeIsToken0={outcomeIsToken0}
          token0={token0Info}
          token1={token1Info}
        />
      )}
      {isRefreshFailed && (
        <div className="flex items-center justify-between gap-4">
          <p className="text-[14px] text-error-primary">Could not refresh the pool price.</p>
          <Button
            text="Retry"
            size="small"
            variant="secondary"
            type="button"
            isLoading={poolStatus.isFetching}
            onClick={() => poolStatus.refetch()}
          />
        </div>
      )}
      <AddLiquidityForm
        chainId={market.chainId}
        token0={token0Info}
        token1={token1Info}
        outcomeIsToken0={outcomeIsToken0}
        currentPrice={currentPrice}
        currentSqrtPriceX96={poolState?.sqrtPriceX96}
        tickSpacing={tickSpacing}
        isPoolInitialized={isPoolInitialized}
        isPoolStatusLoading={isPoolStatusLoading}
        poolLiquidity={poolState?.liquidity}
        isSubmitting={isSubmitting}
        isSubmitBlocked={isSubmitBlocked}
        onComputeDerivedAmount={computeDerived}
        onSubmit={handleSubmit}
        closeModal={closeModal}
        hideReturnButton={hideReturnButton}
        poolLabel={isSwapr ? "Swapr pool" : "Uniswap V4 pool"}
        poolUrl={
          isSwapr
            ? swaprPoolState.data
              ? getPoolExplorerUrl(market.chainId, swaprPoolState.data.pool)
              : undefined
            : getLiquidityUrl(market, outcomeIndex, { isPoolInitialized })
        }
      />
    </div>
  );
}
