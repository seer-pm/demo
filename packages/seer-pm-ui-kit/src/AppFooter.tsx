import { useId, type ReactNode } from "react";
import { SeerLockup } from "./brand";
import { cn } from "./cn";
import { AppIcon } from "./Icon";
import { SEER_APPS, SEER_FOOTER_COLUMNS, SEER_TAGLINE, isExternal, isSeerSite, type FooterColumn, type SeerAppId } from "./links";

export type AppFooterProps = {
  /** Marks the current app in the Seer apps row */
  appId?: SeerAppId;
  columns?: FooterColumn[];
  tagline?: string;
  /** A line about the page's data, printed at the bottom */
  note?: ReactNode;
  /** The design credit printed after the note; null hides it */
  credit?: ReactNode;
  className?: string;
};

export const SEER_DESIGN_CREDIT = (
  <>
    Built on the Electric Foundation kit by @hypedsgn ·{" "}
    <a href="https://www.behance.net/gallery/252825507/Seer-Brand-Identity-App-Redesign" target="_blank" rel="noopener">
      Seer Brand Identity &amp; App Redesign on Behance ↗
    </a>
  </>
);

/** Footer shared by every Seer site, the winner's (.ef-footer.if-foot): the Seer apps, the brand, link columns and a note line */
export function AppFooter({ appId, columns = SEER_FOOTER_COLUMNS, tagline = SEER_TAGLINE, note, credit = SEER_DESIGN_CREDIT, className }: AppFooterProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <footer className={cn("ef-footer if-foot sa-foot", className)}>
      <div className="if-foot-apps">
        <h2 className="if-foot-apps-h" id={`${id}-a`}>
          Seer apps
        </h2>
        <nav aria-labelledby={`${id}-a`}>
          <ul className="if-apps">
            {SEER_APPS.map((a) => {
              const body = (
                <>
                  <AppIcon name={a.icon} />
                  <span>
                    <b>{a.name}</b>
                    <small>{a.note}</small>
                  </span>
                </>
              );
              return (
                <li key={a.id}>
                  {a.href || a.id === appId ? (
                    <a href={a.href ?? "/"} aria-current={a.id === appId ? "page" : undefined}>
                      {body}
                    </a>
                  ) : (
                    <a aria-disabled="true">{body}</a>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
      <div className="ef-footer-grid if-foot-grid">
        <div className="if-foot-brand">
          <a href="https://seer.pm" aria-label="Seer home">
            <SeerLockup size={40} />
          </a>
          <p>{tagline}</p>
        </div>
        {columns.map((col, i) => (
          <nav key={col.title} aria-labelledby={`${id}-c${i}`}>
            <h2 id={`${id}-c${i}`}>{col.title}</h2>
            <ul>
              {col.links.map((l) => (
                <li key={l.label}>
                  <a href={l.href} {...(isExternal(l.href) ? { target: "_blank", rel: "noopener" } : {})}>
                    {l.label}
                    {isExternal(l.href) && !isSeerSite(l.href) && " ↗"}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      {(note || credit) && (
        <div className="ef-footer-legal if-foot-legal">
          {note && <span>{note}</span>}
          {credit && <span>{credit}</span>}
        </div>
      )}
    </footer>
  );
}
