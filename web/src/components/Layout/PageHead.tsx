import type { ReactNode } from "react";

/** A page's title and lede, as the markets list sets them, with room on the right for page actions */
export function PageHead({ title, lede, children }: { title: ReactNode; lede?: ReactNode; children?: ReactNode }) {
  return (
    <header className="pg-head">
      <div className="pg-head-t">
        <h1 className="pg-h1">{title}</h1>
        {lede && <div className="pg-lede">{lede}</div>}
      </div>
      {children && <div className="pg-head-a">{children}</div>}
    </header>
  );
}
