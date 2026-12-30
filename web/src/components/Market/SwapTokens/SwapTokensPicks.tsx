import { useMarketTradeDraft } from "@/hooks/useTradeFormDraft";
import { CloseIcon } from "@/lib/icons";
import { useMarketOdds } from "@seer-pm/react";
import { type Market, MarketTypes, getMarketType, isOdd } from "@seer-pm/sdk";
import clsx from "clsx";
import { useEffect, useState } from "react";
import Button from "../../Form/Button";

/** The picks as chips: the name trades that pick, the cross drops it. */
export function PicksField({
  market,
  picks,
  outcomeIndex,
  onPick,
  onRemove,
  onShowList,
}: {
  market: Market;
  picks: number[];
  /** The pick the order trades, when the order type trades one at a time */
  outcomeIndex: number | undefined;
  onPick: (outcomeIndex: number) => void;
  onRemove: (outcomeIndex: number) => void;
  /** On a phone the panel covers the page's outcomes, so it offers the way back to them */
  onShowList?: () => void;
}) {
  return (
    <div className="mk-tfield">
      <div className="mk-tfield-l is-lead">
        <span>Your picks</span>
        <span className="mk-tfield-a">
          {picks.length} of {market.wrappedTokens.length - 1}
        </span>
      </div>
      {picks.length > 0 && (
        <ul className="mk-tpicks">
          {picks.map((i) => (
            <li key={i} className={clsx(i === outcomeIndex && "is-active")}>
              <button
                type="button"
                className="mk-tpick-n"
                title={market.outcomes[i]}
                aria-pressed={i === outcomeIndex}
                onClick={() => onPick(i)}
              >
                {market.outcomes[i]}
              </button>
              <button
                type="button"
                aria-label={`Remove ${market.outcomes[i]} from your picks`}
                onClick={() => onRemove(i)}
              >
                <CloseIcon fill="currentColor" width="16px" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mk-tnote">
        {onShowList ? (
          <button type="button" className="mk-link" onClick={onShowList}>
            {picks.length > 0 ? "Add more from the outcomes" : "Pick from the outcomes"}
          </button>
        ) : (
          `${picks.length > 0 ? "Add more" : "None yet. Pick them"} with Trade in the outcomes table.`
        )}
      </p>
    </div>
  );
}

/** Prices read to one decimal, so a smaller gap is not a view */
const MIN_GAP = 0.1;

/** The user's chance of each pick against the market's. Each gap opens as an order that stops at that chance. */
export function SwapTokensPicksOdds({
  market,
  picks,
  onTradeGap,
}: { market: Market; picks: number[]; onTradeGap: (outcomeIndex: number, price: number) => void }) {
  const { data: odds = [], isLoading } = useMarketOdds(market, true);
  const { getDraft, setDraft } = useMarketTradeDraft(market);
  const [chances, setChances] = useState<Record<number, string>>(() => getDraft()?.odds ?? {});
  useEffect(() => setDraft({ odds: chances }), [chances, setDraft]);

  const rows = picks.map((index) => {
    const now = isOdd(odds[index]) ? odds[index] : undefined;
    const typed = chances[index];
    const chance = typed ? Number(typed) : undefined;
    const isValid = chance === undefined || (chance > 0 && chance < 100);
    const gap = isValid && chance !== undefined && now !== undefined ? chance - now : 0;
    const side = Math.abs(gap) < MIN_GAP ? undefined : gap > 0 ? ("buy" as const) : ("sell" as const);
    return { index, name: market.outcomes[index], now, typed, chance, isValid, gap, side };
  });
  const widest = rows.filter((row) => row.side).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))[0];
  const trade = (row: (typeof rows)[number]) => onTradeGap(row.index, Number((row.chance! / 100).toFixed(6)));
  const names = (side: "buy" | "sell") =>
    rows.filter((row) => row.side === side).map((row) => `${row.name} to ${row.chance}%`);
  const [buys, sells] = [names("buy"), names("sell")];

  return (
    <div className="mk-tw-form">
      {rows.length > 0 && (
        <div className="mk-todds">
          <div className="mk-tfield-l is-lead">
            <span>
              {getMarketType(market) === MarketTypes.CATEGORICAL
                ? "Your chance each pick wins"
                : "Your chance each pick is an answer"}
            </span>
            <span className="mk-tfield-a">Market</span>
          </div>
          {rows.map((row) => (
            <div key={row.index} className="mk-todds-r">
              <span title={row.name}>{row.name}</span>
              <input
                className="mk-tnum"
                type="number"
                min={0}
                max={100}
                step="any"
                aria-label={`Your chance for ${row.name}, in percent`}
                aria-invalid={!row.isValid}
                placeholder={row.now?.toFixed(1) ?? ""}
                value={row.typed ?? ""}
                onChange={(e) => setChances((current) => ({ ...current, [row.index]: e.target.value }))}
                onWheel={(e) => e.currentTarget.blur()}
              />
              <span className="mk-tunit">%</span>
              {row.side ? (
                <button
                  type="button"
                  data-side={row.side}
                  aria-label={`${row.side === "buy" ? "Buy" : "Sell"} ${row.name} to ${row.chance}%`}
                  onClick={() => trade(row)}
                >
                  {row.now!.toFixed(1)}%
                </button>
              ) : (
                <b>{isLoading ? "…" : row.now === undefined ? "—" : `${row.now.toFixed(1)}%`}</b>
              )}
            </div>
          ))}
          <p>
            {widest
              ? `${[buys.length ? `Buy ${buys.join(", ")}` : "", sells.length ? `Sell ${sells.join(", ")}` : ""].filter(Boolean).join(". ")}.`
              : "These are the market's numbers, so there is nothing to trade. Change one to trade toward it."}
          </p>
          {rows.some((row) => row.typed) && (
            <button type="button" className="mk-link" onClick={() => setChances({})}>
              Back to the market's numbers
            </button>
          )}
        </div>
      )}
      <Button
        className="w-full"
        disabled={!widest}
        text={widest ? `Review order: ${widest.side} ${widest.name}` : "Change a number to trade"}
        onClick={() => widest && trade(widest)}
      />
      {widest && (
        <p className="mk-tnote">
          Each number opens as its own Fill-to-price order, with its own quote and confirmation. A sale uses the shares
          you hold.
        </p>
      )}
    </div>
  );
}
