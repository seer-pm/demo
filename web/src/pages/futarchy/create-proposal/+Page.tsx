import { Alert } from "@/components/Alert";
import { PageHead } from "@/components/Layout/PageHead";
import { MarketTypeFormValues, OutcomesFormValues } from "@/components/MarketForm";
import { OutcomesForm } from "@/components/MarketForm/OutcomesForm";
import { PreviewForm } from "@/components/MarketForm/PreviewForm";
import { Steps } from "@/components/Steps";
import { DEFAULT_CHAIN } from "@/lib/chains";
import type { GetTokenResult } from "@seer-pm/react";
import { useTokensInfo } from "@seer-pm/react";
import type { SupportedChain } from "@seer-pm/sdk";
import { MarketTypes } from "@seer-pm/sdk";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Address } from "viem";
import { useAccount } from "wagmi";

enum FormSteps {
  OUTCOMES = 1,
  PREVIEW = 2,
}

function getOutcomes(tokensInfo: GetTokenResult[] | undefined): OutcomesFormValues["outcomes"] {
  if (!tokensInfo) {
    return [];
  }

  return [
    { value: `Yes-${tokensInfo[0]?.symbol}`, token: "", image: "" },
    { value: `No-${tokensInfo[0]?.symbol}`, token: "", image: "" },
    { value: `Yes-${tokensInfo[1]?.symbol}`, token: "", image: "" },
    { value: `No-${tokensInfo[1]?.symbol}`, token: "", image: "" },
  ];
}

function CreateProposal() {
  const { chain, chainId = DEFAULT_CHAIN } = useAccount();
  const [activeStep, setActiveStep] = useState(FormSteps.OUTCOMES);

  const useOutcomesFormReturn = useForm<OutcomesFormValues>({
    mode: "all",
    defaultValues: {
      market: "",
      outcomes: [
        { value: "Yes-Token1", token: "", image: "" },
        { value: "No-Token1", token: "", image: "" },
        { value: "Yes-Token2", token: "", image: "" },
        { value: "No-Token2", token: "", image: "" },
      ],
      lowerBound: { value: 0, token: "" },
      upperBound: { value: 0, token: "" },
      unit: "",
    },
  });

  const collaterals = useOutcomesFormReturn.watch(["collateralToken1", "collateralToken2"]);
  const { data: tokensInfo } = useTokensInfo(collaterals as Address[], chainId as SupportedChain);

  const outcomes = getOutcomes(tokensInfo);

  const goToPrevStep = () => {
    if (activeStep > 1) {
      setActiveStep(activeStep - 1);
    }
  };
  const goToNextStep = () => {
    if (activeStep < FormSteps.PREVIEW) {
      setActiveStep(activeStep + 1);
    }
  };

  const marketTypeValues: MarketTypeFormValues = {
    marketType: MarketTypes.CATEGORICAL,
    marketCategories: ["misc"],
  };

  return (
    <div className="if-main pg-form">
      <PageHead
        title="Create a proposal"
        lede="A futarchy proposal opens two markets: one priced as if it passes, one as if it fails."
      />
      <div className="text-center">
        {!chain && <Alert type="warning">Connect your wallet to a supported network.</Alert>}

        {chain && (
          <>
            {activeStep !== FormSteps.PREVIEW && <Steps activeStep={activeStep} />}

            {activeStep === FormSteps.OUTCOMES && (
              <OutcomesForm
                useFormReturn={useOutcomesFormReturn}
                goToPrevStep={goToPrevStep}
                goToNextStep={goToNextStep}
                marketType={marketTypeValues.marketType}
                isFutarchyMarket={true}
                chainId={chainId as SupportedChain}
              />
            )}

            {activeStep === FormSteps.PREVIEW && (
              <PreviewForm
                marketTypeValues={marketTypeValues}
                outcomesValues={{ ...useOutcomesFormReturn.getValues(), outcomes }}
                chainId={chainId as SupportedChain}
                goToPrevStep={goToPrevStep}
                isFutarchyMarket={true}
                useOutcomesFormReturn={useOutcomesFormReturn}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default CreateProposal;
