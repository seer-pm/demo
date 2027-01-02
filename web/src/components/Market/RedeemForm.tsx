import Button from "@/components/Form/Button";
import { useRedeemPositions } from "@/hooks/useRedeemPositions";
import { getSplitMergeRedeemCollateral, useMarketCollaterals } from "@/hooks/useSelectedCollateral";
import { displayBalance } from "@/lib/utils";
import { useMarketPositions, useWinningPositions } from "@seer-pm/react";
import { getActivePrimaryCollateral } from "@seer-pm/sdk";
import { Market } from "@seer-pm/sdk";
import { getRedeemRouter } from "@seer-pm/sdk";
import { useForm } from "react-hook-form";
import { Address, zeroAddress } from "viem";
import { ApproveButton } from "../Form/ApproveButton";
import { SwitchChainButtonWrapper } from "../Form/SwitchChainButtonWrapper";
import { AltCollateralSelect } from "./AltCollateralSelect";
import { LoadError, SummaryRow } from "./SwapTokens/components/TradeFields";

export interface RedeemFormValues {
  useAltCollateral: boolean;
  isRedeemToParentCollateral: boolean;
}

interface RedeemFormProps {
  account?: Address;
  market: Market;
  successCallback?: () => void;
  onCollateralChange?: (useAltCollateral: boolean) => void;
}

export function RedeemForm({ account, market, successCallback, onCollateralChange }: RedeemFormProps) {
  const { register, handleSubmit, watch, setValue } = useForm<RedeemFormValues>({
    mode: "all",
    defaultValues: {
      useAltCollateral: false,
      isRedeemToParentCollateral: true,
    },
  });
  const [isRedeemToParentCollateral, useAltCollateral] = watch(["isRedeemToParentCollateral", "useAltCollateral"]);
  const isChild = market.parentMarket.id !== zeroAddress;
  const isParentPayoutReported =
    market.parentMarket.payoutReported && market.parentMarket.payoutNumerators[Number(market.parentOutcome)] > 0n;

  const collateralsQuery = useMarketCollaterals(market);
  const selectedCollateral = collateralsQuery.collaterals?.[useAltCollateral ? 1 : 0];

  const router = getRedeemRouter(isRedeemToParentCollateral && isParentPayoutReported, market);

  // The winning positions wait for the account's, and never load when it holds none
  const positionsQuery = useMarketPositions(account, market);
  const winningQuery = useWinningPositions(account, market);
  const { winningPositions = [], winningOutcomeIndexes = [] } = winningQuery.data || {};

  const redeemAmounts = winningPositions.map((wp) => wp.balance);

  const {
    redeemPositions,
    approvals: { data: missingApprovals = [], isLoading: isLoadingApprovals },
  } = useRedeemPositions(
    {
      tokensAddresses: winningPositions.map((wp) => wp.tokenId),
      account,
      spender: router,
      amounts: redeemAmounts,
      chainId: market.chainId,
    },
    successCallback,
  );

  const onSubmit = async (values: RedeemFormValues) => {
    if (!selectedCollateral) return;
    await redeemPositions.mutateAsync({
      market: market,
      parentOutcome: market.parentOutcome,
      outcomeIndexes: winningOutcomeIndexes,
      amounts: redeemAmounts,
      isRedeemToParentCollateral: isParentPayoutReported && values.isRedeemToParentCollateral,
      collateralToken: getSplitMergeRedeemCollateral(market, selectedCollateral, useAltCollateral),
    });
  };

  if (positionsQuery.isLoadingError || winningQuery.isLoadingError || collateralsQuery.isError) {
    return (
      <LoadError
        onRetry={() => {
          if (positionsQuery.isLoadingError) positionsQuery.refetch();
          if (winningQuery.isLoadingError) winningQuery.refetch();
          collateralsQuery.retry();
        }}
      >
        What you can redeem could not be read.
      </LoadError>
    );
  }
  if (
    !selectedCollateral ||
    positionsQuery.isPending ||
    ((positionsQuery.data?.length ?? 0) > 0 && winningQuery.isPending)
  ) {
    return <div className="shimmer-container w-full h-6"></div>;
  }

  if (winningOutcomeIndexes.length === 0) {
    return <p className="mk-tnote">There is nothing to redeem.</p>;
  }
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mk-tform">
      <div className="mk-tquote">
        {/* A proposal redeems both tokens of the winning answer, held or not */}
        {winningPositions
          .filter((position) => position.balance > 0n)
          .map((position) => (
            <SummaryRow key={position.tokenId} label={position.symbol}>
              {displayBalance(position.balance, position.decimals)}
            </SummaryRow>
          ))}
        {market.type === "Generic" && !isChild && (
          <div className="mk-trow is-center">
            <span>Receive in</span>
            <AltCollateralSelect
              market={market}
              selected={selectedCollateral}
              onChange={(value) => {
                setValue("useAltCollateral", value);
                onCollateralChange?.(value);
              }}
            />
          </div>
        )}
      </div>
      {isChild && isParentPayoutReported && (
        <label className="mk-tcheck">
          <input type="checkbox" {...register("isRedeemToParentCollateral")} />
          Redeem all the way to {getActivePrimaryCollateral(market.chainId).symbol} (off: keep the parent market's
          token)
        </label>
      )}

      {missingApprovals && (
        <SwitchChainButtonWrapper chainId={market.chainId}>
          {missingApprovals.length === 0 && (
            <Button
              variant="primary"
              type="submit"
              disabled={redeemPositions.isPending || !account}
              isLoading={redeemPositions.isPending || isLoadingApprovals}
              text="Redeem"
            />
          )}
          {missingApprovals.length > 0 && (
            <div className="space-y-[8px]">
              {missingApprovals.map((approval) => (
                <ApproveButton
                  key={approval.address}
                  tokenAddress={approval.address}
                  tokenName={approval.name}
                  spender={approval.spender}
                  amount={approval.amount}
                  chainId={market.chainId}
                />
              ))}
            </div>
          )}
        </SwitchChainButtonWrapper>
      )}
    </form>
  );
}
