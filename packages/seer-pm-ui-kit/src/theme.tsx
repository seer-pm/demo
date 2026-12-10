import { useCallback, useEffect, useSyncExternalStore } from "react";
import { EfIcon } from "./Icon";
import { cn } from "./cn";

export type Theme = "light" | "dark";
/** "system" follows the reader's OS until they pick one, as the winner's design does */
export type ThemeDefault = Theme | "system";

/** localStorage key that keeps the reader's choice */
export const THEME_STORAGE_KEY = "seer-theme";

/* The theme lives on <html data-theme>. The `dark` class is set alongside it for apps whose
   Tailwind `dark:` variant is class-based. */
function apply(theme: Theme) {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.classList.toggle("dark", theme === "dark");
}

function stored(): Theme | null {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    return v === "light" || v === "dark" ? v : null;
  } catch {
    return null;
  }
}

function osTheme(): Theme {
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/**
 * Inline script for <head>: applies the stored theme (or, with "system", the OS one) before the
 * first paint, so a saved choice never flashes the default first.
 */
export function themeScript(defaultTheme: ThemeDefault = "system") {
  return `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t!=="light"&&t!=="dark"){t=${JSON.stringify(
    defaultTheme,
  )};if(t==="system")t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}var r=document.documentElement;r.setAttribute("data-theme",t);r.classList.toggle("dark",t==="dark")}catch(e){}})();`;
}

/** Render inside <head> (Next: pages/_document; Vite: index.html can inline themeScript() instead) */
export function ThemeScript({ defaultTheme = "system" }: { defaultTheme?: ThemeDefault }) {
  return <script dangerouslySetInnerHTML={{ __html: themeScript(defaultTheme) }} />;
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function readTheme(): Theme {
  const a = document.documentElement.getAttribute("data-theme");
  return a === "light" || a === "dark" ? a : osTheme();
}

/** The current theme and a setter that stores the choice. Re-renders when anything changes it */
export function useTheme(defaultTheme: Theme = "light") {
  const theme = useSyncExternalStore(subscribe, readTheme, () => defaultTheme);
  // Until the reader picks a theme, follow the OS when it changes
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: light)");
    if (!mq) return;
    const onChange = () => {
      if (!stored()) apply(osTheme());
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const setTheme = useCallback((t: Theme) => {
    apply(t);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, t);
    } catch {
      /* private mode: the choice lasts for this page */
    }
  }, []);
  const toggle = useCallback(() => setTheme(readTheme() === "dark" ? "light" : "dark"), [setTheme]);
  return { theme, setTheme, toggle };
}

/** The top bar's theme button: moon in light, sun in dark (winner: [data-theme-toggle].sa-iconbtn) */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggle } = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button type="button" onClick={toggle} aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`} className={cn("sa-iconbtn", className)}>
      <EfIcon name={theme === "dark" ? "sun" : "moon"} />
    </button>
  );
}

/** 44px round icon button used in the top bar */
export const iconButton = "sa-iconbtn cursor-pointer disabled:cursor-default";
