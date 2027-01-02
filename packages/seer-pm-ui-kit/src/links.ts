import type { ComponentType, ReactNode } from "react";
import type { IconName } from "./Icon";

/**
 * The app's router link (next/link, react-router's Link…). It receives href, className,
 * aria-current and children. Defaults to a plain <a>.
 */
export type LinkComponent = ComponentType<{
  href: string;
  className?: string;
  children?: ReactNode;
  "aria-current"?: "page";
  "aria-label"?: string;
  onClick?: () => void;
}>;

export type SeerAppId = "seer" | "deep" | "futarchy" | "opportunity" | "risk" | "foresight";

export type SeerApp = {
  id: SeerAppId;
  name: string;
  note: string;
  icon: IconName;
  /** Without one the app is listed but not linked */
  href?: string;
};

export const SEER_APPS: SeerApp[] = [
  { id: "seer", name: "Seer", note: "every market", icon: "app-seer", href: "https://app.seer.pm" },
  { id: "deep", name: "Deep", note: "contests for agents", icon: "app-deep", href: "https://deep.seer.pm" },
  { id: "futarchy", name: "Futarchy", note: "DAO proposals", icon: "app-futarchy", href: "https://futarchy.seer.pm" },
  { id: "opportunity", name: "Opportunity", note: "calls for entries", icon: "app-opportunity", href: "https://opportunity.seer.pm" },
  { id: "risk", name: "Riskline", note: "default risk", icon: "app-risk", href: "https://risk.seer.pm" },
  { id: "foresight", name: "Foresight", note: "judgement at scale", icon: "app-foresight", href: "https://foresight.kleros.io" },
];

export type FooterLink = { label: string; href: string };
export type FooterColumn = { title: string; links: FooterLink[] };

/** The InfoFi winner's footer columns, pointed at the live app and docs */
export const SEER_FOOTER_COLUMNS: FooterColumn[] = [
  {
    title: "Seer app",
    links: [
      { label: "Ask", href: "https://app.seer.pm/create-market" },
      { label: "Markets", href: "https://app.seer.pm" },
      { label: "How it works", href: "https://docs.seer.pm" },
      { label: "Developers", href: "https://docs.seer.pm/developers/api" },
    ],
  },
  {
    title: "Build",
    links: [
      { label: "API", href: "https://docs.seer.pm/developers/api" },
      { label: "llms.txt", href: "https://docs.seer.pm/llms.txt" },
      { label: "SDK", href: "https://www.npmjs.com/package/@seer-pm/sdk" },
      { label: "Docs", href: "https://docs.seer.pm" },
      { label: "GitHub", href: "https://github.com/seer-pm" },
    ],
  },
  {
    title: "Community",
    links: [
      { label: "Telegram", href: "https://t.me/Seerpredictionmarket" },
      { label: "Discord", href: "https://discord.com/invite/rBEB4MYQwV" },
      { label: "X", href: "https://x.com/seer_pm" },
    ],
  },
];

export const SEER_TAGLINE =
  "Prediction markets on Gnosis, OP Mainnet, Base and Ethereum. Answers come from Reality.eth. Kleros arbitrates disputes.";

export function isExternal(href: string) {
  return /^https?:\/\//.test(href);
}

/** seer.pm or one of its subdomains: Seer's own sites, which the footer links without the ↗ (as the winner does) */
export function isSeerSite(href: string) {
  return /^https?:\/\/([a-z0-9-]+\.)*seer\.pm(\/|$)/i.test(href);
}
