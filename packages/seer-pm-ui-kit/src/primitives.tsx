import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";
import { Icon } from "./Icon";

/* ---------- Buttons (DESIGN.md "Buttons") ---------- */

export type ButtonVariant = "primary" | "secondary" | "neutral" | "ghost" | "pill";

const BUTTON: Record<ButtonVariant, string> = {
  primary: "rounded-row bg-violet text-on-violet hover:bg-violet-hover active:bg-violet-press",
  secondary: "rounded-row bg-btn-2 text-btn-2-fg hover:bg-btn-2-hover hover:text-btn-2-fg-hover",
  neutral: "rounded-row bg-surface-3 text-fg hover:bg-raised",
  ghost: "rounded-row bg-transparent text-fg-2 hover:bg-surface-2 hover:text-fg",
  /* The top bar's wallet button: a white pill with the elevation ring */
  pill: "rounded-full bg-surface text-fg shadow-elev-1 hover:shadow-elev-1-hover",
};

/** Class names for a button, for links and third-party triggers styled as one */
export function buttonClass(variant: ButtonVariant = "neutral", { block = false, small = false } = {}) {
  return cn(
    "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 font-medium leading-none whitespace-nowrap no-underline select-none",
    "transition-[background-color,color,box-shadow,scale] duration-150 active:scale-96",
    "disabled:pointer-events-none disabled:bg-surface-2 disabled:text-fg-3 disabled:shadow-none",
    small ? "h-8 px-3 text-caption" : "h-11 px-4 text-ui",
    block && "w-full",
    BUTTON[variant],
  );
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; block?: boolean; small?: boolean };

export function Button({ variant = "neutral", block, small, className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={cn(buttonClass(variant, { block, small }), className)} {...rest} />;
}

/* ---------- Badge ---------- */

export type BadgeTone = "neutral" | "violet" | "pass" | "fail" | "pos" | "neg" | "warn" | "info";

const BADGE: Record<BadgeTone, string> = {
  neutral: "bg-surface-3 text-fg-2",
  violet: "bg-violet-soft text-btn-2-fg",
  pass: "bg-pass-soft text-pass",
  fail: "bg-fail-soft text-fail",
  pos: "bg-pos-soft text-pos",
  neg: "bg-neg-soft text-neg",
  warn: "bg-warn-soft text-warn",
  info: "bg-info-soft text-info",
};

/** A short status label; colour is never its only cue, so it always carries text */
export function Badge({ tone = "neutral", children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-[22px] items-center rounded-full px-2 text-xs font-medium whitespace-nowrap", BADGE[tone], className)}>
      {children}
    </span>
  );
}

/* ---------- Notice ---------- */

export type NoticeTone = "neutral" | "info" | "warn" | "neg" | "pos";

const NOTICE: Record<NoticeTone, { box: string; icon: string; name: "info" | "alert" | "check" }> = {
  neutral: { box: "bg-surface-2", icon: "text-fg-2", name: "info" },
  info: { box: "bg-info-soft", icon: "text-info", name: "info" },
  warn: { box: "bg-warn-soft", icon: "text-warn", name: "alert" },
  neg: { box: "bg-neg-soft", icon: "text-neg", name: "alert" },
  pos: { box: "bg-pos-soft", icon: "text-pos", name: "check" },
};

/** A short message inside a panel: a hint, a warning or an error, with an optional bold first line */
export function Notice({
  tone = "neutral",
  title,
  children,
  className,
}: {
  tone?: NoticeTone;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const t = NOTICE[tone];
  return (
    <div role={tone === "neg" ? "alert" : undefined} className={cn("flex items-start gap-3 rounded-row px-4 py-3 text-caption text-fg", t.box, className)}>
      <Icon name={t.name} size={16} className={cn("mt-0.5 shrink-0", t.icon)} />
      <div className="min-w-0 [overflow-wrap:anywhere]">
        {title && <p className="font-medium">{title}</p>}
        {children}
      </div>
    </div>
  );
}

/* ---------- Chain ---------- */

export const CHAINS: Record<number, { name: string; dot: string }> = {
  1: { name: "Ethereum", dot: "bg-chain-ethereum" },
  10: { name: "OP Mainnet", dot: "bg-chain-op" },
  100: { name: "Gnosis", dot: "bg-chain-gnosis" },
  8453: { name: "Base", dot: "bg-chain-base" },
};

/** The chain's name with its colour dot */
export function ChainDot({ chainId, className }: { chainId: number; className?: string }) {
  const c = CHAINS[chainId];
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", className)}>
      <i aria-hidden className={cn("size-2 rounded-full", c?.dot ?? "bg-fg-2")} />
      {c?.name ?? `Chain ${chainId}`}
    </span>
  );
}

/* ---------- Page text ---------- */

/** Page title with its one-line lead */
export function PageTitle({ title, lead, className }: { title: ReactNode; lead?: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <h1 className="max-w-[22ch] text-h1 md:text-h1-lg">{title}</h1>
      {lead && <p className="mt-3 max-w-[62ch] text-body text-fg-2">{lead}</p>}
    </div>
  );
}

/** Section heading, with an optional aside (a date, a control) on the right */
export function SectionHeader({ id, title, aside, className }: { id?: string; title: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex flex-wrap items-baseline justify-between gap-4", className)}>
      <h2 id={id} className="text-lead md:text-title">
        {title}
      </h2>
      {aside}
    </div>
  );
}

/** Class names for a "Read more →" text link; pair with <MoreArrow /> inside it */
export const moreLinkClass =
  "group inline-flex min-h-11 items-center gap-1.5 text-ui font-medium text-link no-underline hover:underline hover:underline-offset-3";

export function MoreArrow() {
  return (
    <span aria-hidden className="inline-block transition-transform duration-150 group-hover:translate-x-[3px] motion-reduce:transition-none">
      →
    </span>
  );
}

/** Disclosure toggle, e.g. "3 archived ⌄" */
export function DisclosureButton({ open, onToggle, controls, children }: { open: boolean; onToggle: () => void; controls: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className="-ml-2 mt-2 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-row px-2 text-caption text-fg-2 hover:text-fg"
    >
      {children}
      <Icon name="chevron-down" size={14} className={cn("transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
    </button>
  );
}
