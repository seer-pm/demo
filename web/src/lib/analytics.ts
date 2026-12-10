import { init } from "@plausible-analytics/tracker";

// Set only in the production deploy context, so deploy previews and local builds send no events.
const domain = import.meta.env.VITE_PLAUSIBLE_DOMAIN;

// Same-origin path that netlify.toml proxies to Plausible. A first-party request reaches Plausible
// past ad blockers, and the path avoids words like "analytics" or "plausible" that blocklists match.
const ENDPOINT = "/sp/api/event";

/** Starts Plausible, which also records a pageview on every client-side navigation. */
export function initAnalytics() {
  if (!domain) return;
  init({ domain, endpoint: ENDPOINT });
}
