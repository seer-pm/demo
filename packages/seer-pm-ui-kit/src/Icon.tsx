import type { SVGProps } from "react";

/* One drawn set (Lucide geometry, ISC) on a 24 grid, stroked in currentColor at 1.5px. */
const ICONS = {
  "chevron-down": <path d="m6 9 6 6 6-6" />,
  "chevron-right": <path d="m9 18 6-6-6-6" />,
  "arrow-right": <path d="M5 12h14M13 6l6 6-6 6" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </>
  ),
  moon: <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  x: <path d="M18 6 6 18M6 6l12 12" />,
  plus: <path d="M5 12h14M12 5v14" />,
  minus: <path d="M5 12h14" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 16v-4M12 8h.01" />
    </>
  ),
  check: <path d="M20 6 9 17l-5-5" />,
  alert: (
    <>
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
      <path d="M12 9v4M12 17h.01" />
    </>
  ),
  "external-link": <path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />,
  vote: (
    <>
      <path d="m9 12 2 2 4-4" />
      <path d="M5 7c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v12H5V7Z" />
      <path d="M22 19H2" />
    </>
  ),
  wallet: (
    <>
      <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
      <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
    </>
  ),
  /* Product icons: one per Seer app */
  "app-seer": (
    <>
      <path d="M4 8h16" />
      <path d="M4 8q2.667 4 5.333 0q2.667 4 5.334 0q2.666 4 5.333 0" />
      <path d="M6 8v12M18 8v12M6 15h12" />
    </>
  ),
  "app-risk": <path d="M3 7h18M12 4v3M7 9v8M12 9v8M17 9v8M3 19h18" />,
  "app-foresight": (
    <>
      <path d="M12 4v16M8 20h8M5 7h14" />
      <path d="M2 14a3 3 0 0 0 6 0L5 7zM16 14a3 3 0 0 0 6 0L19 7z" />
    </>
  ),
  "app-futarchy": (
    <>
      <rect x="4" y="10" width="16" height="10" rx="1" />
      <path d="M10 20v-3a2 2 0 0 1 4 0v3" />
      <path d="M12 10V4" />
      <rect x="12" y="4" width="4" height="2.5" />
    </>
  ),
  "app-deep": (
    <>
      <path d="M4 20A8 12 0 0 1 20 20" />
      <path d="M8 20v-7h8v7" />
      <path d="M17 10.5V8M16 8h2" />
    </>
  ),
  "app-opportunity": (
    <>
      <rect x="3" y="5" width="18" height="11" rx="1" />
      <path d="M7 16v4M17 16v4" />
      <rect x="6" y="8" width="5" height="5" />
      <rect x="13" y="7" width="5" height="6" />
    </>
  ),
} as const;

export type IconName = keyof typeof ICONS;

export type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  name: IconName;
  /** Pixel size; default 16 */
  size?: number;
  /** Accessible name; without it the icon is decorative */
  label?: string;
};

export function Icon({ name, size = 16, label, strokeWidth = 1.5, ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      {...rest}
      style={{ flex: "none", ...rest.style }}
    >
      {ICONS[name]}
    </svg>
  );
}

/**
 * The winner's icon element: `<svg class="ef-icon">`, sized and stroked by ef/core.css (16px, 20px in
 * the top bar's buttons). Use it inside the winner's components so their CSS can size it.
 */
export function EfIcon({ name, size, label, className, ...rest }: Omit<IconProps, "size"> & { size?: 14 | 16 | 20 }) {
  const cls = ["ef-icon", size === 20 ? "ef-icon--20" : size === 14 ? "ef-icon--14" : "", className].filter(Boolean).join(" ");
  return (
    <svg viewBox="0 0 24 24" className={cls} focusable="false" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} {...rest}>
      {ICONS[name]}
    </svg>
  );
}

/** The Seer apps' 18px picons, as the winner's footer draws them (class if-picon) */
export function AppIcon({ name }: { name: IconName }) {
  return (
    <svg className="if-picon" viewBox="0 0 24 24" width={18} height={18} aria-hidden focusable="false">
      {ICONS[name]}
    </svg>
  );
}
