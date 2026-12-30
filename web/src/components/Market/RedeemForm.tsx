import Button from "@/components/Form/Button";
import { useRedeemPositions } from "@/hooks/useRedeemPositions";
import { getSplitMergeRedeemCollateral, useSelectedCollateral } from "@/hooks/useSelectedCollateral";
import { displayBalance } from "@/lib/utils";
import { useMarketPositions, useTokensInfo, useWinningPositions } from "@seer-pm/react";
import { getActivePrimaryCollateral } from "@seer-pm/sdk";
import { Market } from "@seer-pm/sdk";
import { getRedeemRouter } from "@seer-pm/sdk";
import { useForm } from "react-hook-form";
import { Address, zeroAddress } from "viem";
import { ApproveButton } from "../Form/ApproveButton";
import { SwitchChainButtonWrapper } from "../Form/SwitchChainButtonWrapper";
import { AltCollateralSelect } from "./AltCollateralSelect";
import { SummaryRow } from "./SwapTokens/components/TradeFields";

export interface RedeemFormValues {
  useAltCollateral: boolean;
  isRedeemToParentCollateral: boolean;
}

interface RedeemFormProps {
  account?: Address;
  market: Market;
  successCallback?: () => void;
}

export function RedeemForm({ account, market, successCallback }: RedeemFormProps) {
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

  const selectedCollateral = useSelectedCollateral(market, useAltCollateral);

  const router = getRedeemRouter(isRedeemToParentCollateral && isParentPayoutReported, market);

  // The winning positions wait for the account's, and never load when it holds none
  const { data: positions = [], isPending: isPositionsPending } = useMarketPositions(account, market);
  const { data: winningPositionsData, isPending } = useWinningPositions(account, market);
  const { winningPositions = [], winningOutcomeIndexes = [] } = winningPositionsData || {};

  const { data: tokensInfo = [] } = useTokensInfo(
    winningPositions.map((wp) => wp.tokenId),
    market.chainId,
  );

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
    await redeemPositions.mutateAsync({
      market: market,
      parentOutcome: market.parentOutcome,
      outcomeIndexes: winningOutcomeIndexes,
      amounts: redeemAmounts,
      isRedeemToParentCollateral: isParentPayoutReported && values.isRedeemToParentCollateral,
      collateralToken: getSplitMergeRedeemCollateral(market, selectedCollateral, useAltCollateral),
    });
  };
  if (isPositionsPending || (positions.length > 0 && isPending)) {
    return <div className="shimmer-container w-full h-6"></div>;
  }

  if (winningOutcomeIndexes.length === 0) {
    return <p className="mk-tnote">There is nothing to redeem.</p>;
  }
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mk-tform">
      <div className="mk-tquote">
        {winningPositions.map((position, index) => (
          <SummaryRow
            key={position.tokenId}
            label={tokensInfo[index]?.symbol ?? market.outcomes[Number(winningOutcomeIndexes[index])]}
          >
            {displayBalance(position.balance, 18)}
          </SummaryRow>
        ))}
        {market.type === "Generic" && !isChild && (
          <div className="mk-trow is-center">
            <span>Receive in</span>
            <AltCollateralSelect
              market={market}
              selected={selectedCollateral}
              onChange={(value) => setValue("useAltCollateral", value)}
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
