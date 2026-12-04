import { useRef, type KeyboardEvent, type ReactNode, type ThHTMLAttributes } from "react";
import { cn } from "./cn";
import type { LinkComponent } from "./links";

/* ---------- Breadcrumbs ---------- */

export type Crumb = { label: ReactNode; href?: string };

/** "Organizations / Proposals": every crumb but the last links back */
export function Breadcrumbs({ items, Link: L = "a" as unknown as LinkComponent, className }: { items: Crumb[]; Link?: LinkComponent; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={className}>
      <ol className="mb-4 flex flex-wrap gap-2 text-caption text-fg-2">
        {items.map((c, i) => (
          <li key={i} className="inline-flex items-center gap-2">
            {i > 0 && <span aria-hidden className="text-fg-3">/</span>}
            {c.href && i < items.length - 1 ? (
              <L href={c.href} className="inline-flex min-h-8 items-center text-fg-2 no-underline hover:text-fg">{c.label}</L>
            ) : (
              <span aria-current="page" className="inline-flex min-h-8 items-center text-fg">{c.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* ---------- Filter chip ---------- */

/**
 * A toggle chip for filters, with an optional count. `muted` dims an option
 * that matches nothing under the other filters.
 */
export function FilterChip({
  pressed,
  onToggle,
  count,
  muted,
  children,
  className,
}: {
  pressed: boolean;
  onToggle: () => void;
  count?: number;
  muted?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onToggle}
      className={cn(
        "relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-caption font-medium leading-none whitespace-nowrap transition-colors duration-150",
        "after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']",
        pressed ? "bg-violet text-on-violet" : "bg-surface-2 text-fg hover:bg-surface-3",
        muted && !pressed && "opacity-55",
        className,
      )}
    >
      {children}
      {count !== undefined && <span className="font-mono text-xs tabular-nums opacity-70">{count}</span>}
    </button>
  );
}

/** A labelled row of filter chips; the label sits above them on phones */
export function FilterGroup({ id, label, children }: { id: string; label: ReactNode; children: ReactNode }) {
  return (
    <div role="group" aria-labelledby={id} className="flex min-w-0 flex-col gap-0 md:flex-row md:items-start md:gap-3">
      <span id={id} className="w-24 flex-none text-xs leading-5 text-fg-2 md:leading-9">{label}</span>
      <div className="flex min-w-0 flex-wrap gap-2">{children}</div>
    </div>
  );
}

/* ---------- Segmented control ---------- */

export type SegmentedOption<T extends string> = { value: T; label: ReactNode };

/** One of a few views, as a radio group: arrows move and choose, like native radios */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  block = false,
  className,
}: {
  label: string;
  options: SegmentedOption<T>[];
  /** Full width, the options sharing it equally */
  block?: boolean;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === value);
    const j = (i + step + options.length) % options.length;
    onChange(options[j].value);
    (ref.current?.children[j] as HTMLElement | undefined)?.focus();
  };
  return (
    <div ref={ref} role="radiogroup" aria-label={label} onKeyDown={onKey} className={cn(block ? "flex w-full" : "inline-flex", "gap-[3px] rounded-full bg-surface-2 p-[3px]", className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cn(
              block && "flex-1",
              "h-[34px] min-w-11 cursor-pointer rounded-full px-3 text-caption font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-200 focus-visible:outline-offset-[-2px]",
              on ? "bg-surface text-fg shadow-elev-1" : "text-fg-2 hover:text-fg",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Tables ---------- */

/** The scrolling card around a table */
export const tableWrapClass = "relative max-w-full overflow-auto rounded-card bg-surface shadow-elev-1";

/**
 * A data table: 40px rows ruled by the border colour, small grey headers,
 * a hover tint, the first column pinned when it scrolls sideways.
 * Right-align number cells with `text-right`.
 */
export const tableClass = cn(
  "w-full border-collapse text-ui tabular-nums",
  "[&_th]:h-10 [&_td]:h-10 [&_th]:px-3 [&_td]:px-3 [&_th]:text-left [&_td]:text-left [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap",
  "[&_th]:border-b [&_td]:border-b [&_th]:border-line [&_td]:border-line [&_tbody_tr:last-child>*]:border-b-0",
  "[&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-[2] [&_thead_th]:h-11 [&_thead_th]:bg-surface [&_thead_th]:text-xs [&_thead_th]:font-medium [&_thead_th]:text-fg-2",
  "[&_tr>:first-child]:sticky [&_tr>:first-child]:left-0 [&_tr>:first-child]:z-[1] [&_tr>:first-child]:bg-surface",
  "[&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-surface-2 [&_tbody_tr:hover>:first-child]:bg-surface-2",
);

export type SortDir = "ascending" | "descending";

/** A column header that sorts its table; the arrow shows the active direction */
export function SortableTh({
  sorted,
  onSort,
  numeric,
  children,
  className,
  ...rest
}: Omit<ThHTMLAttributes<HTMLTableCellElement>, "children"> & {
  sorted?: SortDir;
  onSort: () => void;
  numeric?: boolean;
  children: ReactNode;
}) {
  return (
    <th scope="col" aria-sort={sorted} className={cn(numeric && "text-right!", className)} {...rest}>
      <button
        type="button"
        onClick={onSort}
        className={cn("inline-flex min-h-9 cursor-pointer items-center gap-1 hover:text-fg focus-visible:outline-offset-[-2px]", numeric && "w-full justify-end", sorted && "text-fg")}
      >
        {children}
        <span aria-hidden className="text-btn-2-fg">{sorted === "ascending" ? "↑" : sorted === "descending" ? "↓" : ""}</span>
      </button>
    </th>
  );
}
