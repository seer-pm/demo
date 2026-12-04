import { useEffect, useState, type ReactNode } from "react";
import { SeerMark } from "./brand";
import { cn } from "./cn";
import { Icon } from "./Icon";
import { SEER_APPS, type LinkComponent, type SeerAppId } from "./links";
import { Sheet } from "./Sheet";
import { ThemeToggle, iconButton } from "./theme";

export type NavItem = { label: string; href: string; current?: boolean };

export type AppHeaderProps = {
  /** The app this header belongs to; marks it in the Seer apps list */
  appId: SeerAppId;
  /** Product name beside the mark, e.g. "Futarchy" */
  name: string;
  homeHref?: string;
  nav?: NavItem[];
  /** Wallet control for the top bar (shown from 768px) */
  wallet?: ReactNode;
  /** Wallet control for the menu sheet; defaults to `wallet` */
  menuWallet?: ReactNode;
  Link?: LinkComponent;
  /** Classes for the bar, e.g. a solid background over pages without the glow */
  className?: string;
};

const navLink =
  "inline-flex h-10 items-center rounded-row px-3 text-ui font-medium text-fg-2 no-underline transition-colors duration-150 hover:bg-surface-2 hover:text-fg";
const navLinkCurrent = "bg-surface-2 text-fg shadow-[inset_0_-2px_0_var(--accent)]";

/**
 * Top bar of a standalone Seer app: mark and name, the app's sections, a link to the Seer app,
 * the wallet, the theme toggle and, below 1024px, a menu sheet with the sections and every Seer app.
 */
export function AppHeader({
  appId,
  name,
  homeHref = "/",
  nav = [],
  wallet,
  menuWallet = wallet,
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
      <a
        href="#main"
        className="fixed -top-24 left-4 z-50 rounded-row bg-violet px-4 py-2 text-on-violet no-underline focus-visible:top-4"
      >
        Skip to content
      </a>
      <header
        className={cn(
          "fixed inset-x-0 top-0 z-30 h-16 transition-[background-color,box-shadow] duration-150",
          scrolled && "bg-[color-mix(in_srgb,var(--bg)_78%,transparent)] shadow-[0_1px_0_var(--border)] backdrop-blur-[14px]",
          className,
        )}
      >
        <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-2 px-4 md:gap-6 md:px-8">
          <Link
            href={homeHref}
            aria-label={`${name} by Seer, home`}
            className="inline-flex min-h-11 shrink-0 items-center gap-2.5 rounded-row text-fg no-underline"
          >
            <SeerMark size={24} />
            <span className="text-body font-medium whitespace-nowrap">{name}</span>
            <span className="-ml-1 text-xs whitespace-nowrap text-fg-2">by Seer</span>
          </Link>

          {nav.length > 0 && (
            <nav aria-label={name} className="hidden gap-1 lg:flex">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} aria-current={n.current ? "page" : undefined} className={cn(navLink, n.current && navLinkCurrent)}>
                  {n.label}
                </Link>
              ))}
            </nav>
          )}

          <div className="ml-auto flex items-center gap-2">
            {appId !== "seer" && seer?.href && (
              <a href={seer.href} className="hidden h-10 items-center rounded-row px-3 text-ui text-fg-2 no-underline hover:bg-surface-2 hover:text-fg lg:inline-flex">
                Seer app
              </a>
            )}
            {wallet && <div className="hidden md:block">{wallet}</div>}
            <ThemeToggle />
            <button type="button" aria-label="Menu" onClick={() => setMenuOpen(true)} className={cn(iconButton, "lg:hidden")}>
              <Icon name="menu" size={20} />
            </button>
          </div>
        </div>
      </header>

      <Sheet open={menuOpen} onClose={closeMenu} title={`${name} by Seer`} closeLabel="Close menu">
        {nav.length > 0 && (
          <nav aria-label={name} className="mb-4 grid gap-0.5">
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                onClick={closeMenu}
                aria-current={n.current ? "page" : undefined}
                className={cn(navLink, "h-12 text-body text-fg", n.current && navLinkCurrent)}
              >
                {n.label}
              </Link>
            ))}
          </nav>
        )}
        <p className="mb-2 text-xs text-fg-2">Seer apps</p>
        <ul className="mb-4 grid gap-0.5">
          {SEER_APPS.map((a) => {
            const body = (
              <>
                <b className="font-medium">{a.name}</b>
                <span className="text-xs text-fg-2">{a.note}</span>
              </>
            );
            const row = "flex min-h-11 items-center justify-between gap-3 rounded-row px-3 text-ui text-fg no-underline";
            return (
              <li key={a.id}>
                {a.href ? (
                  <a href={a.href} aria-current={a.id === appId ? "page" : undefined} className={cn(row, "hover:bg-surface-2", a.id === appId && "bg-surface-2")}>
                    {body}
                  </a>
                ) : (
                  <span className={row}>{body}</span>
                )}
              </li>
            );
          })}
        </ul>
        {menuWallet}
      </Sheet>
    </>
  );
}
