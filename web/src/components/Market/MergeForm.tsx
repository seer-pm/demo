import Button from "@/components/Form/Button";
import Input from "@/components/Form/Input";
import AltCollateralSwitch from "@/components/Market/AltCollateralSwitch";
import { useMergePositions } from "@/hooks/useMergePositions";
import { getSplitMergeRedeemCollateral, useSelectedCollateral } from "@/hooks/useSelectedCollateral";
import { NOT_ENOUGH_BALANCE_ERROR } from "@/lib/form-errors";
import { displayBalance } from "@/lib/utils";
import { useTokenBalance, useTokenBalances } from "@seer-pm/react";
import { useTokensInfo } from "@seer-pm/react";
import { Market } from "@seer-pm/sdk";
import { getRouterAddress } from "@seer-pm/sdk";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { Address, formatUnits, parseUnits } from "viem";
import { ApproveButton } from "../Form/ApproveButton";
import { SwitchChainButtonWrapper } from "../Form/SwitchChainButtonWrapper";

export interface MergeFormValues {
  amount: string;
  useAltCollateral: boolean;
}

interface MergeFormProps {
  account?: Address;
  market: Market;
}

function getMergePositions(market: Market, useAltCollateral: boolean): Address[] {
  if (market.type === "Generic") {
    return market.wrappedTokens;
  }

  // in a futarchy market we merge the first or the last two tokens
  return !useAltCollateral
    ? [market.wrappedTokens[0], market.wrappedTokens[1]]
    : [market.wrappedTokens[2], market.wrappedTokens[3]];
}

export function MergeForm({ account, market }: MergeFormProps) {
  const router = getRouterAddress(market);

  const { data: balances, isLoading: isLoadingBalances } = useTokenBalances(
    account,
    market.wrappedTokens,
    market.chainId,
  );
  const { data: tokensInfo = [], isLoading: isLoadingInfo } = useTokensInfo(market.wrappedTokens, market.chainId);
  const isLoading = isLoadingBalances || isLoadingInfo;
  const useFormReturn = useForm<MergeFormValues>({
    mode: "all",
    defaultValues: {
      amount: "",
    },
  });

  const {
    register,
    reset,
    formState: { isValid, dirtyFields },
    handleSubmit,
    watch,
    trigger,
    setValue,
    setFocus,
  } = useFormReturn;

  const [useAltCollateral, amount] = watch(["useAltCollateral", "amount"]);

  const selectedCollateral = useSelectedCollateral(market, useAltCollateral);
  const { data: balance = BigInt(0) } = useTokenBalance(account, selectedCollateral?.address, market.chainId);

  const parsedAmount = parseUnits(amount ?? "0", selectedCollateral.decimals);

  useEffect(() => {
    dirtyFields["amount"] && trigger("amount");
  }, [balance]);

  const {
    mergePositions,
    approvals: { data: missingApprovals = [], isLoading: isLoadingApprovals },
  } = useMergePositions(
    {
      tokensAddresses: getMergePositions(market, useAltCollateral),
      account,
      spender: router,
      amounts: parsedAmount,
      chainId: market.chainId,
    },
    () => {
      reset();
    },
  );

  const onSubmit = async (/*values: MergeFormValues*/) => {
    await mergePositions.mutateAsync({
      router,
      market: market,
      amount: parsedAmount,
      collateralToken: getSplitMergeRedeemCollateral(market, selectedCollateral, useAltCollateral),
    });
  };

  const maxPositionAmount = balances?.reduce((min, curr) => (min < curr ? min : curr), balances?.[0] ?? 0n) ?? 0n;
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mk-tform">
      <div className="mk-tbox is-clickable" onClick={() => setFocus("amount")}>
        <label className="mk-tlabel" htmlFor="mk-merge-amount">
          Amount of each outcome token
        </label>
        <Input
          id="mk-merge-amount"
          autoComplete="off"
          type="number"
          min="0"
          step="any"
          placeholder="0"
          {...register("amount", {
            required: "This field is required.",
            validate: (v) => {
              if (Number.isNaN(Number(v)) || Number(v) < 0) {
                return "Amount must be greater than 0.";
              }
              if (parseUnits(String(v), selectedCollateral.decimals) > maxPositionAmount) {
                return NOT_ENOUGH_BALANCE_ERROR;
              }

              return true;
            },
          })}
          className="mk-tamount"
          useFormReturn={useFormReturn}
          errorClassName="mk-terr"
        />
        <div className="flex justify-end items-center gap-1">
          {isLoading ? (
            <div className="shimmer-container w-[80px] h-[13px]" />
          ) : (
            <p className="mk-tbal">up to {displayBalance(maxPositionAmount, 18, true)}</p>
          )}
          <button
            type="button"
            className="ef-chip mk-tmax"
            onClick={() => {
              setValue("amount", formatUnits(maxPositionAmount, selectedCollateral.decimals), {
                shouldValidate: true,
                shouldDirty: true,
              });
            }}
          >
            Max
          </button>
        </div>
      </div>
      <p className="mk-tnote">
        Merging takes an equal number of tokens from each outcome and returns the same amount of{" "}
        {selectedCollateral.symbol}.
      </p>
      {!isLoading && balances && balances.length > 0 && (
        <div className="mk-tquote mk-tbals">
          <p className="mk-tlabel">Your outcome tokens</p>
          {balances.map((balance, index) => (
            <div className="mk-trow" key={tokensInfo?.[index]?.address ?? index}>
              <span>{tokensInfo?.[index]?.symbol}</span>
              <span>{displayBalance(balance, 18, true)}</span>
            </div>
          ))}
        </div>
      )}

      <AltCollateralSwitch {...register("useAltCollateral")} market={market} />

      {missingApprovals && (
        <SwitchChainButtonWrapper chainId={market.chainId}>
          {missingApprovals.length === 0 && (
            <Button
              variant="primary"
              type="submit"
              disabled={!isValid || parsedAmount === 0n || mergePositions.isPending || !account}
              isLoading={mergePositions.isPending || isLoadingApprovals}
              text="Merge"
            />
          )}
          {missingApprovals.length > 0 && parsedAmount <= maxPositionAmount && (
            <div className="space-y-[8px]">
              {missingApprovals.map((approval) => (
                <ApproveButton
                  key={approval.address}
                  tokenAddress={approval.address}
                  tokenName={approval.name}
                  spender={approval.spender}
                  amount={parsedAmount}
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
