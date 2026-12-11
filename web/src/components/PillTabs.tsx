import clsx from "clsx";
import { type KeyboardEvent, type ReactNode, useRef } from "react";

export type PillTab<T extends string> = {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  /** kind "tabs": the id of the panel the tab shows */
  controls?: string;
  id?: string;
};

/**
 * The design's segmented tabs (`t-tabs`). kind "tabs" is a tablist that switches panels; kind "radios"
 * is a radiogroup that picks a value (a chart range, buy or sell). The arrow keys move and choose.
 * The selected option carries the pill itself (`pg-tabs` in seer.css), so nothing is measured.
 */
export function PillTabs<T extends string>({
  options,
  value,
  onChange,
  label,
  kind = "tabs",
  className,
}: {
  options: PillTab<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  kind?: "tabs" | "radios";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const enabled = options.filter((o) => !o.disabled);
  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step || enabled.length === 0) return;
    e.preventDefault();
    const i = enabled.findIndex((o) => o.value === value);
    const next = enabled[(i + step + enabled.length) % enabled.length];
    onChange(next.value);
    ref.current?.querySelector<HTMLElement>(`[data-value="${next.value}"]`)?.focus();
  };
  const tabs = kind === "tabs";
  return (
    <div
      ref={ref}
      role={tabs ? "tablist" : "radiogroup"}
      aria-label={label}
      className={clsx("t-tabs pg-tabs", className)}
      onKeyDown={onKeyDown}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            className="t-tab"
            data-value={o.value}
            id={o.id}
            role={tabs ? "tab" : "radio"}
            aria-selected={tabs ? on : undefined}
            aria-checked={tabs ? undefined : on}
            aria-controls={tabs ? o.controls : undefined}
            tabIndex={on ? 0 : -1}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
