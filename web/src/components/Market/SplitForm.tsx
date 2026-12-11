import Button from "@/components/Form/Button";
import Input from "@/components/Form/Input";
import AltCollateralSwitch from "@/components/Market/AltCollateralSwitch";
import { getSplitMergeRedeemCollateral, useSelectedCollateral } from "@/hooks/useSelectedCollateral";
import { useSplitPosition } from "@/hooks/useSplitPosition";
import { NOT_ENOUGH_BALANCE_ERROR } from "@/lib/form-errors";
import { displayBalance } from "@/lib/utils";
import { useTokenBalance } from "@seer-pm/react";
import { Market } from "@seer-pm/sdk";
import { NATIVE_TOKEN, getRouterAddress } from "@seer-pm/sdk";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { Address, formatUnits, parseUnits } from "viem";
import { ApproveButton } from "../Form/ApproveButton";
import { SwitchChainButtonWrapper } from "../Form/SwitchChainButtonWrapper";
import { TokenImage } from "./SwapTokens/TokenSelector";

export interface SplitFormValues {
  amount: string;
  useAltCollateral: boolean;
}

interface SplitFormProps {
  account?: Address;
  market: Market;
}

export function SplitForm({ account, market }: SplitFormProps) {
  const router = getRouterAddress(market);

  const useFormReturn = useForm<SplitFormValues>({
    mode: "all",
    defaultValues: {
      amount: "",
      useAltCollateral: false,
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
  const { data: balance = BigInt(0), isFetching: isFetchingBalance } = useTokenBalance(
    account,
    selectedCollateral?.address,
    market.chainId,
  );

  const parsedAmount = parseUnits(amount ?? "0", selectedCollateral.decimals);

  useEffect(() => {
    dirtyFields["amount"] && trigger("amount");
  }, [balance, useAltCollateral]);

  const {
    splitPosition,
    approvals: { data: missingApprovals = [], isLoading: isLoadingApprovals },
  } = useSplitPosition(
    {
      tokensAddresses: selectedCollateral.address !== NATIVE_TOKEN ? [selectedCollateral.address] : [],
      account,
      spender: router,
      amounts: parsedAmount,
      chainId: market.chainId,
    },
    () => {
      reset();
    },
  );

  const onSubmit = async (/*values: SplitFormValues*/) => {
    await splitPosition.mutateAsync({
      router: router,
      market: market,
      collateralToken: getSplitMergeRedeemCollateral(market, selectedCollateral, useAltCollateral),
      outcomeSlotCount: market.outcomes.length,
      amount: parsedAmount,
    });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mk-tform">
      <div className="mk-tbox is-clickable" onClick={() => setFocus("amount")}>
        <label className="mk-tlabel" htmlFor="mk-mint-amount">
          You deposit
        </label>
        <div className="flex justify-between items-start gap-2">
          <div className="min-w-0 flex-1">
            <Input
              id="mk-mint-amount"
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
                  if (parseUnits(String(v), selectedCollateral.decimals) > balance) {
                    return NOT_ENOUGH_BALANCE_ERROR;
                  }

                  return true;
                },
              })}
              className="mk-tamount"
              useFormReturn={useFormReturn}
              errorClassName="mk-terr"
            />
          </div>
          <TokenImage token={selectedCollateral} />
        </div>
        <div className="flex justify-end items-center gap-1">
          {isFetchingBalance ? (
            <div className="shimmer-container w-[80px] h-[13px]" />
          ) : (
            <p className="mk-tbal">
              {displayBalance(balance, selectedCollateral.decimals)} {selectedCollateral.symbol}
            </p>
          )}
          <button
            type="button"
            className="ef-chip mk-tmax"
            onClick={() => {
              setValue("amount", formatUnits(balance, selectedCollateral.decimals), {
                shouldValidate: true,
                shouldDirty: true,
              });
            }}
          >
            Max
          </button>
        </div>
      </div>
      <p className="mk-tnote">You get the same amount of every outcome token.</p>

      <AltCollateralSwitch {...register("useAltCollateral")} market={market} />

      {missingApprovals && (
        <SwitchChainButtonWrapper chainId={market.chainId}>
          {missingApprovals.length === 0 || !isValid ? (
            <Button
              variant="primary"
              type="submit"
              disabled={!isValid || parsedAmount === 0n || splitPosition.isPending || !account}
              isLoading={splitPosition.isPending || isLoadingApprovals}
              text="Mint"
            />
          ) : (
            <ApproveButton
              tokenAddress={missingApprovals[0].address}
              tokenName={missingApprovals[0].name}
              spender={missingApprovals[0].spender}
              amount={parsedAmount}
              chainId={market.chainId}
            />
          )}
        </SwitchChainButtonWrapper>
      )}
    </form>
  );
}
