import { useCallback, useSyncExternalStore } from "react";
import { Icon } from "./Icon";
import { cn } from "./cn";

export type Theme = "light" | "dark";

/** localStorage key that keeps the reader's choice */
export const THEME_STORAGE_KEY = "seer-theme";

/* The theme lives on <html data-theme>. The `dark` class is set alongside it for apps whose
   Tailwind `dark:` variant is class-based. */
function apply(theme: Theme) {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.classList.toggle("dark", theme === "dark");
}

/**
 * Inline script for <head>: applies the stored theme before the first paint, so a saved
 * choice never flashes the default first.
 */
export function themeScript(defaultTheme: Theme = "light") {
  return `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t!=="light"&&t!=="dark")t=${JSON.stringify(defaultTheme)};var r=document.documentElement;r.setAttribute("data-theme",t);r.classList.toggle("dark",t==="dark")}catch(e){}})();`;
}

/** Render inside <head> (Next: pages/_document; Vite: index.html can inline themeScript() instead) */
export function ThemeScript({ defaultTheme = "light" }: { defaultTheme?: Theme }) {
  return <script dangerouslySetInnerHTML={{ __html: themeScript(defaultTheme) }} />;
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function readTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

/** The current theme and a setter that stores the choice. Re-renders when anything changes it */
export function useTheme(defaultTheme: Theme = "light") {
  const theme = useSyncExternalStore(subscribe, readTheme, () => defaultTheme);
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

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggle } = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button type="button" onClick={toggle} aria-label={`Switch to ${next} theme`} className={cn(iconButton, className)}>
      <Icon name={theme === "dark" ? "sun" : "moon"} size={20} />
    </button>
  );
}

/** 44px round icon button used in the top bar */
export const iconButton =
  "relative inline-grid size-11 shrink-0 cursor-pointer place-items-center rounded-full disabled:cursor-default text-fg-2 transition-colors duration-150 hover:bg-surface-2 hover:text-fg";
