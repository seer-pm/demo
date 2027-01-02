import Button from "@/components/Form/Button";
import Input from "@/components/Form/Input";
import { useConvertToAssets } from "@/hooks/trade/useShareAssetRatio";
import { useMergePositions } from "@/hooks/useMergePositions";
import { getSplitMergeRedeemCollateral } from "@/hooks/useSelectedCollateral";
import { NOT_ENOUGH_BALANCE_ERROR } from "@/lib/form-errors";
import { displayBalance, parseAmount } from "@/lib/utils";
import { useTokenBalances } from "@seer-pm/react";
import { useTokensInfo } from "@seer-pm/react";
import type { Market, Token } from "@seer-pm/sdk";
import { getActivePrimaryCollateral, getRouterAddress } from "@seer-pm/sdk";
import { useEffect, useId } from "react";
import { useForm } from "react-hook-form";
import { type Address, parseUnits } from "viem";
import { ApproveButton } from "../Form/ApproveButton";
import { SwitchChainButtonWrapper } from "../Form/SwitchChainButtonWrapper";
import { AltCollateralSelect } from "./AltCollateralSelect";
import { AmountError, Loading, QuickAmounts, TradeField } from "./SwapTokens/components/TradeFields";

export interface MergeFormValues {
  amount: string;
  useAltCollateral: boolean;
}

interface MergeFormProps {
  account?: Address;
  market: Market;
  /** The main collateral of a set and the other one it can be made of */
  collaterals: [Token, Token];
  onCollateralChange: (useAltCollateral: boolean) => void;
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

export function MergeForm({ account, market, collaterals, onCollateralChange }: MergeFormProps) {
  const id = useId();
  const router = getRouterAddress(market);

  const useFormReturn = useForm<MergeFormValues>({
    mode: "all",
    defaultValues: {
      amount: "",
      useAltCollateral: false,
    },
  });

  const {
    register,
    resetField,
    formState: { isValid, dirtyFields, errors },
    handleSubmit,
    watch,
    trigger,
    setValue,
    setFocus,
  } = useFormReturn;

  const [useAltCollateral, amount] = watch(["useAltCollateral", "amount"]);

  const selectedCollateral = collaterals[useAltCollateral ? 1 : 0];
  const collateralToken = getSplitMergeRedeemCollateral(market, selectedCollateral, useAltCollateral);
  const parsedAmount = parseAmount(amount, selectedCollateral.decimals);

  const positions = getMergePositions(market, useAltCollateral);
  const { data: balances, isLoading: isLoadingBalances } = useTokenBalances(account, positions, market.chainId);
  const { data: tokensInfo = [], isLoading: isLoadingInfo } = useTokensInfo(positions, market.chainId);
  const isLoading = isLoadingBalances || isLoadingInfo;
  const fullSets = balances?.reduce((min, curr) => (min < curr ? min : curr), balances[0] ?? 0n) ?? 0n;

  // Without a collateral token the router redeems the primary collateral for what it is worth in the other one
  const isConverted = market.type === "Generic" && collateralToken === undefined;
  const { data: worth } = useConvertToAssets(
    isConverted ? parsedAmount || parseUnits("1", selectedCollateral.decimals) : 0n,
    market.chainId,
  );
  const note = (() => {
    if (!isConverted) return `You get the same amount of ${selectedCollateral.symbol}`;
    const primary = getActivePrimaryCollateral(market.chainId).symbol;
    if (worth === undefined) return `You get what the ${primary} is worth in ${selectedCollateral.symbol}`;
    const value = `about ${displayBalance(worth, selectedCollateral.decimals)} ${selectedCollateral.symbol}`;
    return parsedAmount > 0n
      ? `You get ${value}, what ${displayBalance(parsedAmount, selectedCollateral.decimals)} ${primary} is worth`
      : `Each set gives ${value}, what 1 ${primary} is worth`;
  })();

  useEffect(() => {
    dirtyFields["amount"] && trigger("amount");
  }, [fullSets]);

  const {
    mergePositions,
    approvals: { data: missingApprovals = [], isLoading: isLoadingApprovals },
  } = useMergePositions(
    {
      tokensAddresses: positions,
      account,
      spender: router,
      amounts: parsedAmount,
      chainId: market.chainId,
    },
    () => {
      resetField("amount");
    },
  );

  const onSubmit = async (/*values: MergeFormValues*/) => {
    await mergePositions.mutateAsync({
      router,
      market: market,
      amount: parsedAmount,
      collateralToken,
    });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mk-tform">
      <TradeField
        label="Sets to merge"
        htmlFor={id}
        aside={
          account && isLoading ? (
            <Loading width={80} />
          ) : (
            `Full sets: ${account ? displayBalance(fullSets, selectedCollateral.decimals) : "—"}`
          )
        }
        onBoxClick={() => setFocus("amount")}
        footer={
          <QuickAmounts
            amount={amount}
            balance={fullSets}
            token={selectedCollateral}
            usdPerToken={undefined}
            unit="full sets"
            note={note}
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
                if (account && parseAmount(v, selectedCollateral.decimals) > fullSets) {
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
          onChange={(value) => {
            setValue("useAltCollateral", value, { shouldDirty: true });
            onCollateralChange(value);
          }}
        />
      </TradeField>
      {account && !isLoading && balances && balances.length > 0 && (
        <details className="mk-tdetails">
          <summary>Your shares of each outcome</summary>
          <div className="mk-tbals">
            {balances.map((balance, index) => (
              <div className="mk-trow" key={positions[index]}>
                <span>{tokensInfo[index]?.symbol}</span>
                <span>{displayBalance(balance, selectedCollateral.decimals)}</span>
              </div>
            ))}
          </div>
        </details>
      )}
      <AmountError message={errors.amount?.message} />

      {missingApprovals && (
        <SwitchChainButtonWrapper chainId={market.chainId}>
          {missingApprovals.length === 0 && (
            <Button
              variant="primary"
              type="submit"
              disabled={!isValid || parsedAmount === 0n || mergePositions.isPending || !account}
              isLoading={mergePositions.isPending || isLoadingApprovals}
              text={parsedAmount > 0n ? "Merge" : "Enter an amount"}
            />
          )}
          {missingApprovals.length > 0 && parsedAmount <= fullSets && (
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
