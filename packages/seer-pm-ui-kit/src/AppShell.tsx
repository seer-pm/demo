import { useEffect, type ReactNode } from "react";
import { AppFooter, type AppFooterProps } from "./AppFooter";
import { AppHeader, type AppHeaderProps } from "./AppHeader";
import { cn } from "./cn";

export type AppShellProps = {
  header: AppHeaderProps;
  footer?: Omit<AppFooterProps, "appId">;
  children: ReactNode;
  /** Classes for <main>; it is the winner's .sa-main (1280px, 24px gutters, 16px on phones) */
  mainClassName?: string;
};

/**
 * Marks the document for a standalone Seer app, as the winner's pages do: <html data-product> picks
 * the product accent (and the glow behind the top of the page), <body class="sa-app-body"> clears
 * the fixed top bar. Put the same attributes in the app's HTML too, so the first paint has them.
 */
export function useAppDocument(appId: AppHeaderProps["appId"]) {
  useEffect(() => {
    const html = document.documentElement;
    const before = html.getAttribute("data-product");
    html.setAttribute("data-product", appId);
    document.body.classList.add("sa-app-body");
    return () => {
      if (before) html.setAttribute("data-product", before);
      else html.removeAttribute("data-product");
      document.body.classList.remove("sa-app-body");
    };
  }, [appId]);
}

/** A standalone Seer app page: product accent and glow, header, main column and footer */
export function AppShell({ header, footer, children, mainClassName }: AppShellProps) {
  useAppDocument(header.appId);
  return (
    <>
      <AppHeader {...header} />
      <main id="main" className={cn("sa-main", mainClassName)}>
        {children}
      </main>
      <AppFooter appId={header.appId} {...footer} />
    </>
  );
}
