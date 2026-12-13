import { Alert } from "@/components/Alert";
import FileViewer from "@/components/FileViewer";
import { PageHead } from "@/components/Layout/PageHead";
import { useMarketRulesPolicy } from "@/hooks/useMarketRulesPolicy";
import { DEFAULT_CHAIN } from "@/lib/chains";
import type { SupportedChain } from "@seer-pm/sdk";
import { useAccount } from "wagmi";

export default function RulesPolicyPage() {
  const { chainId = DEFAULT_CHAIN, chain } = useAccount();
  const { data: marketRulesPolicy } = useMarketRulesPolicy(chainId as SupportedChain);

  if (!marketRulesPolicy)
    return (
      <div className="if-main pg">
        <PageHead title="Market rules policy" />
        <Alert type="warning">Market Rules Policy not found for {chain?.name ?? `chain ${chainId}`}.</Alert>
      </div>
    );
  return (
    <div className="if-main pg">
      <PageHead title="Market rules policy" />
      <FileViewer url={marketRulesPolicy} />
    </div>
  );
}
