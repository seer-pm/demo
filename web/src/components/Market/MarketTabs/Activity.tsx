import { Alert } from "@/components/Alert";
import { DisplayName } from "@/components/DisplayName";
import { Link } from "@/components/Link";
import { useMarketHolders } from "@/hooks/useMarketHolders";
import { SUPPORTED_CHAINS } from "@/lib/chains";
import { ExternalLinkIcon } from "@/lib/icons";
import { paths } from "@/lib/paths";
import { displayBalance, displayNumber, isTwoStringsEqual } from "@/lib/utils";
import { getActivePrimaryCollateral } from "@seer-pm/sdk";
import { Market } from "@seer-pm/sdk";
import type { TransactionData } from "@seer-pm/sdk";
import { format } from "date-fns";
import { useMemo, useState } from "react";
import { Address, parseUnits } from "viem";
import { useAccount } from "wagmi";

interface ActivityProps {
  market: Market;
}

function activityTypeClass(type: TransactionData["type"]): string | undefined {
  if (type === "bought") return "text-pos";
  if (type === "sold") return "text-neg";
  return undefined;
}

function activityTypeLabel(type: TransactionData["type"]): string {
  switch (type) {
    case "split":
      return "Split";
    case "merge":
      return "Merge";
    case "redeem":
      return "Redeem";
    case "bought":
      return "Bought";
    case "sold":
      return "Sold";
    case "lp":
      return "Added liquidity";
    case "lp-burn":
      return "Removed liquidity";
    default:
      return type;
  }
}

function formatActivityAmount(row: TransactionData): string {
  const s = row.amount ?? row.payout;
  if (!s) return "0";
  try {
    return displayBalance(parseUnits(s as `${string}`, 18), 18, true);
  } catch {
    return displayNumber(Number(s), 2, true);
  }
}

export default function Activity({ market }: ActivityProps) {
  const { address } = useAccount();
  const [showMyActivity, setShowMyActivity] = useState(false);
  const isFilteringMyActivity = Boolean(address && showMyActivity);
  const accountFilter = isFilteringMyActivity ? address : undefined;
  const { data, isLoading, error } = useMarketHolders(market, accountFilter);
  const rows = useMemo(
    () =>
      (data?.recentActivity ?? []).filter((row) => {
        if (!isFilteringMyActivity) return true;
        if (!address || !row.trader) return false;
        return isTwoStringsEqual(row.trader as string, address);
      }),
    [data, isFilteringMyActivity, address],
  );
  if (isLoading) {
    return <div className="shimmer-container w-full h-[160px] rounded-card" />;
  }

  if (error) {
    return <Alert type="warning">Error loading activity: {error.message}</Alert>;
  }

  const blockExplorerUrl = SUPPORTED_CHAINS?.[market.chainId]?.blockExplorers?.default?.url;

  return (
    <>
      {address && (
        <div className="mk-panel-tools">
          <button
            type="button"
            className="ef-chip"
            aria-pressed={showMyActivity}
            onClick={() => setShowMyActivity(!showMyActivity)}
          >
            My activity
          </button>
        </div>
      )}
      {!data || rows.length === 0 ? (
        <div className="ef-empty">
          <p className="ef-empty-title">
            {isFilteringMyActivity ? "No recent activity from your account" : "No recent activity"}
          </p>
        </div>
      ) : (
        <div className="ef-table-wrap">
          <table className="ef-table mk-atable">
            <caption className="ef-sr-only">Recent trades and transfers in this market</caption>
            <thead>
              <tr>
                <th scope="col">Account</th>
                <th scope="col">Action</th>
                <th scope="col" className="num">
                  Amount
                </th>
                <th scope="col">Token</th>
                <th scope="col" className="num">
                  When
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const tokenIndex = row.outcomeToken
                  ? market.wrappedTokens.findIndex((w) => isTwoStringsEqual(w, row.outcomeToken as Address))
                  : -1;
                const trader = row.trader;
                const txHash = row.transactionHash ?? "";
                return (
                  <tr key={row.transferId ?? `${txHash}-${row.timestamp}-${row.type}-${row.outcomeToken ?? ""}`}>
                    <td>
                      {trader ? (
                        <span className="mk-who">
                          <Link to={paths.portfolio(trader, row.username)}>
                            <DisplayName address={trader} username={row.username} />
                          </Link>
                          <a
                            href={blockExplorerUrl && `${blockExplorerUrl}/address/${trader}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Account on the block explorer"
                          >
                            <ExternalLinkIcon />
                          </a>
                        </span>
                      ) : (
                        <span className="muted">-</span>
                      )}
                    </td>
                    <td className={activityTypeClass(row.type)}>{activityTypeLabel(row.type)}</td>
                    <td className="num">{formatActivityAmount(row)}</td>
                    <td className="mk-atoken">
                      {tokenIndex >= 0
                        ? market.outcomes[tokenIndex]
                        : (getActivePrimaryCollateral(market.chainId).symbol ?? "-")}
                    </td>
                    <td className="num">
                      <a
                        className="muted"
                        href={blockExplorerUrl && `${blockExplorerUrl}/tx/${txHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={new Date(row.timestamp * 1000).toISOString()}
                      >
                        {format(new Date(row.timestamp * 1000), "d MMM yyyy, HH:mm")}
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
