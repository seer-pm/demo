import { useEffect, useState, type ReactNode } from "react";
import { SeerMark } from "./brand";
import { cn } from "./cn";
import { EfIcon } from "./Icon";
import { SEER_APPS, type LinkComponent, type SeerAppId } from "./links";
import { Sheet } from "./Sheet";
import { ThemeToggle } from "./theme";

export type NavItem = { label: string; href: string; current?: boolean };

export type AppHeaderProps = {
  /** The app this header belongs to; marks it in the Seer apps list */
  appId: SeerAppId;
  /** Product name beside the mark, e.g. "Futarchy" */
  name: string;
  homeHref?: string;
  nav?: NavItem[];
  /** Wallet control for the top bar (shown from 1024px). Style its trigger with `pillButtonClass` */
  wallet?: ReactNode;
  /** Wallet control for the menu sheet; defaults to `wallet` */
  menuWallet?: ReactNode;
  /** Extra controls before the theme button (a guide link, settings), shown from 1024px */
  actions?: ReactNode;
  /** Extra content at the end of the menu sheet (the same controls, for phones) */
  menuExtra?: ReactNode;
  Link?: LinkComponent;
  /** Classes for the bar */
  className?: string;
};

/** The top bar's white wallet pill (winner: .ef-pill-btn), for the app's own wallet trigger */
export const pillButtonClass = "ef-pill-btn";

/**
 * Top bar of a standalone Seer app, the winner's standalone shell (.sa-top): mark and name, the
 * app's sections, a link to the Seer app, the wallet, the theme toggle and, below 1024px, a menu
 * sheet with the sections, the wallet and every Seer app. The page body needs `sa-app-body`
 * (AppShell sets it) for the 64px offset under the fixed bar.
 */
export function AppHeader({
  appId,
  name,
  homeHref = "/",
  nav = [],
  wallet,
  menuWallet = wallet,
  actions,
  menuExtra,
  Link = "a" as unknown as LinkComponent,
  className,
}: AppHeaderProps) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const seer = SEER_APPS.find((a) => a.id === "seer");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const closeMenu = () => setMenuOpen(false);

  return (
    <>
      <a className="ef-skip" href="#main">
        Skip to content
      </a>
      <header className={cn("sa-top", scrolled && "is-scrolled", className)} data-sa-top="">
        <div className="sa-row">
          <Link href={homeHref} className="sa-lock" aria-label={`${name} by Seer, home`}>
            <SeerMark size={24} />
            <span className="sa-name">{name}</span>
            <span className="sa-by">by Seer</span>
          </Link>
          {nav.length > 0 && (
            <nav className="sa-nav" aria-label={name}>
              <ul>
                {nav.map((n) => (
                  <li key={n.href}>
                    <Link href={n.href} aria-current={n.current ? "page" : undefined}>
                      {n.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          <div className="sa-actions">
            {appId !== "seer" && seer?.href && (
              <a className="sa-seer sa-hide-sm" href={seer.href}>
                Seer app
              </a>
            )}
            {actions && <span className="sa-wallet-slot sa-hide-sm">{actions}</span>}
            {wallet && <span className="sa-wallet-slot sa-hide-sm">{wallet}</span>}
            <ThemeToggle />
            <button type="button" className="sa-iconbtn sa-only-sm" aria-label="Menu" onClick={() => setMenuOpen(true)}>
              <EfIcon name="menu" />
            </button>
          </div>
        </div>
      </header>

      <Sheet open={menuOpen} onClose={closeMenu} title={`${name} by Seer`} closeLabel="Close menu" className="sa-menu">
        {nav.length > 0 && (
          <nav aria-label={`${name} pages`}>
            <ul className="sa-menu-list">
              {nav.map((n) => (
                <li key={n.href}>
                  <Link href={n.href} onClick={closeMenu} aria-current={n.current ? "page" : undefined}>
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {menuWallet}
        <p className="ef-label sa-menu-label">Seer apps</p>
        <ul className="sa-menu-apps">
          {SEER_APPS.map((a) => (
            <li key={a.id}>
              {a.href ? (
                <a href={a.href} aria-current={a.id === appId ? "page" : undefined}>
                  {a.id === "seer" ? "Seer app" : a.name}
                </a>
              ) : (
                <span>{a.name}</span>
              )}
            </li>
          ))}
        </ul>
        {menuExtra}
      </Sheet>
    </>
  );
}
