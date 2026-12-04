import type { ReactNode } from "react";
import { AppFooter, type AppFooterProps } from "./AppFooter";
import { AppHeader, type AppHeaderProps } from "./AppHeader";
import { cn } from "./cn";

export type AppShellProps = {
  header: AppHeaderProps;
  footer?: Omit<AppFooterProps, "appId">;
  children: ReactNode;
  /** Classes for <main>; it is 1280px wide with the page gutters by default */
  mainClassName?: string;
};

/** A standalone Seer app page: product accent and glow, header, main column and footer */
export function AppShell({ header, footer, children, mainClassName }: AppShellProps) {
  return (
    <div data-product={header.appId} className="seer-glow flex min-h-screen flex-col pt-16">
      <AppHeader {...header} />
      <main id="main" className={cn("mx-auto w-full max-w-[1280px] grow px-4 pt-6 pb-12 md:px-8 md:pt-8 md:pb-16", mainClassName)}>
        {children}
      </main>
      <AppFooter appId={header.appId} {...footer} />
    </div>
  );
}
