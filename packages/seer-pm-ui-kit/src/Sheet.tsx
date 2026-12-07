import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";
import { EfIcon } from "./Icon";

export type SheetProps = {
  open: boolean;
  /** Called on Escape, a click on the scrim and the close button, unless `dismissible` is false */
  onClose: () => void;
  title: ReactNode;
  /** One line under the title */
  description?: ReactNode;
  /** 440px (default) or 640px wide from 768px */
  size?: "default" | "wide";
  /** false keeps the sheet open, e.g. while a transaction waits for the wallet */
  dismissible?: boolean;
  closeLabel?: string;
  className?: string;
  children: ReactNode;
};

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const CLOSE_MS = 350;

/**
 * Modal panel, the winner's sheet (ef-sheet + t-panel-slide over an ef-scrim): a bottom sheet on
 * phones, a floating panel near the bottom of the screen from 768px. Escape and the scrim close it,
 * focus stays inside while it is open and returns to the trigger after.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  size = "default",
  dismissible = true,
  closeLabel = "Close",
  className,
  children,
}: SheetProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  // mounted: in the DOM; shown: data-open, one frame later so the slide runs
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const dismissRef = useRef(() => {});
  dismissRef.current = () => {
    if (dismissible) onClose();
  };

  useEffect(() => {
    if (open) {
      setMounted(true);
      const back = document.activeElement as HTMLElement | null;
      const raf = requestAnimationFrame(() => setShown(true));
      const t = setTimeout(() => (ref.current?.querySelector<HTMLElement>(FOCUSABLE) ?? ref.current)?.focus(), 30);
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          dismissRef.current();
          return;
        }
        if (e.key !== "Tab" || !ref.current) return;
        const f = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((x) => x.offsetParent !== null);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      };
      document.addEventListener("keydown", onKey);
      document.documentElement.classList.add("ef-sheet-lock");
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(t);
        document.removeEventListener("keydown", onKey);
        document.documentElement.classList.remove("ef-sheet-lock");
        back?.focus?.();
      };
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), CLOSE_MS);
    return () => clearTimeout(t);
  }, [open]);

  if (!mounted || typeof document === "undefined") return null;
  const state = shown && open ? "true" : "false";
  return createPortal(
    <>
      <div className="ef-scrim" data-open={state} onClick={() => dismissRef.current()} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        data-open={state}
        className={cn("ef-sheet t-panel-slide", size === "wide" && "ef-sheet--wide", className)}
      >
        <span className="ef-sheet-grab" aria-hidden="true" />
        <div className="ef-sheet-head">
          <h2 className="ef-sheet-title" id={titleId}>
            {title}
          </h2>
          <button type="button" className="ef-btn ef-btn--icon ef-btn--ghost ef-btn--sm" aria-label={closeLabel} onClick={() => dismissRef.current()} disabled={!dismissible}>
            <EfIcon name="x" />
          </button>
        </div>
        {description && (
          <p id={descriptionId} className="ef-sheet-desc">
            {description}
          </p>
        )}
        {children}
      </div>
    </>,
    document.body,
  );
}

export type DetailRow = { label: ReactNode; value: ReactNode; key?: string };

/** Label and value rows, value on the right, as in a confirmation */
export function DetailList({ rows, className }: { rows: DetailRow[]; className?: string }) {
  return (
    <dl className={cn("grid gap-2 text-ui", className)}>
      {rows.map((r, i) => (
        <div key={r.key ?? i} className="flex justify-between gap-4">
          <dt className="flex-none text-fg-2">{r.label}</dt>
          <dd className="m-0 min-w-0 text-right tabular-nums [overflow-wrap:anywhere]">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}
