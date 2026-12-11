# @seer-pm/ui-kit

Design tokens, the Tailwind 4 theme and shared React components for Seer's sites
(the rebrand: Seer app, Futarchy, Deep, Opportunity, Riskline).

## Use it

```css
/* app.css, Tailwind 4 */
@import "tailwindcss";
@import "@seer-pm/ui-kit/styles.css";
/* only if you render the kit's AppShell / AppHeader */
@import "@seer-pm/ui-kit/standalone.css";
```

Peers: `react`, `react-dom` (the Sheet renders through a portal) and `tailwindcss` 4.

Render `<ThemeScript />` in `<head>` (follows the OS until the user picks a theme; pass
`defaultTheme="light"` or `"dark"` to fix it; `html[data-theme="dark"]` switches),
load the fonts from `SEER_FONTS_URL` or self-host them and set `--seer-font-sans`, `-serif`, `-mono`,
then build pages with `AppShell` (or `AppHeader` and `AppFooter`). Pass your router's link as `Link`.

Utilities follow the tokens and the theme: `bg-surface`, `text-fg-2`, `border-line`, `text-pass`,
`bg-chain-gnosis`, `rounded-card`, `shadow-elev-1`, `text-ui`, `text-title`, `font-mono`…

## Build

`yarn workspace @seer-pm/ui-kit build` writes `dist/` (JS, types and `dist/styles`).
`npm publish` from this folder runs the build first (`prepublishOnly`).

## Changes

- **0.0.8:** `SEER_APPS` lists Foresight ("judgement at scale", icon `app-foresight`). `AppFooter`
  takes `apps={false}` to leave out the Seer apps row, for a site whose menu already lists them.
- **0.0.7:** `AppFooter` prints no design credit. Breaking: its `credit` prop and the
  `SEER_DESIGN_CREDIT` export are gone.
- **0.0.6:** `styles.css` loads the reset (`ef/base.css`, `base.css`) in the `base` layer, so an app's
  `@layer base` rules and its components override element defaults such as `p { max-width }` without
  extra specificity.
- **0.0.5:** the Rebrand Part II winner's look (InfoFi). Its CSS verbatim in `styles/ef/`, a new
  `standalone.css` entry, and AppHeader, AppFooter, AppShell and Sheet in its markup. The Sheet is a
  bottom sheet on phones and a centred dialog from 768px. Footer links to seer.pm and its subdomains
  carry no ↗. New exports: `useAppDocument`, `pillButtonClass`, `SEER_DESIGN_CREDIT`, `AppIcon`,
  `EfIcon`, `iconButton`, `ThemeDefault`. Breaking: `styles/tokens.css` is gone (its names come
  from `ef/tokens.css`), `ThemeScript` defaults to `"system"`, and `react-dom` is a new peer.
- **0.0.4:** the pointer cursor on the kit's buttons.
- **0.0.3:** Seer's raven logo in `SeerMark` and `SeerLockup` (use `SeerMark` alone below 32px).
