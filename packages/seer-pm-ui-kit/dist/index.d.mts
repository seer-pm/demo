import * as react from 'react';
import { SVGProps, ComponentType, ReactNode, RefObject, ButtonHTMLAttributes } from 'react';

declare const ICONS: {
    readonly "chevron-down": react.JSX.Element;
    readonly "chevron-right": react.JSX.Element;
    readonly "arrow-right": react.JSX.Element;
    readonly sun: react.JSX.Element;
    readonly moon: react.JSX.Element;
    readonly menu: react.JSX.Element;
    readonly x: react.JSX.Element;
    readonly plus: react.JSX.Element;
    readonly minus: react.JSX.Element;
    readonly clock: react.JSX.Element;
    readonly info: react.JSX.Element;
    readonly wallet: react.JSX.Element;
    readonly "app-seer": react.JSX.Element;
    readonly "app-risk": react.JSX.Element;
    readonly "app-futarchy": react.JSX.Element;
    readonly "app-deep": react.JSX.Element;
    readonly "app-opportunity": react.JSX.Element;
};
type IconName = keyof typeof ICONS;
type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
    name: IconName;
    /** Pixel size; default 16 */
    size?: number;
    /** Accessible name; without it the icon is decorative */
    label?: string;
};
declare function Icon({ name, size, label, strokeWidth, ...rest }: IconProps): react.JSX.Element;

/**
 * The app's router link (next/link, react-router's Link…). It receives href, className,
 * aria-current and children. Defaults to a plain <a>.
 */
type LinkComponent = ComponentType<{
    href: string;
    className?: string;
    children?: ReactNode;
    "aria-current"?: "page";
    "aria-label"?: string;
    onClick?: () => void;
}>;
type SeerAppId = "seer" | "deep" | "futarchy" | "opportunity" | "risk";
type SeerApp = {
    id: SeerAppId;
    name: string;
    note: string;
    icon: IconName;
    /** Without one the app is listed but not linked */
    href?: string;
};
declare const SEER_APPS: SeerApp[];
type FooterLink = {
    label: string;
    href: string;
};
type FooterColumn = {
    title: string;
    links: FooterLink[];
};
declare const SEER_FOOTER_COLUMNS: FooterColumn[];
declare const SEER_TAGLINE = "Prediction markets on Gnosis, OP Mainnet, Base and Ethereum. Answers come from Reality.eth. Kleros arbitrates disputes.";

type NavItem = {
    label: string;
    href: string;
    current?: boolean;
};
type AppHeaderProps = {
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
/**
 * Top bar of a standalone Seer app: mark and name, the app's sections, a link to the Seer app,
 * the wallet, the theme toggle and, below 1024px, a menu sheet with the sections and every Seer app.
 */
declare function AppHeader({ appId, name, homeHref, nav, wallet, menuWallet, Link, className, }: AppHeaderProps): react.JSX.Element;

type AppFooterProps = {
    /** Marks the current app in the Seer apps row */
    appId?: SeerAppId;
    columns?: FooterColumn[];
    tagline?: string;
    /** A line about the page's data, printed at the bottom */
    note?: ReactNode;
    className?: string;
};
/** Footer shared by every Seer site: the Seer apps, the brand, link columns and a note line */
declare function AppFooter({ appId, columns, tagline, note, className }: AppFooterProps): react.JSX.Element;

type AppShellProps = {
    header: AppHeaderProps;
    footer?: Omit<AppFooterProps, "appId">;
    children: ReactNode;
    /** Classes for <main>; it is 1280px wide with the page gutters by default */
    mainClassName?: string;
};
/** A standalone Seer app page: product accent and glow, header, main column and footer */
declare function AppShell({ header, footer, children, mainClassName }: AppShellProps): react.JSX.Element;

type BrandProps = {
    /** Height in px */
    size?: number;
    /** Accessible name; omit when the parent link already names it */
    label?: string;
    className?: string;
};
/** The S mark, in currentColor */
declare function SeerMark({ size, label, className }: BrandProps): react.JSX.Element;
/** Mark and wordmark; below 20px tall use SeerMark alone */
declare function SeerLockup({ size, label, className }: BrandProps): react.JSX.Element;

type ChartZoomOptions = {
    /** Full x-range, in the chart's own units */
    x0: number;
    x1: number;
    /** Narrowest range; default a 40th of the full one */
    minSpan?: number;
    /** The plot's left and right edges in px inside the box; default the whole box */
    plot?: () => {
        left: number;
        right: number;
    } | null;
};
type ChartZoom = {
    boxRef: RefObject<HTMLDivElement>;
    domain: [number, number];
    zoomed: boolean;
    dragging: boolean;
    hinting: boolean;
    /** Eases to a range */
    set: (a: number, b: number) => void;
    zoomIn: () => void;
    zoomOut: () => void;
    reset: () => void;
};
declare function useChartZoom({ x0, x1, minSpan, plot }: ChartZoomOptions): ChartZoom;
/** Class names for the element that takes zoom.boxRef */
declare function chartBoxClass(zoom: ChartZoom): string;
/** Zoom buttons and the ⌘-scroll hint, top right of the box */
declare function ChartZoomControls({ zoom }: {
    zoom: ChartZoom;
}): react.JSX.Element;
/** A floating readout inside a relative box, kept within its edges. x and y are px inside the box */
declare function ChartTip({ x, y, children, className }: {
    x: number;
    y: number;
    children: ReactNode;
    className?: string;
}): react.JSX.Element;

type ButtonVariant = "primary" | "secondary" | "neutral" | "ghost" | "pill";
/** Class names for a button, for links and third-party triggers styled as one */
declare function buttonClass(variant?: ButtonVariant, { block, small }?: {
    block?: boolean | undefined;
    small?: boolean | undefined;
}): string;
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant;
    block?: boolean;
    small?: boolean;
};
declare function Button({ variant, block, small, className, type, ...rest }: ButtonProps): react.JSX.Element;
type BadgeTone = "neutral" | "violet" | "pass" | "fail" | "pos" | "neg" | "warn" | "info";
/** A short status label; colour is never its only cue, so it always carries text */
declare function Badge({ tone, children, className }: {
    tone?: BadgeTone;
    children: ReactNode;
    className?: string;
}): react.JSX.Element;
declare const CHAINS: Record<number, {
    name: string;
    dot: string;
}>;
/** The chain's name with its colour dot */
declare function ChainDot({ chainId, className }: {
    chainId: number;
    className?: string;
}): react.JSX.Element;
/** Page title with its one-line lead */
declare function PageTitle({ title, lead, className }: {
    title: ReactNode;
    lead?: ReactNode;
    className?: string;
}): react.JSX.Element;
/** Section heading, with an optional aside (a date, a control) on the right */
declare function SectionHeader({ id, title, aside, className }: {
    id?: string;
    title: ReactNode;
    aside?: ReactNode;
    className?: string;
}): react.JSX.Element;
/** Class names for a "Read more →" text link; pair with <MoreArrow /> inside it */
declare const moreLinkClass = "group inline-flex min-h-11 items-center gap-1.5 text-ui font-medium text-link no-underline hover:underline hover:underline-offset-3";
declare function MoreArrow(): react.JSX.Element;
/** Disclosure toggle, e.g. "3 archived ⌄" */
declare function DisclosureButton({ open, onToggle, controls, children }: {
    open: boolean;
    onToggle: () => void;
    controls: string;
    children: ReactNode;
}): react.JSX.Element;

type Theme = "light" | "dark";
/** localStorage key that keeps the reader's choice */
declare const THEME_STORAGE_KEY = "seer-theme";
/**
 * Inline script for <head>: applies the stored theme before the first paint, so a saved
 * choice never flashes the default first.
 */
declare function themeScript(defaultTheme?: Theme): string;
/** Render inside <head> (Next: pages/_document; Vite: index.html can inline themeScript() instead) */
declare function ThemeScript({ defaultTheme }: {
    defaultTheme?: Theme;
}): react.JSX.Element;
/** The current theme and a setter that stores the choice. Re-renders when anything changes it */
declare function useTheme(defaultTheme?: Theme): {
    theme: Theme;
    setTheme: (t: Theme) => void;
    toggle: () => void;
};
declare function ThemeToggle({ className }: {
    className?: string;
}): react.JSX.Element;

/** Joins class names, skipping falsy ones */
declare function cn(...classes: Array<string | false | null | undefined>): string;

/** Google Fonts stylesheet for the three faces, for apps that do not self-host them */
declare const SEER_FONTS_URL = "https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400..600&family=Host+Grotesk:ital,wght@0,300..800;1,300..800&family=Instrument+Serif:ital@0;1&display=swap";

export { AppFooter, type AppFooterProps, AppHeader, type AppHeaderProps, AppShell, type AppShellProps, Badge, type BadgeTone, Button, type ButtonProps, type ButtonVariant, CHAINS, ChainDot, ChartTip, type ChartZoom, ChartZoomControls, type ChartZoomOptions, DisclosureButton, type FooterColumn, type FooterLink, Icon, type IconName, type IconProps, type LinkComponent, MoreArrow, type NavItem, PageTitle, SEER_APPS, SEER_FONTS_URL, SEER_FOOTER_COLUMNS, SEER_TAGLINE, SectionHeader, type SeerApp, type SeerAppId, SeerLockup, SeerMark, THEME_STORAGE_KEY, type Theme, ThemeScript, ThemeToggle, buttonClass, chartBoxClass, cn, moreLinkClass, themeScript, useChartZoom, useTheme };
