import { Alert } from "@/components/Alert";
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
    <div className="container mx-auto px-4 py-8 max-w-2xl">
      <h1 className="text-2xl font-bold mb-2">Trade Collateral</h1>
      <p className="text-base-content/70 mb-6">
        Swap between collateral tokens to fund your positions.
        <br />
        On Base or Ethereum: sUSDS ↔ USDC or USDS.
        <br />
        On Optimism: sUSDS ↔ USDC. Larger amounts go through the native bridge with Ethereum.
      </p>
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
