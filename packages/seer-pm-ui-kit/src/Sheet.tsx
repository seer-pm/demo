import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "./cn";
import { Icon } from "./Icon";
import { iconButton } from "./theme";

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

/**
 * Modal panel: a bottom sheet on phones, a floating panel near the bottom of the screen from 768px.
 * A native <dialog> in the top layer, so focus stays inside and the page behind is inert.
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
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // The panel itself takes focus, so the close button does not show a focus ring on open
      d.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);

  // Unmounting while open leaves no open dialog behind
  useEffect(() => () => ref.current?.close(), []);

  const dismiss = () => {
    if (dismissible) onClose();
  };

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      // The dialog has no padding, so only the scrim around the panel is the dialog itself
      onClick={(e) => e.target === e.currentTarget && dismiss()}
      className={cn(
        "fixed inset-x-0 top-auto bottom-0 m-0 outline-none max-h-[88dvh] w-full max-w-none overflow-auto overscroll-contain rounded-t-panel bg-overlay text-fg shadow-overlay",
        "md:inset-x-auto md:bottom-6 md:left-1/2 md:-translate-x-1/2 md:rounded-panel",
        size === "wide" ? "md:w-[640px]" : "md:w-[440px]",
        "backdrop:bg-[var(--scrim)]",
        "opacity-0 transition-[opacity,translate,display,overlay] transition-discrete duration-300 ease-[var(--ease-smooth-out)] open:opacity-100 starting:open:translate-y-6 starting:open:opacity-0 motion-reduce:transition-none",
        className,
      )}
    >
      <div className="px-4 pt-2 pb-[calc(16px+env(safe-area-inset-bottom))] md:px-6 md:pb-6">
        <span aria-hidden className="mx-auto mb-3 block h-1 w-9 rounded-full bg-surface-3" />
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0 pt-2.5">
            <h2 id={titleId} className="text-body font-medium tracking-normal">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="mt-1 text-caption text-fg-2">
                {description}
              </p>
            )}
          </div>
          <button type="button" aria-label={closeLabel} onClick={dismiss} disabled={!dismissible} className={cn(iconButton, "-mr-2 disabled:opacity-40")}>
            <Icon name="x" size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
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
