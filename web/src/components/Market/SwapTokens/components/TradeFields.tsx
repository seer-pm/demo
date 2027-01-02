import { useGlobalState } from "@/hooks/useGlobalState";
import { formatUsd } from "@/lib/formatUsd";
import { Parameter } from "@/lib/icons";
import { displayBalance, parseAmount, roundAmount } from "@/lib/utils";
import type { Token } from "@seer-pm/sdk";
import clsx from "clsx";
import { type ReactNode, useId, useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { useAccount } from "wagmi";
import { TokenImage } from "../TokenSelector";

/** A label row over a bordered box: an amount with its token, or a slider with its number. */
export function TradeField({
  label,
  htmlFor,
  aside,
  children,
  footer,
  onBoxClick,
}: {
  label: ReactNode;
  htmlFor?: string;
  aside?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  onBoxClick?: () => void;
}) {
  return (
    <div className="mk-tfield">
      <div className="mk-tfield-l">
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
        {aside && <span className="mk-tfield-a">{aside}</span>}
      </div>
      <div className={clsx("mk-tfield-box", onBoxClick && "is-clickable")} onClick={onBoxClick}>
        {children}
      </div>
      {footer}
    </div>
  );
}

/**
 * Holds an amount's input. With `round`, for an amount the widget worked out, it shows the amount rounded over
 * the input, which keeps the exact value: that one sizes the order, and shows on focus and on hover.
 */
export function AmountInput({
  amount,
  round,
  children,
}: { amount: string; round: "up" | "down" | undefined; children: ReactNode }) {
  if (!round || !amount) return <div className="min-w-0 flex-1">{children}</div>;
  return (
    <div className="mk-tround min-w-0 flex-1" title={amount}>
      {children}
      <span className="mk-tround-v" aria-hidden="true">
        {roundAmount(amount, round)}
      </span>
    </div>
  );
}

export function BalanceText({ token, balance, isLoading }: { token: Token; balance: bigint; isLoading: boolean }) {
  const { address } = useAccount();
  if (!address) return <>Balance: —</>;
  if (isLoading) return <Loading width={80} />;
  return (
    <>
      Balance: {displayBalance(balance, token.decimals)} {token.symbol}
    </>
  );
}

/** Under a form's fields. An amount not typed yet is no error: the button already asks for it. */
export function AmountError({ message }: { message: string | undefined }) {
  if (!message || message === "This field is required.") return null;
  return (
    <p className="mk-terr" role="alert">
      {message}
    </p>
  );
}

/** In place of a form that needs something that could not be read. */
export function LoadError({ children, onRetry }: { children: string; onRetry: () => void }) {
  return (
    <p className="mk-twarn" role="alert">
      {children}{" "}
      <button type="button" className="mk-link" onClick={onRetry}>
        Try again
      </button>
    </p>
  );
}

export function Loading({ width = 72 }: { width?: number }) {
  return <span className="shimmer-container mk-tload" style={{ width }} />;
}

/** Six decimals are enough for an amount nobody typed, and they fit in the field. */
function roundDown(value: bigint, decimals: number): bigint {
  const dust = 10n ** BigInt(Math.max(0, decimals - 6));
  return (value / dust) * dust;
}

/**
 * What the amount is worth, and the shortcuts that fill it. The ones that add stop at the balance, and the
 * ones that take a share of it need a wallet.
 */
export function QuickAmounts({
  amount,
  onChange,
  token,
  balance,
  usdPerToken,
  unit,
  note,
}: {
  amount: string;
  onChange: (amount: string) => void;
  token: Token;
  balance: bigint;
  /** Undefined for a token with no known dollar value, such as an outcome share */
  usdPerToken: number | undefined;
  /** What the amount counts, when that is not the token */
  unit?: string;
  /** Shown in place of the dollar value */
  note?: ReactNode;
}) {
  const { address } = useAccount();
  const typed = parseAmount(amount, token.decimals);
  const set = (value: bigint) =>
    onChange(formatUnits(roundDown(address && value > balance ? balance : value, token.decimals), token.decimals));
  const share = (percent: bigint) => (balance * percent) / 100n;
  const needsWallet = address ? undefined : "Connect your wallet to use your balance";

  return (
    <div className="mk-tquick">
      <span className="mk-tquick-usd">
        {note ?? (usdPerToken !== undefined && formatUsd(Number(amount || 0) * usdPerToken))}
      </span>
      <span className="mk-tquick-g">
        <button type="button" data-tone="full" disabled={!address} title={needsWallet} onClick={() => set(share(50n))}>
          Half
        </button>
        <button
          type="button"
          data-tone="full"
          disabled={!address}
          title={needsWallet}
          onClick={() => onChange(formatUnits(balance, token.decimals))}
        >
          Max
        </button>
      </span>
      <span className="mk-tquick-g">
        {[1, 5, 10].map((n) => (
          <button
            key={n}
            type="button"
            data-tone="add"
            aria-label={usdPerToken ? `Add $${n}` : `Add ${n} ${unit ?? token.symbol}`}
            onClick={() => set(typed + parseUnits((n / (usdPerToken || 1)).toFixed(6), token.decimals))}
          >
            +{usdPerToken ? "$" : ""}
            {n}
          </button>
        ))}
      </span>
      <span className="mk-tquick-g">
        {[1n, 5n, 10n].map((n) => (
          <button
            key={String(n)}
            type="button"
            data-tone="share"
            disabled={!address}
            title={needsWallet}
            aria-label={`Add ${n}% of your ${unit ?? "balance"}`}
            onClick={() => set(typed + share(n))}
          >
            +{String(n)}%
          </button>
        ))}
      </span>
    </div>
  );
}

/** The most collateral an order that trades toward a number may take from the wallet. */
export function SpendField({
  amount,
  onChange,
  token,
  balance,
  isFetchingBalance,
  usdPerToken,
  children,
}: {
  amount: string;
  onChange: (amount: string) => void;
  token: Token;
  balance: bigint;
  isFetchingBalance: boolean;
  usdPerToken: number | undefined;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <TradeField
      label="Spend at most"
      htmlFor={id}
      aside={<BalanceText token={token} balance={balance} isLoading={isFetchingBalance} />}
      footer={
        <>
          <QuickAmounts {...{ amount, onChange, token, balance, usdPerToken }} />
          {children}
        </>
      }
    >
      <input
        id={id}
        className="mk-tamount"
        type="number"
        min="0"
        step="any"
        autoComplete="off"
        placeholder="0"
        value={amount}
        onChange={(e) => onChange(e.target.value)}
        onWheel={(e) => e.currentTarget.blur()}
      />
      <TokenImage token={token} />
    </TradeField>
  );
}

/** A slider and a number field over the same value. */
export function RangeField({
  label,
  aside,
  inputLabel,
  min,
  max,
  step,
  value,
  onChange,
  unit,
  note,
  bare,
}: {
  label: ReactNode;
  aside?: ReactNode;
  inputLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  unit?: string;
  note?: ReactNode;
  /** Without the box, for a slider inside a summary */
  bare?: boolean;
}) {
  const id = useId();
  // Typing 46 between 10 and 50 passes through 4, so the text is only held to the bounds on blur
  const [text, setText] = useState<string>();
  const controls = (
    <>
      <input
        id={id}
        className="mk-trange"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          setText(undefined);
          onChange(Number(e.target.value));
        }}
      />
      <input
        className="mk-tnum"
        type="number"
        min={min}
        max={max}
        step="any"
        aria-label={inputLabel}
        value={text ?? Number(value.toFixed(4))}
        onChange={(e) => {
          setText(e.target.value);
          const next = Number(e.target.value);
          if (e.target.value !== "" && next >= min && next <= max) onChange(next);
        }}
        onBlur={() => {
          if (text) onChange(Math.min(max, Math.max(min, Number(text))));
          setText(undefined);
        }}
        onWheel={(e) => e.currentTarget.blur()}
      />
      {unit && <span className="mk-tunit">{unit}</span>}
    </>
  );
  if (bare) {
    return (
      <div className="mk-tfield">
        <div className="mk-tfield-l">
          <label htmlFor={id}>{label}</label>
          <span className="mk-tfield-a">{aside}</span>
        </div>
        <div className="mk-trange-row">{controls}</div>
      </div>
    );
  }
  return (
    <TradeField label={label} htmlFor={id} aside={aside} footer={note && <p className="mk-tview">{note}</p>}>
      {controls}
    </TradeField>
  );
}

export function SummaryRow({
  label,
  children,
  isLoading,
}: { label: ReactNode; children: ReactNode; isLoading?: boolean }) {
  return (
    <div className="mk-trow">
      <span>{label}</span>
      {isLoading ? <Loading /> : <span>{children}</span>}
    </div>
  );
}

/** A child market pays only on one answer of its parent, whatever its own answer is. */
export function ConditionNote({ condition }: { condition: string | undefined }) {
  if (!condition) return null;
  return <p className="mk-tnote">Paid only if {condition}. Otherwise these shares are worth nothing.</p>;
}

function SideArrow({ up }: { up: boolean }) {
  return (
    <svg className="ef-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={up ? "M12 19V5M6 11l6-6 6 6" : "M12 5v14M6 13l6 6 6-6"} />
    </svg>
  );
}

/** Two opposite sides as cards. Neither is chosen while `value` is undefined. */
export function SidePicker({
  label,
  value,
  onChange,
  up,
  down,
}: {
  label: string;
  value: "up" | "down" | undefined;
  onChange: (side: "up" | "down") => void;
  up: { label: string; price: ReactNode };
  down: { label: string; price: ReactNode };
}) {
  return (
    <fieldset className="mk-tsides" aria-label={label}>
      {[["up", up] as const, ["down", down] as const].map(([side, card]) => (
        <button
          key={side}
          type="button"
          className="mk-tside"
          data-side={side}
          aria-pressed={value === side}
          onClick={() => onChange(side)}
        >
          <span className="mk-tside-t">
            <SideArrow up={side === "up"} />
            {card.label}
          </span>
          <span className="mk-tside-p">{card.price}</span>
          <span className="mk-tside-tick" aria-hidden="true">
            <svg className="ef-icon" viewBox="0 0 24 24" focusable="false">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </span>
        </button>
      ))}
    </fieldset>
  );
}

const SLIPPAGE_OPTIONS = ["0.1", "0.5", "1"];

/** The max slippage, edited in place. Only a finished value in range reaches the setting. */
export function SlippageRow() {
  const id = useId();
  const [maxSlippage, setMaxSlippage] = useGlobalState((state) => [state.maxSlippage, state.setMaxSlippage]);
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState<string>();
  const isValid = (value: string) => Number(value) >= 0.01 && Number(value) <= 50;

  return (
    <div className="mk-tslip">
      <div className="mk-tslip-h">
        <Parameter fill="currentColor" />
        <span>Max slippage {maxSlippage}%</span>
        <button type="button" className="mk-link" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
          {isOpen ? "Less" : "More"}
        </button>
      </div>
      {isOpen && (
        <div className="mk-tslip-o">
          {SLIPPAGE_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              className="ef-chip"
              aria-pressed={maxSlippage === option}
              onClick={() => {
                setText(undefined);
                setMaxSlippage(option);
              }}
            >
              {option}%
            </button>
          ))}
          <label htmlFor={id}>Custom</label>
          <input
            id={id}
            className="mk-tnum"
            type="number"
            min={0.01}
            max={50}
            step="any"
            aria-invalid={text !== undefined && !isValid(text)}
            value={text ?? maxSlippage}
            onChange={(e) => setText(e.target.value)}
            // Not while typing: 51 is out of range, but passes through a valid 5
            onBlur={() => {
              // The quotes count slippage in hundredths of a percent
              if (text !== undefined && isValid(text)) setMaxSlippage(String(Math.round(Number(text) * 100) / 100));
              setText(undefined);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault(); // or it submits the order's form
              e.currentTarget.blur();
            }}
          />
          <span>%</span>
          <p className="mk-tnote">
            Your transaction reverts if the price moves against you by more than this, from 0.01% to 50%.
          </p>
        </div>
      )}
    </div>
  );
}
