import type { ReactNode } from "react";
import { SeerLockup } from "./brand";
import { cn } from "./cn";
import { Icon } from "./Icon";
import { SEER_APPS, SEER_FOOTER_COLUMNS, SEER_TAGLINE, isExternal, type FooterColumn, type SeerAppId } from "./links";

export type AppFooterProps = {
  /** Marks the current app in the Seer apps row */
  appId?: SeerAppId;
  columns?: FooterColumn[];
  tagline?: string;
  /** A line about the page's data, printed at the bottom */
  note?: ReactNode;
  className?: string;
};

/** Footer shared by every Seer site: the Seer apps, the brand, link columns and a note line */
export function AppFooter({ appId, columns = SEER_FOOTER_COLUMNS, tagline = SEER_TAGLINE, note, className }: AppFooterProps) {
  return (
    <footer
      className={cn(
        "mx-auto mt-16 w-full max-w-[1280px] px-4 pt-8 pb-[calc(32px+env(safe-area-inset-bottom))] text-caption text-fg-2 md:px-8",
        className,
      )}
    >
      <div className="mb-8 grid gap-3 border-y border-line py-8">
        <h2 className="text-xs font-medium tracking-normal text-fg-2">Seer apps</h2>
        <ul className="grid grid-cols-2 gap-2 md:flex md:flex-wrap">
          {SEER_APPS.map((a) => {
            const tile = cn(
              "flex min-h-12 min-w-0 items-center gap-2 rounded-card bg-surface-2 py-1.5 pr-3.5 pl-2.5 text-ui text-fg no-underline transition-colors duration-150",
              a.href && "hover:bg-surface-3",
              a.id === appId && "shadow-[inset_0_0_0_1.5px_var(--violet)]",
            );
            const body = (
              <>
                <Icon name={a.icon} size={18} className="text-fg-2" />
                <span className="grid leading-tight">
                  <b className="font-medium">{a.name}</b>
                  <small className="text-xs text-fg-2">{a.note}</small>
                </span>
              </>
            );
            return (
              <li key={a.id} className="min-w-0">
                {a.href ? (
                  <a href={a.href} aria-current={a.id === appId ? "page" : undefined} className={tile}>
                    {body}
                  </a>
                ) : (
                  <span className={tile}>{body}</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="grid grid-cols-2 gap-6 md:grid-cols-[2fr_repeat(3,minmax(120px,1fr))]">
        <div className="col-span-2 grid max-w-[40ch] content-start gap-3 md:col-span-1">
          <a href="https://seer.pm" aria-label="Seer home" className="inline-flex min-h-11 items-center justify-self-start text-fg">
            <SeerLockup size={40} />
          </a>
          <p>{tagline}</p>
        </div>
        {columns.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="mb-2 text-caption tracking-normal text-fg">{col.title}</h2>
            <ul className="grid gap-0.5">
              {col.links.map((l) => (
                <li key={l.label}>
                  <a
                    href={l.href}
                    {...(isExternal(l.href) ? { target: "_blank", rel: "noopener" } : {})}
                    className="inline-flex min-h-8 items-center text-fg-2 no-underline hover:text-fg hover:underline"
                  >
                    {l.label}
                    {isExternal(l.href) && " ↗"}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      {note && <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">{note}</div>}
    </footer>
  );
}
