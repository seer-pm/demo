import { paths } from "@/lib/paths";
import { useMarkets } from "@seer-pm/react";
import { EfIcon } from "@seer-pm/ui-kit";
import { type FormEvent, useEffect, useId, useState } from "react";
import { navigate } from "vike/client/router";

/**
 * The design's question field: it suggests matching markets and opens one, or searches the list for the
 * question. "hero" is the home's large field with its Ask button; "compact" is the top bar's, where Enter asks.
 */
export function AskField({
  placeholder = "Ask the market…",
  variant = "hero",
}: { placeholder?: string; variant?: "hero" | "compact" }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const [error, setError] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const { data } = useMarkets({ marketName: term, limit: 6, disabled: term.length < 2 });
  const items = term.length >= 2 ? (data?.markets ?? []) : [];
  const open = focused && items.length > 0;
  useEffect(() => setActive(-1), [term]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (open && active >= 0) {
      navigate(paths.market(items[active]));
      return;
    }
    if (!q.trim()) {
      setError("Type a question first.");
      return;
    }
    navigate(`/markets?marketName=${encodeURIComponent(q.trim())}`);
  };

  return (
    <form className={`if-ask if-ask--${variant}`} noValidate onSubmit={submit}>
      <div className="t-input-wrap">
        <label className="ef-sr-only" htmlFor={`${id}-q`}>
          Ask the market
        </label>
        <div className="if-ask-box t-input">
          <svg className="ef-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            className="if-ask-input"
            id={`${id}-q`}
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder={placeholder}
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={open && active >= 0 ? `${id}-o${active}` : undefined}
            aria-describedby={`${id}-err`}
            value={q}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(e) => {
              setQ(e.target.value);
              setError("");
            }}
            onKeyDown={(e) => {
              if (!open) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => (a + 1) % items.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
              } else if (e.key === "Escape") {
                setFocused(false);
              }
            }}
          />
          {q && (
            <button type="button" className="if-ask-clear" aria-label="Clear question" onClick={() => setQ("")}>
              <EfIcon name="x" size={20} />
            </button>
          )}
          <button type="submit" className="ef-btn ef-btn--primary ef-btn--pill if-ask-go">
            <span className="if-ask-go-label">Ask</span>
            <span className="if-ask-go-icon" aria-hidden="true">
              <EfIcon name="arrow-right" size={20} />
            </span>
            <span className="ef-sr-only if-ask-go-icon">Ask</span>
          </button>
        </div>
        <p className="t-error-msg" id={`${id}-err`} role="alert">
          {error}
        </p>
      </div>
      {/* biome-ignore lint/a11y/useFocusableInteractive: the input keeps focus for the listbox (combobox pattern) */}
      <ul
        className="if-suggest t-dropdown is-open"
        id={`${id}-list`}
        // The ARIA combobox pattern: focus stays in the input, which names the active option
        // biome-ignore lint/a11y/useSemanticElements: no native element is a combobox popup
        // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: same
        role="listbox"
        aria-label="Matching markets"
        hidden={!open}
      >
        {items.map((m, i) => (
          // The input keeps focus; the list is driven by its arrow keys, so options need no key handler of their own
          // biome-ignore lint/a11y/useFocusableInteractive: see above
          <li
            key={`${m.chainId}-${m.id}`}
            id={`${id}-o${i}`}
            // biome-ignore lint/a11y/useSemanticElements: an option of the combobox popup above
            // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: same
            role="option"
            aria-selected={i === active}
            onMouseDown={(e) => e.preventDefault()}
          >
            {/* A link, so the router follows a click and the browser can open it in a new tab */}
            <a href={paths.market(m)} tabIndex={-1} onClick={() => setFocused(false)}>
              <svg className="ef-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <span>{m.marketName}</span>
            </a>
          </li>
        ))}
      </ul>
    </form>
  );
}
