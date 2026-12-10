import { Alert } from "@/components/Alert";
import { PageHead } from "@/components/Layout/PageHead";
import { EthereumConvertWidget } from "@/components/TradeCollateral/EthereumConvertWidget";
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
            <p>
              Swap between collateral tokens to fund your positions: sUSDS ↔ USDC or USDS on Optimism, Base or Ethereum.
            </p>
            <p>On Optimism direct swaps are limited; larger amounts go through the native bridge with Ethereum.</p>
          </>
        }
      />
      {!isSupported ? (
        <Alert type="info">
          Connect to Optimism, Base or Ethereum to trade collateral. On each you can swap sUSDS with USDC or USDS.
        </Alert>
      ) : chainId === mainnet.id ? (
        <EthereumConvertWidget />
      ) : (
        <TradeCollateralWidget chainId={chainId} />
      )}
    </div>
  );
}
