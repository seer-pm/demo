import { useMarketCollaterals } from "@/hooks/useSelectedCollateral";
import { getTokenActionsCopy } from "@/lib/trade-widget";
import { type Market, MarketStatus, getMarketStatus } from "@seer-pm/sdk";
import { useEffect, useState } from "react";
import { useAccount } from "wagmi";
import { SwitchChainButtonWrapper } from "../Form/SwitchChainButtonWrapper";
import { MergeForm } from "./MergeForm";
import { RedeemForm } from "./RedeemForm";
import { SplitForm } from "./SplitForm";
import { LoadError } from "./SwapTokens/components/TradeFields";

const ACTIONS = { mint: "Mint", merge: "Merge", redeem: "Redeem" };
type TokenAction = keyof typeof ACTIONS;

/**
 * The foot of the trade panel: minting, merging and redeeming, opened in place, and adding liquidity. A resolved
 * market has nothing left to trade, so it starts with Redeem open.
 */
export function TokenActions({
  market,
  liquidity,
}: {
  market: Market;
  /** A form in the app, or the pool's page elsewhere */
  liquidity: { onClick: () => void } | { href: string } | undefined;
}) {
  const { address: account } = useAccount();
  const { collaterals, isError, retry } = useMarketCollaterals(market);
  const [useAltCollateral, setUseAltCollateral] = useState(false);
  const isClosed = getMarketStatus(market) === MarketStatus.CLOSED;
  const [action, setAction] = useState<TokenAction | undefined>(isClosed ? "redeem" : undefined);
  useEffect(() => {
    if (isClosed) setAction("redeem");
  }, [isClosed]);
  // Each form starts on the main collateral
  useEffect(() => setUseAltCollateral(false), [action]);

  const copy =
    collaterals &&
    getTokenActionsCopy(
      market,
      collaterals.map((token) => token.symbol),
      useAltCollateral && market.type === "Generic" ? collaterals[1].symbol : undefined,
    );

  return (
    <div className="mk-tacts">
      <fieldset className="mk-tacts-row" aria-label="More actions">
        {(Object.keys(ACTIONS) as TokenAction[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-expanded={action === key}
            onClick={() => setAction(action === key ? undefined : key)}
          >
            {ACTIONS[key]}
          </button>
        ))}
        {liquidity &&
          ("href" in liquidity ? (
            <a href={liquidity.href} target="_blank" rel="noopener noreferrer">
              Liquidity ↗
            </a>
          ) : (
            <button type="button" onClick={liquidity.onClick}>
              Liquidity
            </button>
          ))}
      </fieldset>
      {action && !copy && (
        <div className="mk-tacts-body">
          {isError ? (
            <LoadError onRetry={retry}>This market's collateral could not be read.</LoadError>
          ) : (
            <div className="shimmer-container w-full h-6" />
          )}
        </div>
      )}
      {action && copy && (
        <section className="mk-tacts-body" key={action} aria-label={copy[action].title}>
          <div>
            <p className="mk-tacts-t">{copy[action].title}</p>
            <p>{copy[action].text}</p>
          </div>
          {action === "mint" && (
            <SplitForm {...{ account, market, collaterals }} onCollateralChange={setUseAltCollateral} />
          )}
          {action === "merge" && (
            <MergeForm {...{ account, market, collaterals }} onCollateralChange={setUseAltCollateral} />
          )}
          {action === "redeem" &&
            (isClosed && !account ? (
              <>
                <p className="mk-tnote">Connect your wallet to see what you can redeem.</p>
                <SwitchChainButtonWrapper chainId={market.chainId}>{null}</SwitchChainButtonWrapper>
              </>
            ) : isClosed ? (
              <RedeemForm account={account} market={market} onCollateralChange={setUseAltCollateral} />
            ) : (
              <p className="mk-tnote">Redemptions open once the answer is final.</p>
            ))}
        </section>
      )}
    </div>
  );
}
