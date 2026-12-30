import Button from "@/components/Form/Button";
import Input from "@/components/Form/Input";
import { useCollateralUsd } from "@/hooks/trade/useCollateralUsd";
import { getSplitMergeRedeemCollateral, useSelectedCollateral } from "@/hooks/useSelectedCollateral";
import { useSplitPosition } from "@/hooks/useSplitPosition";
import { NOT_ENOUGH_BALANCE_ERROR } from "@/lib/form-errors";
import { parseAmount } from "@/lib/utils";
import { useTokenBalance } from "@seer-pm/react";
import { Market } from "@seer-pm/sdk";
import { NATIVE_TOKEN, getRouterAddress } from "@seer-pm/sdk";
import { useEffect, useId } from "react";
import { useForm } from "react-hook-form";
import type { Address } from "viem";
import { ApproveButton } from "../Form/ApproveButton";
import { SwitchChainButtonWrapper } from "../Form/SwitchChainButtonWrapper";
import { AltCollateralSelect } from "./AltCollateralSelect";
import { AmountError, BalanceText, QuickAmounts, TradeField } from "./SwapTokens/components/TradeFields";

export interface SplitFormValues {
  amount: string;
  useAltCollateral: boolean;
}

interface SplitFormProps {
  account?: Address;
  market: Market;
}

export function SplitForm({ account, market }: SplitFormProps) {
  const id = useId();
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
    formState: { isValid, dirtyFields, errors },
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

  const usdPerCollateral = useCollateralUsd(selectedCollateral, market.chainId);
  const parsedAmount = parseAmount(amount, selectedCollateral.decimals);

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
      <TradeField
        label="Amount"
        htmlFor={id}
        aside={<BalanceText token={selectedCollateral} balance={balance} isLoading={isFetchingBalance} />}
        onBoxClick={() => setFocus("amount")}
        footer={
          <QuickAmounts
            {...{ amount, balance }}
            token={selectedCollateral}
            usdPerToken={usdPerCollateral}
            onChange={(value) => setValue("amount", value, { shouldValidate: true, shouldDirty: true })}
          />
        }
      >
        <div className="min-w-0 flex-1">
          <Input
            id={id}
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
                if (account && parseAmount(v, selectedCollateral.decimals) > balance) {
                  return NOT_ENOUGH_BALANCE_ERROR;
                }

                return true;
              },
            })}
            className="mk-tamount"
            useFormReturn={useFormReturn}
            errorClassName="hidden"
          />
        </div>
        <AltCollateralSelect
          market={market}
          selected={selectedCollateral}
          onChange={(value) => setValue("useAltCollateral", value, { shouldDirty: true })}
        />
      </TradeField>
      <AmountError message={errors.amount?.message} />

      {missingApprovals && (
        <SwitchChainButtonWrapper chainId={market.chainId}>
          {missingApprovals.length === 0 || !isValid ? (
            <Button
              variant="primary"
              type="submit"
              disabled={!isValid || parsedAmount === 0n || splitPosition.isPending || !account}
              isLoading={splitPosition.isPending || isLoadingApprovals}
              text={parsedAmount > 0n ? "Mint" : "Enter an amount"}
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
