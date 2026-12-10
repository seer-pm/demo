import { AddressOrName } from "@/components/ConnectWallet/AccountDisplay";
import { useModal } from "@/hooks/useModal";
import { useTheme } from "@/hooks/useTheme";
import { filterChain } from "@/lib/chains";
import { NETWORK_ICON_MAPPING } from "@/lib/config";
import { paths } from "@/lib/paths";
import { displayBalance } from "@/lib/utils";
import { useTokenBalance } from "@seer-pm/react";
import {
  DEFAULT_COLLATERAL_PROFILE,
  type SupportedChain,
  getActiveCollateralProfile,
  getActiveCollateralProfileName,
} from "@seer-pm/sdk";
import { AppIcon, EfIcon, SEER_APPS, SeerLockup, Sheet } from "@seer-pm/ui-kit";
import { useWeb3Modal } from "@web3modal/wagmi/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { gnosis } from "viem/chains";
import { usePageContext } from "vike-react/usePageContext";
import { useAccount } from "wagmi";
import DepositGuide from "../DepositGuide";
import { UseSmartAccountToggle } from "./UseSmartAccountToggle";

const NAV = [
  { href: "/", label: "Markets" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/create-market", label: "Create market" },
];

const HELP_LINKS = [
  { href: paths.getHelp(), label: "Get help" },
  { href: paths.bugReport(), label: "Report a bug" },
  { href: paths.dappGuide(), label: "DApp guide" },
  { href: paths.beginnerGuide(), label: "Crypto beginner's guide" },
  { href: "/policy/verified", label: "Verified market policy" },
  { href: "/policy/rules", label: "Market rules policy" },
];

function useWalletBalance() {
  const { chainId: raw, address } = useAccount();
  const chainId = filterChain(raw);
  const profile = getActiveCollateralProfile(chainId);
  const useGnosisDefaultSecondary =
    chainId === gnosis.id && getActiveCollateralProfileName() === DEFAULT_COLLATERAL_PROFILE;
  const token = useGnosisDefaultSecondary ? (profile.secondary ?? profile.primary) : profile.primary;
  const { data: balance = BigInt(0), isFetching } = useTokenBalance(address, token.address, chainId as SupportedChain);
  return { balance, isFetching, symbol: token.symbol, chainId };
}

/** A menu that closes on a click outside it, on Escape and when the page changes */
function useMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { urlParsed } = usePageContext();
  useEffect(() => setOpen(false), [urlParsed.pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}

function MenuButton({
  label,
  trigger,
  className,
  children,
}: { label: string; trigger: ReactNode; className: string; children: ReactNode }) {
  const { open, setOpen, ref } = useMenu();
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        className={className}
        aria-label={label}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div className="ef-menu top-[calc(100%+8px)] right-0 w-[260px]" onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  );
}

function ProductsMenu() {
  const { open, setOpen, ref } = useMenu();
  return (
    <div ref={ref} className="if-prod">
      <button
        type="button"
        className="if-nav-a if-prod-btn"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="if-prod-l">Products</span>
        <EfIcon name="chevron-down" className="if-prod-chev" />
      </button>
      {open && (
        <div className="ef-apps-menu if-prod-menu" data-align="left">
          {SEER_APPS.map((a) => (
            <a
              key={a.id}
              className="ef-apps-item if-prod-item"
              href={a.id === "seer" ? "/" : a.href}
              aria-current={a.id === "seer" ? "page" : undefined}
            >
              <span className="ef-apps-tile">
                <AppIcon name={a.icon} />
              </span>
              <span>
                <span className="ef-apps-name">{a.id === "seer" ? "Seer app" : a.name}</span>
                <br />
                <span className="ef-apps-desc">{a.note}</span>
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

function ThemeButton() {
  const { theme, toggleTheme } = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="if-iconbtn"
      onClick={toggleTheme}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
    >
      <EfIcon name={theme === "dark" ? "sun" : "moon"} />
    </button>
  );
}

/** The wallet pill: connect, switch to a supported network, or the account with its menu */
function Wallet({ onDeposit }: { onDeposit: () => void }) {
  const { open } = useWeb3Modal();
  const { isConnected, chain } = useAccount();
  const { balance, isFetching, symbol, chainId } = useWalletBalance();

  if (!isConnected) {
    return (
      <button type="button" className="ef-pill-btn if-wallet" onClick={() => open({ view: "Connect" })}>
        Connect wallet
      </button>
    );
  }
  if (!chain) {
    return (
      <button type="button" className="ef-pill-btn if-wallet" onClick={() => open({ view: "Networks" })}>
        Switch network
      </button>
    );
  }
  const item = "ef-menu-item";
  return (
    <MenuButton
      label="Account"
      className="ef-pill-btn if-wallet"
      trigger={
        <>
          {NETWORK_ICON_MAPPING[chainId] && (
            <img alt="" className="size-5 rounded-full" src={NETWORK_ICON_MAPPING[chainId]} />
          )}
          <AddressOrName className="font-mono text-[13px]" />
          <EfIcon name="chevron-down" className="ef-chev" />
        </>
      }
    >
      {!isFetching && (
        <p className="ef-label px-3 py-2">
          Balance{" "}
          <b className="text-fg font-mono">
            {displayBalance(balance, 18, true)} {symbol}
          </b>
        </p>
      )}
      <button type="button" className={item} onClick={() => open({ view: "Account" })}>
        Wallet and network
      </button>
      <button type="button" className={item} onClick={onDeposit}>
        Deposit
      </button>
      <a className={item} href={paths.profile()}>
        Account
      </a>
      <a className={item} href="/portfolio">
        Portfolio
      </a>
      <a className={item} href="/collections/default">
        Market collections
      </a>
      <a className={item} href={paths.tradeCollateral()}>
        Trade collateral
      </a>
      <div onClick={(e) => e.stopPropagation()}>
        <UseSmartAccountToggle className={`${item} h-auto py-2`} />
      </div>
    </MenuButton>
  );
}

function BetaWarning() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    setVisible(localStorage.getItem("beta-warning-closed") !== "1");
  }, []);
  if (!visible) return null;
  const dismiss = () => {
    localStorage.setItem("beta-warning-closed", "1");
    setVisible(false);
  };
  return (
    <div className="flex items-center justify-center gap-2 bg-warn-soft px-4 py-2 text-caption text-warn">
      <span>Seer is in beta and can still be unstable.</span>
      <button type="button" className="if-iconbtn size-8 text-warn" aria-label="Dismiss" onClick={dismiss}>
        <EfIcon name="x" />
      </button>
    </div>
  );
}

export default function Header() {
  const { urlParsed } = usePageContext();
  const { balance, symbol, chainId } = useWalletBalance();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { Modal, openModal, closeModal } = useModal("deposit-modal", true);
  const path = urlParsed.pathname;
  const isCurrent = (href: string) =>
    href === "/" ? path === "/" || path.startsWith("/markets") : path.startsWith(href);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => setMenuOpen(false), [path]);

  const deposit = () => {
    setMenuOpen(false);
    openModal();
  };

  return (
    <>
      <a className="ef-skip" href="#main">
        Skip to content
      </a>
      <header className={`if-topbar${scrolled ? " is-scrolled" : ""}`}>
        <div className="if-topbar-row">
          <a className="if-logo" href="/" aria-label="Seer home">
            <SeerLockup size={24} label="Seer" />
          </a>
          <nav className="if-nav if-hide-sm" aria-label="Seer app">
            <ul>
              {NAV.map((n) => (
                <li key={n.href}>
                  <a className="if-nav-a" href={n.href} aria-current={isCurrent(n.href) ? "page" : undefined}>
                    {n.label}
                  </a>
                </li>
              ))}
              <li>
                <ProductsMenu />
              </li>
            </ul>
          </nav>
          <div className="if-actions">
            <span className="if-hide-sm contents">
              <Wallet onDeposit={deposit} />
            </span>
            <MenuButton label="Help and policies" className="if-iconbtn" trigger={<EfIcon name="info" />}>
              {HELP_LINKS.map((l) => (
                <a key={l.href} className="ef-menu-item" href={l.href}>
                  {l.label}
                </a>
              ))}
            </MenuButton>
            <ThemeButton />
            <button
              type="button"
              className="if-iconbtn if-only-sm"
              aria-label="Menu"
              aria-haspopup="dialog"
              onClick={() => setMenuOpen(true)}
            >
              <EfIcon name="menu" />
            </button>
          </div>
        </div>
      </header>
      <BetaWarning />

      <Sheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title="Seer"
        closeLabel="Close menu"
        className="if-menu"
      >
        <ul className="if-menu-nav">
          {NAV.map((n) => (
            <li key={n.href}>
              <a href={n.href} aria-current={isCurrent(n.href) ? "page" : undefined}>
                {n.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="mb-4">
          <Wallet onDeposit={deposit} />
        </div>
        <p className="if-menu-h">Seer apps</p>
        <ul className="if-apps if-apps--menu">
          {SEER_APPS.map((a) => (
            <li key={a.id}>
              <a href={a.id === "seer" ? "/" : a.href} aria-current={a.id === "seer" ? "page" : undefined}>
                <AppIcon name={a.icon} />
                <span>
                  <b>{a.name}</b>
                  <small>{a.note}</small>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </Sheet>

      <Modal
        title="Deposit"
        className="w-[400px]"
        content={<DepositGuide closeModal={closeModal} chainId={chainId} balance={balance} symbol={symbol ?? ""} />}
      />
    </>
  );
}
