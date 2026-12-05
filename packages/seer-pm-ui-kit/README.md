# @seer-pm/ui-kit

Design tokens, the Tailwind 4 theme and shared React components for Seer's sites
(the rebrand: Seer app, Futarchy, Deep, Opportunity, Riskline).

## Use it

```css
/* app.css, Tailwind 4 */
@import "tailwindcss";
@import "@seer-pm/ui-kit/styles.css";
```

Render `<ThemeScript />` in `<head>` (light by default; `html[data-theme="dark"]` switches),
load the fonts from `SEER_FONTS_URL` or self-host them and set `--seer-font-sans`, `-serif`, `-mono`,
then build pages with `AppShell` (or `AppHeader` and `AppFooter`). Pass your router's link as `Link`.

Utilities follow the tokens and the theme: `bg-surface`, `text-fg-2`, `border-line`, `text-pass`,
`bg-chain-gnosis`, `rounded-card`, `shadow-elev-1`, `text-ui`, `text-title`, `font-mono`…

## Build

`yarn workspace @seer-pm/ui-kit build` writes `dist/` (JS, types and `dist/styles`).
