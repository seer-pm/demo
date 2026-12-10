import { Alert } from "@/components/Alert";
import { PageHead } from "@/components/Layout/PageHead";
import { EthereumConvertWidget } from "@/components/TradeCollateral/EthereumConvertWidget";
import { OptimismSwapWidget } from "@/components/TradeCollateral/OptimismSwapWidget";
import { TradeCollateralWidget } from "@/components/TradeCollateral/TradeCollateralWidget";
import { base, filterChain, mainnet, optimism } from "@/lib/chains";
import { SupportedChain } from "@seer-pm/sdk";
import { useAccount } from "wagmi";

const COLLATERAL_CHAINS: SupportedChain[] = [base.id, optimism.id, mainnet.id];

export default function TradeCollateralPage() {
  const { chainId: _chainId } = useAccount();
  const chainId = filterChain(_chainId);

  const isSupported = COLLATERAL_CHAINS.includes(chainId);

  return (
    <div className="if-main">
      <PageHead
        title="Trade collateral"
        lede={
          <>
            <p>Swap between collateral tokens to fund your positions.</p>
            <p>On Base or Ethereum: sUSDS ↔ USDC or USDS. On Optimism: sUSDS ↔ USDC.</p>
          </>
        }
      />
      {!isSupported ? (
        <Alert type="info">
          Connect to Optimism, Base or Ethereum to trade collateral. On Base and Ethereum you can swap sUSDS with USDC
          or USDS, on Optimism with USDC.
        </Alert>
      ) : chainId === mainnet.id ? (
        <EthereumConvertWidget />
      ) : chainId === optimism.id ? (
        <OptimismSwapWidget />
      ) : (
        <TradeCollateralWidget chainId={chainId} />
      )}
    </div>
  );
}
