"use client";
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  AppFooter: () => AppFooter,
  AppHeader: () => AppHeader,
  AppShell: () => AppShell,
  Badge: () => Badge,
  Button: () => Button,
  CHAINS: () => CHAINS,
  ChainDot: () => ChainDot,
  ChartTip: () => ChartTip,
  ChartZoomControls: () => ChartZoomControls,
  DisclosureButton: () => DisclosureButton,
  Icon: () => Icon,
  MoreArrow: () => MoreArrow,
  PageTitle: () => PageTitle,
  SEER_APPS: () => SEER_APPS,
  SEER_FONTS_URL: () => SEER_FONTS_URL,
  SEER_FOOTER_COLUMNS: () => SEER_FOOTER_COLUMNS,
  SEER_TAGLINE: () => SEER_TAGLINE,
  SectionHeader: () => SectionHeader,
  SeerLockup: () => SeerLockup,
  SeerMark: () => SeerMark,
  THEME_STORAGE_KEY: () => THEME_STORAGE_KEY,
  ThemeScript: () => ThemeScript,
  ThemeToggle: () => ThemeToggle,
  buttonClass: () => buttonClass,
  chartBoxClass: () => chartBoxClass,
  cn: () => cn,
  moreLinkClass: () => moreLinkClass,
  themeScript: () => themeScript,
  useChartZoom: () => useChartZoom,
  useTheme: () => useTheme
});
module.exports = __toCommonJS(index_exports);

// src/AppHeader.tsx
var import_react2 = require("react");

// src/brand.tsx
var import_jsx_runtime = require("react/jsx-runtime");
var SLAB_A = "M19.41 0.59 A2 2 0 0 1 20.83 0 L28 0 A2 2 0 0 1 30 2 L30 9.7 A0.3 0.3 0 0 1 29.7 10 L20.41 10 A1 1 0 0 0 19.71 10.29 L11.71 18.29 A1 1 0 0 0 12.41 20 L18.55 20 A0.6 0.6 0 0 1 18.98 21.02 L10.09 29.91 A0.3 0.3 0 0 1 9.88 30 L2 30 A2 2 0 0 1 0 28 L0 20.83 A2 2 0 0 1 0.59 19.41 Z";
var SLAB_B = "M20.59 39.41 A2 2 0 0 1 19.17 40 L12 40 A2 2 0 0 1 10 38 L10 30.3 A0.3 0.3 0 0 1 10.3 30 L19.59 30 A1 1 0 0 0 20.29 29.71 L28.29 21.71 A1 1 0 0 0 27.59 20 L21.45 20 A0.6 0.6 0 0 1 21.02 18.98 L29.91 10.09 A0.3 0.3 0 0 1 30.12 10 L38 10 A2 2 0 0 1 40 12 L40 19.17 A2 2 0 0 1 39.41 20.59 Z";
var WORDMARK = "M157 58C154 21 121 0 77 0C34 0 0 24 0 53C0 85 35 96 67 103C98 110 119 113 119 128C119 142 102 150 80 150C58 150 41 140 39 122L0 122C2 158 36 180 80 180C128 180 158 158 158 127C158 95 128 84 90 76C58 69 38 64 38 52C38 39 55 31 77 31C97 31 114 41 118 58ZM342.24 102L213 102A46 58 0 0 0 297.84 119L338.47 119A85 90 0 1 1 342.24 102ZM213.78 74L302.22 74A46 58 0 0 0 213.78 74ZM528.24 102L399 102A46 58 0 0 0 483.84 119L524.47 119A85 90 0 1 1 528.24 102ZM399.78 74L488.22 74A46 58 0 0 0 399.78 74ZM551 180L551 59A55 55 0 0 1 606 4L662 4L662 43L590 43L590 180Z";
function a11y(label) {
  return label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
}
function SeerMark({ size = 24, label, className }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("svg", { viewBox: "0 0 40 40", width: size, height: size, focusable: "false", className, ...a11y(label), children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { fill: "currentColor", d: SLAB_A }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { fill: "currentColor", d: SLAB_B })
  ] });
}
function SeerLockup({ size = 24, label, className }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    "svg",
    {
      viewBox: "0 0 141.49 40",
      width: size * 141.49 / 40,
      height: size,
      focusable: "false",
      className,
      ...a11y(label),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { fill: "currentColor", d: SLAB_A }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { fill: "currentColor", d: SLAB_B }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("g", { transform: "translate(46.6 7.1) scale(0.143333)", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { fill: "currentColor", fillRule: "evenodd", d: WORDMARK }) })
      ]
    }
  );
}

// src/cn.ts
function cn(...classes) {
  return classes.filter(Boolean).join(" ");
}

// src/Icon.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
var ICONS = {
  "chevron-down": /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "m6 9 6 6 6-6" }),
  "chevron-right": /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "m9 18 6-6-6-6" }),
  "arrow-right": /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M5 12h14M13 6l6 6-6 6" }),
  sun: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("circle", { cx: "12", cy: "12", r: "4" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" })
  ] }),
  moon: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z" }),
  menu: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M4 6h16M4 12h16M4 18h16" }),
  x: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M18 6 6 18M6 6l12 12" }),
  plus: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M5 12h14M12 5v14" }),
  minus: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M5 12h14" }),
  clock: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("circle", { cx: "12", cy: "12", r: "9" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M12 7v5l3 2" })
  ] }),
  info: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("circle", { cx: "12", cy: "12", r: "9" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M12 16v-4M12 8h.01" })
  ] }),
  wallet: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" })
  ] }),
  /* Product icons: one per Seer app */
  "app-seer": /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M4 8h16" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M4 8q2.667 4 5.333 0q2.667 4 5.334 0q2.666 4 5.333 0" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M6 8v12M18 8v12M6 15h12" })
  ] }),
  "app-risk": /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M3 7h18M12 4v3M7 9v8M12 9v8M17 9v8M3 19h18" }),
  "app-futarchy": /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("rect", { x: "4", y: "10", width: "16", height: "10", rx: "1" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M10 20v-3a2 2 0 0 1 4 0v3" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M12 10V4" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("rect", { x: "12", y: "4", width: "4", height: "2.5" })
  ] }),
  "app-deep": /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M4 20A8 12 0 0 1 20 20" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M8 20v-7h8v7" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M17 10.5V8M16 8h2" })
  ] }),
  "app-opportunity": /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("rect", { x: "3", y: "5", width: "18", height: "11", rx: "1" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M7 16v4M17 16v4" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("rect", { x: "6", y: "8", width: "5", height: "5" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("rect", { x: "13", y: "7", width: "5", height: "6" })
  ] })
};
function Icon({ name, size = 16, label, strokeWidth = 1.5, ...rest }) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
    "svg",
    {
      viewBox: "0 0 24 24",
      width: size,
      height: size,
      fill: "none",
      stroke: "currentColor",
      strokeWidth,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      focusable: "false",
      ...label ? { role: "img", "aria-label": label } : { "aria-hidden": true },
      ...rest,
      style: { flex: "none", ...rest.style },
      children: ICONS[name]
    }
  );
}

// src/links.ts
var SEER_APPS = [
  { id: "seer", name: "Seer", note: "every market", icon: "app-seer", href: "https://app.seer.pm" },
  { id: "deep", name: "Deep", note: "contests for agents", icon: "app-deep", href: "https://deep.seer.pm" },
  { id: "futarchy", name: "Futarchy", note: "DAO proposals", icon: "app-futarchy", href: "https://futarchy.seer.pm" },
  { id: "opportunity", name: "Opportunity", note: "calls for entries", icon: "app-opportunity", href: "https://opportunity.seer.pm" },
  { id: "risk", name: "Notch", note: "default risk", icon: "app-risk" }
];
var SEER_FOOTER_COLUMNS = [
  {
    title: "Seer app",
    links: [
      { label: "Markets", href: "https://app.seer.pm" },
      { label: "Docs", href: "https://docs.seer.pm" }
    ]
  },
  {
    title: "Build",
    links: [
      { label: "API", href: "https://docs.seer.pm/developers/api" },
      { label: "llms.txt", href: "https://docs.seer.pm/llms.txt" },
      { label: "SDK", href: "https://www.npmjs.com/package/@seer-pm/sdk" },
      { label: "GitHub", href: "https://github.com/seer-pm" }
    ]
  },
  {
    title: "Community",
    links: [
      { label: "Telegram", href: "https://t.me/Seerpredictionmarket" },
      { label: "Discord", href: "https://discord.com/invite/rBEB4MYQwV" },
      { label: "X", href: "https://x.com/seer_pm" }
    ]
  }
];
var SEER_TAGLINE = "Prediction markets on Gnosis, OP Mainnet, Base and Ethereum. Answers come from Reality.eth. Kleros arbitrates disputes.";
function isExternal(href) {
  return /^https?:\/\//.test(href);
}

// src/theme.tsx
var import_react = require("react");
var import_jsx_runtime3 = require("react/jsx-runtime");
var THEME_STORAGE_KEY = "seer-theme";
function apply(theme) {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.classList.toggle("dark", theme === "dark");
}
function themeScript(defaultTheme = "light") {
  return `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t!=="light"&&t!=="dark")t=${JSON.stringify(defaultTheme)};var r=document.documentElement;r.setAttribute("data-theme",t);r.classList.toggle("dark",t==="dark")}catch(e){}})();`;
}
function ThemeScript({ defaultTheme = "light" }) {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("script", { dangerouslySetInnerHTML: { __html: themeScript(defaultTheme) } });
}
function subscribe(onChange) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
function readTheme() {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}
function useTheme(defaultTheme = "light") {
  const theme = (0, import_react.useSyncExternalStore)(subscribe, readTheme, () => defaultTheme);
  const setTheme = (0, import_react.useCallback)((t) => {
    apply(t);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, t);
    } catch {
    }
  }, []);
  const toggle = (0, import_react.useCallback)(() => setTheme(readTheme() === "dark" ? "light" : "dark"), [setTheme]);
  return { theme, setTheme, toggle };
}
function ThemeToggle({ className }) {
  const { theme, toggle } = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", onClick: toggle, "aria-label": `Switch to ${next} theme`, className: cn(iconButton, className), children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: theme === "dark" ? "sun" : "moon", size: 20 }) });
}
var iconButton = "relative inline-grid size-11 shrink-0 place-items-center rounded-full text-fg-2 transition-colors duration-150 hover:bg-surface-2 hover:text-fg";

// src/AppHeader.tsx
var import_jsx_runtime4 = require("react/jsx-runtime");
var navLink = "inline-flex h-10 items-center rounded-row px-3 text-ui font-medium text-fg-2 no-underline transition-colors duration-150 hover:bg-surface-2 hover:text-fg";
var navLinkCurrent = "bg-surface-2 text-fg shadow-[inset_0_-2px_0_var(--accent)]";
function AppHeader({
  appId,
  name,
  homeHref = "/",
  nav = [],
  wallet,
  menuWallet = wallet,
  Link = "a",
  className
}) {
  const [scrolled, setScrolled] = (0, import_react2.useState)(false);
  const menu = (0, import_react2.useRef)(null);
  const seer = SEER_APPS.find((a) => a.id === "seer");
  (0, import_react2.useEffect)(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const closeMenu = () => menu.current?.close();
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
      "a",
      {
        href: "#main",
        className: "fixed -top-24 left-4 z-50 rounded-row bg-violet px-4 py-2 text-on-violet no-underline focus-visible:top-4",
        children: "Skip to content"
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
      "header",
      {
        className: cn(
          "fixed inset-x-0 top-0 z-30 h-16 transition-[background-color,box-shadow] duration-150",
          scrolled && "bg-[color-mix(in_srgb,var(--bg)_78%,transparent)] shadow-[0_1px_0_var(--border)] backdrop-blur-[14px]",
          className
        ),
        children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "mx-auto flex h-16 max-w-[1280px] items-center gap-2 px-4 md:gap-6 md:px-8", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
            Link,
            {
              href: homeHref,
              "aria-label": `${name} by Seer, home`,
              className: "inline-flex min-h-11 shrink-0 items-center gap-2.5 rounded-row text-fg no-underline",
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(SeerMark, { size: 24 }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "text-body font-medium whitespace-nowrap", children: name }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "-ml-1 text-xs whitespace-nowrap text-fg-2", children: "by Seer" })
              ]
            }
          ),
          nav.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("nav", { "aria-label": name, className: "hidden gap-1 lg:flex", children: nav.map((n) => /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Link, { href: n.href, "aria-current": n.current ? "page" : void 0, className: cn(navLink, n.current && navLinkCurrent), children: n.label }, n.href)) }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ml-auto flex items-center gap-2", children: [
            appId !== "seer" && seer?.href && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("a", { href: seer.href, className: "hidden h-10 items-center rounded-row px-3 text-ui text-fg-2 no-underline hover:bg-surface-2 hover:text-fg lg:inline-flex", children: "Seer app" }),
            wallet && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "hidden md:block", children: wallet }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ThemeToggle, {}),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", "aria-label": "Menu", onClick: () => menu.current?.showModal(), className: cn(iconButton, "lg:hidden"), children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Icon, { name: "menu", size: 20 }) })
          ] })
        ] })
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
      "dialog",
      {
        ref: menu,
        "aria-label": "Menu",
        onClick: (e) => e.target === e.currentTarget && closeMenu(),
        className: cn(
          "fixed inset-x-0 top-auto bottom-0 m-0 max-h-[88dvh] w-full max-w-none overflow-auto overscroll-contain rounded-t-panel bg-overlay px-4 pt-2 pb-[calc(16px+env(safe-area-inset-bottom))] text-fg shadow-overlay",
          "md:inset-x-auto md:bottom-6 md:left-1/2 md:w-[440px] md:-translate-x-1/2 md:rounded-panel",
          "backdrop:bg-[var(--scrim)]",
          "opacity-0 transition-[opacity,translate,display,overlay] transition-discrete duration-300 ease-[var(--ease-smooth-out)] open:opacity-100 starting:open:translate-y-6 starting:open:opacity-0"
        ),
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { "aria-hidden": true, className: "mx-auto mb-3 block h-1 w-9 rounded-full bg-surface-3" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "mb-4 flex items-center justify-between gap-3", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("p", { className: "text-body font-medium", children: [
              name,
              " by Seer"
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", "aria-label": "Close menu", onClick: closeMenu, className: iconButton, children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Icon, { name: "x", size: 20 }) })
          ] }),
          nav.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("nav", { "aria-label": name, className: "mb-4 grid gap-0.5", children: nav.map((n) => /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            Link,
            {
              href: n.href,
              onClick: closeMenu,
              "aria-current": n.current ? "page" : void 0,
              className: cn(navLink, "h-12 text-body text-fg", n.current && navLinkCurrent),
              children: n.label
            },
            n.href
          )) }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "mb-2 text-xs text-fg-2", children: "Seer apps" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("ul", { className: "mb-4 grid gap-0.5", children: SEER_APPS.map((a) => {
            const body = /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("b", { className: "font-medium", children: a.name }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "text-xs text-fg-2", children: a.note })
            ] });
            const row = "flex min-h-11 items-center justify-between gap-3 rounded-row px-3 text-ui text-fg no-underline";
            return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("li", { children: a.href ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("a", { href: a.href, "aria-current": a.id === appId ? "page" : void 0, className: cn(row, "hover:bg-surface-2", a.id === appId && "bg-surface-2"), children: body }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: row, children: body }) }, a.id);
          }) }),
          menuWallet
        ]
      }
    )
  ] });
}

// src/AppFooter.tsx
var import_jsx_runtime5 = require("react/jsx-runtime");
function AppFooter({ appId, columns = SEER_FOOTER_COLUMNS, tagline = SEER_TAGLINE, note, className }) {
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
    "footer",
    {
      className: cn(
        "mx-auto mt-16 max-w-[1280px] px-4 pt-8 pb-[calc(32px+env(safe-area-inset-bottom))] text-caption text-fg-2 md:px-8",
        className
      ),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "mb-8 grid gap-3 border-y border-line py-8", children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("h2", { className: "text-xs font-medium tracking-normal text-fg-2", children: "Seer apps" }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("ul", { className: "grid grid-cols-2 gap-2 md:flex md:flex-wrap", children: SEER_APPS.map((a) => {
            const tile = cn(
              "flex min-h-12 min-w-0 items-center gap-2 rounded-card bg-surface-2 py-1.5 pr-3.5 pl-2.5 text-ui text-fg no-underline transition-colors duration-150",
              a.href && "hover:bg-surface-3",
              a.id === appId && "shadow-[inset_0_0_0_1.5px_var(--violet)]"
            );
            const body = /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(import_jsx_runtime5.Fragment, { children: [
              /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon, { name: a.icon, size: 18, className: "text-fg-2" }),
              /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "grid leading-tight", children: [
                /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("b", { className: "font-medium", children: a.name }),
                /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("small", { className: "text-xs text-fg-2", children: a.note })
              ] })
            ] });
            return /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("li", { className: "min-w-0", children: a.href ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("a", { href: a.href, "aria-current": a.id === appId ? "page" : void 0, className: tile, children: body }) : /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: tile, children: body }) }, a.id);
          }) })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "grid grid-cols-2 gap-6 md:grid-cols-[2fr_repeat(3,minmax(120px,1fr))]", children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "col-span-2 grid max-w-[40ch] content-start gap-3 md:col-span-1", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("a", { href: "https://seer.pm", "aria-label": "Seer home", className: "inline-flex min-h-11 items-center justify-self-start text-fg", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(SeerLockup, { size: 24 }) }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { children: tagline })
          ] }),
          columns.map((col) => /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("nav", { "aria-label": col.title, children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("h2", { className: "mb-2 text-caption tracking-normal text-fg", children: col.title }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("ul", { className: "grid gap-0.5", children: col.links.map((l) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
              "a",
              {
                href: l.href,
                ...isExternal(l.href) ? { target: "_blank", rel: "noopener" } : {},
                className: "inline-flex min-h-8 items-center text-fg-2 no-underline hover:text-fg hover:underline",
                children: [
                  l.label,
                  isExternal(l.href) && " \u2197"
                ]
              }
            ) }, l.label)) })
          ] }, col.title))
        ] }),
        note && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs", children: note })
      ]
    }
  );
}

// src/AppShell.tsx
var import_jsx_runtime6 = require("react/jsx-runtime");
function AppShell({ header, footer, children, mainClassName }) {
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { "data-product": header.appId, className: "seer-glow flex min-h-screen flex-col pt-16", children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(AppHeader, { ...header }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("main", { id: "main", className: cn("mx-auto w-full max-w-[1280px] grow px-4 pt-6 pb-12 md:px-8 md:pt-8 md:pb-16", mainClassName), children }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(AppFooter, { appId: header.appId, ...footer })
  ] });
}

// src/chart.tsx
var import_react3 = require("react");
var import_jsx_runtime7 = require("react/jsx-runtime");
var reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
function useChartZoom({ x0, x1, minSpan, plot }) {
  const boxRef = (0, import_react3.useRef)(null);
  const [domain, setDomain] = (0, import_react3.useState)([x0, x1]);
  const [dragging, setDragging] = (0, import_react3.useState)(false);
  const [hinting, setHinting] = (0, import_react3.useState)(false);
  const dom = (0, import_react3.useRef)(domain);
  const anim = (0, import_react3.useRef)(0);
  const opts = (0, import_react3.useRef)({ x0, x1, min: minSpan ?? (x1 - x0) / 40, plot });
  opts.current = { x0, x1, min: minSpan ?? (x1 - x0) / 40, plot };
  (0, import_react3.useEffect)(() => {
    dom.current = [x0, x1];
    setDomain([x0, x1]);
  }, [x0, x1]);
  const clamp = (0, import_react3.useCallback)((na, nb) => {
    const { x0: X0, x1: X1, min } = opts.current;
    const span = Math.max(min, Math.min(X1 - X0, nb - na));
    const c = (na + nb) / 2;
    na = c - span / 2;
    nb = c + span / 2;
    if (na < X0) {
      nb += X0 - na;
      na = X0;
    }
    if (nb > X1) {
      na -= nb - X1;
      nb = X1;
    }
    return [Math.max(X0, na), Math.min(X1, nb)];
  }, []);
  const apply2 = (0, import_react3.useCallback)((na, nb) => {
    const r = clamp(na, nb);
    if (r[0] === dom.current[0] && r[1] === dom.current[1]) return;
    dom.current = r;
    setDomain(r);
  }, [clamp]);
  const glide = (0, import_react3.useCallback)((na, nb) => {
    cancelAnimationFrame(anim.current);
    if (reducedMotion()) return apply2(na, nb);
    const [sa, sb] = dom.current;
    const r = clamp(na, nb);
    let t0 = 0;
    const step = (t) => {
      if (!t0) t0 = t;
      const k = Math.min(1, (t - t0) / 220), e = 1 - Math.pow(1 - k, 3);
      apply2(sa + (r[0] - sa) * e, sb + (r[1] - sb) * e);
      if (k < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, [apply2, clamp]);
  const zoomAt = (0, import_react3.useCallback)((x, f, smooth) => {
    const [a, b] = dom.current;
    (smooth ? glide : apply2)(x - (x - a) * f, x + (b - x) * f);
  }, [apply2, glide]);
  (0, import_react3.useEffect)(() => {
    const box = boxRef.current;
    if (!box) return;
    const plotOf = () => opts.current.plot?.() ?? { left: 0, right: box.clientWidth };
    const toX = (px) => {
      const p = plotOf(), [a, b] = dom.current;
      return a + (px - p.left) / Math.max(1, p.right - p.left) * (b - a);
    };
    const mid = () => (dom.current[0] + dom.current[1]) / 2;
    let hintTimer = 0;
    const onWheel = (e) => {
      if (!(e.ctrlKey || e.metaKey)) {
        setHinting(true);
        clearTimeout(hintTimer);
        hintTimer = window.setTimeout(() => setHinting(false), 1400);
        return;
      }
      e.preventDefault();
      const r = box.getBoundingClientRect();
      zoomAt(toX(e.clientX - r.left), Math.exp(e.deltaY * 0.01), false);
    };
    const onDbl = (e) => {
      if (e.target.closest("[data-chart-controls]")) return;
      glide(opts.current.x0, opts.current.x1);
    };
    const onKey = (e) => {
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        zoomAt(mid(), 0.5, true);
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        zoomAt(mid(), 2, true);
      } else if (e.key === "0") {
        e.preventDefault();
        glide(opts.current.x0, opts.current.x1);
      }
    };
    const pts = /* @__PURE__ */ new Map();
    let drag = null;
    let pinch = null;
    const isZoomed = () => dom.current[1] - dom.current[0] < (opts.current.x1 - opts.current.x0) * 0.999;
    const onDown = (e) => {
      if (e.target.closest("[data-chart-controls], [data-chart-own-pointer], a, button")) return;
      pts.set(e.pointerId, e.clientX);
      if (pts.size === 2) {
        const [xa, xb] = [...pts.values()], r = box.getBoundingClientRect();
        pinch = { d: Math.abs(xa - xb) || 1, c: toX((xa + xb) / 2 - r.left), a: dom.current[0], b: dom.current[1] };
        drag = null;
      } else if (isZoomed()) {
        drag = { x: e.clientX, a: dom.current[0], b: dom.current[1] };
        box.setPointerCapture(e.pointerId);
        setDragging(true);
      }
    };
    const onMove = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, e.clientX);
      const p = plotOf(), w = Math.max(1, p.right - p.left);
      if (pinch && pts.size >= 2) {
        const [xa, xb] = [...pts.values()], f = pinch.d / (Math.abs(xa - xb) || 1);
        apply2(pinch.c - (pinch.c - pinch.a) * f, pinch.c + (pinch.b - pinch.c) * f);
      } else if (drag) {
        const dx = (e.clientX - drag.x) / w * (drag.b - drag.a);
        apply2(drag.a - dx, drag.b - dx);
      }
    };
    const onUp = (e) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (!pts.size) {
        drag = null;
        setDragging(false);
      }
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    box.addEventListener("dblclick", onDbl);
    box.addEventListener("keydown", onKey);
    box.addEventListener("pointerdown", onDown);
    box.addEventListener("pointermove", onMove);
    box.addEventListener("pointerup", onUp);
    box.addEventListener("pointercancel", onUp);
    return () => {
      clearTimeout(hintTimer);
      cancelAnimationFrame(anim.current);
      box.removeEventListener("wheel", onWheel);
      box.removeEventListener("dblclick", onDbl);
      box.removeEventListener("keydown", onKey);
      box.removeEventListener("pointerdown", onDown);
      box.removeEventListener("pointermove", onMove);
      box.removeEventListener("pointerup", onUp);
      box.removeEventListener("pointercancel", onUp);
    };
  }, [apply2, glide, zoomAt]);
  const zoomed = domain[1] - domain[0] < (x1 - x0) * 0.999;
  return {
    boxRef,
    domain,
    zoomed,
    dragging,
    hinting,
    set: glide,
    zoomIn: () => zoomAt((dom.current[0] + dom.current[1]) / 2, 0.5, true),
    zoomOut: () => zoomAt((dom.current[0] + dom.current[1]) / 2, 2, true),
    reset: () => glide(x0, x1)
  };
}
function chartBoxClass(zoom) {
  return cn(
    "group/chart relative touch-pan-y focus-visible:rounded-row focus-visible:outline-offset-4",
    zoom.zoomed && "cursor-grab",
    zoom.dragging && "cursor-grabbing select-none"
  );
}
var ctlBtn = "inline-grid size-7 place-items-center rounded-card border border-line bg-[color-mix(in_srgb,var(--surface)_88%,transparent)] text-fg-2 hover:border-fg-3 hover:text-fg";
function ChartZoomControls({ zoom }) {
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
    "div",
    {
      "data-chart-controls": true,
      className: cn(
        "absolute top-1.5 right-1.5 z-[3] flex items-center gap-1 opacity-55 transition-opacity duration-150 group-hover/chart:opacity-100 group-focus-within/chart:opacity-100",
        zoom.zoomed && "opacity-100"
      ),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
          "span",
          {
            "aria-hidden": true,
            className: cn(
              "pointer-events-none rounded-row bg-surface-2 px-2 py-0.5 text-xs whitespace-nowrap text-fg-2 opacity-0 transition-[opacity,translate] duration-200 [@media(hover:none)]:hidden",
              zoom.hinting ? "translate-x-0 opacity-100" : "translate-x-1"
            ),
            children: [
              mac ? "\u2318" : "Ctrl",
              " + scroll to zoom"
            ]
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { type: "button", "aria-label": "Zoom in", onClick: zoom.zoomIn, className: ctlBtn, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Icon, { name: "plus", size: 14, strokeWidth: 1.6 }) }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { type: "button", "aria-label": "Zoom out", onClick: zoom.zoomOut, className: ctlBtn, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Icon, { name: "minus", size: 14, strokeWidth: 1.6 }) }),
        zoom.zoomed && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { type: "button", "aria-label": "Show the whole range", onClick: zoom.reset, className: ctlBtn, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("svg", { viewBox: "0 0 16 16", width: 14, height: 14, fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("path", { d: "M3.5 8a4.5 4.5 0 1 0 1.3-3.2M3.5 2.8v2.4h2.4" }) }) })
      ]
    }
  );
}
function ChartTip({ x, y, children, className }) {
  const ref = (0, import_react3.useRef)(null);
  const [pos, setPos] = (0, import_react3.useState)([x, y]);
  (0, import_react3.useLayoutEffect)(() => {
    const el = ref.current, box = el?.parentElement;
    if (!el || !box) return;
    const w = el.offsetWidth, h = el.offsetHeight, W = box.clientWidth;
    const px = x + 14 + w > W ? x - 14 - w : x + 14;
    setPos([Math.round(Math.max(4, px)), Math.round(Math.max(4, y - h - 10))]);
  }, [x, y, children]);
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
    "div",
    {
      ref,
      "aria-hidden": true,
      style: { transform: `translate(${pos[0]}px, ${pos[1]}px)` },
      className: cn(
        "pointer-events-none absolute top-0 left-0 z-[4] grid max-w-[260px] min-w-[120px] gap-0.5 rounded-card border border-line bg-surface px-2.5 py-2 text-xs leading-snug text-fg shadow-overlay",
        className
      ),
      children
    }
  );
}

// src/primitives.tsx
var import_jsx_runtime8 = require("react/jsx-runtime");
var BUTTON = {
  primary: "rounded-row bg-violet text-on-violet hover:bg-violet-hover active:bg-violet-press",
  secondary: "rounded-row bg-btn-2 text-btn-2-fg hover:bg-btn-2-hover hover:text-btn-2-fg-hover",
  neutral: "rounded-row bg-surface-3 text-fg hover:bg-raised",
  ghost: "rounded-row bg-transparent text-fg-2 hover:bg-surface-2 hover:text-fg",
  /* The top bar's wallet button: a white pill with the elevation ring */
  pill: "rounded-full bg-surface text-fg shadow-elev-1 hover:shadow-elev-1-hover"
};
function buttonClass(variant = "neutral", { block = false, small = false } = {}) {
  return cn(
    "relative inline-flex shrink-0 items-center justify-center gap-2 font-medium leading-none whitespace-nowrap no-underline select-none",
    "transition-[background-color,color,box-shadow,scale] duration-150 active:scale-96",
    "disabled:pointer-events-none disabled:bg-surface-2 disabled:text-fg-3 disabled:shadow-none",
    small ? "h-8 px-3 text-caption" : "h-11 px-4 text-ui",
    block && "w-full",
    BUTTON[variant]
  );
}
function Button({ variant = "neutral", block, small, className, type = "button", ...rest }) {
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type, className: cn(buttonClass(variant, { block, small }), className), ...rest });
}
var BADGE = {
  neutral: "bg-surface-3 text-fg-2",
  violet: "bg-violet-soft text-btn-2-fg",
  pass: "bg-pass-soft text-pass",
  fail: "bg-fail-soft text-fail",
  pos: "bg-pos-soft text-pos",
  neg: "bg-neg-soft text-neg",
  warn: "bg-warn-soft text-warn",
  info: "bg-info-soft text-info"
};
function Badge({ tone = "neutral", children, className }) {
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { className: cn("inline-flex h-[22px] items-center rounded-full px-2 text-xs font-medium whitespace-nowrap", BADGE[tone], className), children });
}
var CHAINS = {
  1: { name: "Ethereum", dot: "bg-chain-ethereum" },
  10: { name: "OP Mainnet", dot: "bg-chain-op" },
  100: { name: "Gnosis", dot: "bg-chain-gnosis" },
  8453: { name: "Base", dot: "bg-chain-base" }
};
function ChainDot({ chainId, className }) {
  const c = CHAINS[chainId];
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("span", { className: cn("inline-flex items-center gap-1.5 whitespace-nowrap", className), children: [
    /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("i", { "aria-hidden": true, className: cn("size-2 rounded-full", c?.dot ?? "bg-fg-2") }),
    c?.name ?? `Chain ${chainId}`
  ] });
}
function PageTitle({ title, lead, className }) {
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className, children: [
    /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("h1", { className: "max-w-[22ch] text-h1 md:text-h1-lg", children: title }),
    lead && /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "mt-3 max-w-[62ch] text-body text-fg-2", children: lead })
  ] });
}
function SectionHeader({ id, title, aside, className }) {
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: cn("mb-3 flex flex-wrap items-baseline justify-between gap-4", className), children: [
    /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("h2", { id, className: "text-lead md:text-title", children: title }),
    aside
  ] });
}
var moreLinkClass = "group inline-flex min-h-11 items-center gap-1.5 text-ui font-medium text-link no-underline hover:underline hover:underline-offset-3";
function MoreArrow() {
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { "aria-hidden": true, className: "inline-block transition-transform duration-150 group-hover:translate-x-[3px] motion-reduce:transition-none", children: "\u2192" });
}
function DisclosureButton({ open, onToggle, controls, children }) {
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(
    "button",
    {
      type: "button",
      "aria-expanded": open,
      "aria-controls": controls,
      onClick: onToggle,
      className: "-ml-2 mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-row px-2 text-caption text-fg-2 hover:text-fg",
      children: [
        children,
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(Icon, { name: "chevron-down", size: 14, className: cn("transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180") })
      ]
    }
  );
}

// src/index.ts
var SEER_FONTS_URL = "https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400..600&family=Host+Grotesk:ital,wght@0,300..800;1,300..800&family=Instrument+Serif:ital@0;1&display=swap";
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  AppFooter,
  AppHeader,
  AppShell,
  Badge,
  Button,
  CHAINS,
  ChainDot,
  ChartTip,
  ChartZoomControls,
  DisclosureButton,
  Icon,
  MoreArrow,
  PageTitle,
  SEER_APPS,
  SEER_FONTS_URL,
  SEER_FOOTER_COLUMNS,
  SEER_TAGLINE,
  SectionHeader,
  SeerLockup,
  SeerMark,
  THEME_STORAGE_KEY,
  ThemeScript,
  ThemeToggle,
  buttonClass,
  chartBoxClass,
  cn,
  moreLinkClass,
  themeScript,
  useChartZoom,
  useTheme
});
