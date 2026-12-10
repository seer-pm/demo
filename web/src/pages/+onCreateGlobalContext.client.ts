import { initAnalytics } from "@/lib/analytics";

// Runs once in the browser before the first render, so pages can track events from their first effect.
export default function onCreateGlobalContext() {
  initAnalytics();
}
