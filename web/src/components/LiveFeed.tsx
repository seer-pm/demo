import { useAllCollectionsMarkets } from "@/hooks/collections/useAllCollectionsMarkets";
import { useIsConnectedAndSignedIn } from "@/hooks/useIsConnectedAndSignedIn";
import { useLiveFeed } from "@/hooks/useLiveFeed";
import { type LiveEvent, buildFeed, feedDay } from "@/lib/live-feed";
import { paths } from "@/lib/paths";
import { type Market, fetchMarkets } from "@seer-pm/sdk";
import { CHAINS, EfIcon } from "@seer-pm/ui-kit";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import MarketFavorite from "./Market/Header/MarketFavorite";

const SEEN_KEY = "live-feed.seen";
const PAGE = 12;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function FeedItem({ e }: { e: LiveEvent }) {
  const m = e.market;
  return (
    <li className="if-feed-item" data-kind={e.kind}>
      <a className="if-feed-q if-stretch" href={paths.market(m.url || m.id, m.chainId)} title={m.name}>
        {m.name}
      </a>
      <p className="if-feed-what">
        <span className="if-feed-dot" aria-hidden="true" />
        <b>{e.label}</b>
        {e.what && <> · {e.what}</>}
      </p>
      <p className="if-feed-meta">
        <span>{e.at === null ? <span className="if-feed-tag">latest state</span> : feedDay(e.at)}</span>
        <span className="if-chain" data-chain={m.chainId}>
          {CHAINS[m.chainId]?.name ?? `Chain ${m.chainId}`}
        </span>
        <MarketFavorite market={{ id: m.id, marketName: m.name }} />
      </p>
    </li>
  );
}

/** `markets-search` answers with 100 markets at most, and the same id can be a market on more than one chain */
const IDS_PER_SEARCH = 50;

async function fetchFollowedMarkets(ids: string[]): Promise<Market[]> {
  const chunks = Array.from({ length: Math.ceil(ids.length / IDS_PER_SEARCH) }, (_, i) =>
    ids.slice(i * IDS_PER_SEARCH, (i + 1) * IDS_PER_SEARCH),
  );
  const results = await Promise.all(chunks.map((marketIds) => fetchMarkets({ marketIds, type: "" })));
  return results.flatMap((result) => result.markets);
}

/** The markets the reader follows (their collections), as feed items: their events, then their states now */
function useFollowingItems(enabled: boolean) {
  const signedIn = useIsConnectedAndSignedIn();
  const followed = useAllCollectionsMarkets();
  const ids = useMemo(() => [...new Set((followed.data ?? []).map((x) => x.marketId))].sort(), [followed.data]);
  const markets = useQuery({
    queryKey: ["useFollowedMarkets", ids],
    enabled: enabled && ids.length > 0,
    queryFn: () => fetchFollowedMarkets(ids),
  });
  const items = useMemo(() => {
    if (!markets.data) return [];
    const { events, latest } = buildFeed(markets.data, Date.now());
    return [...events, ...latest];
  }, [markets.data]);
  const failed = [followed, markets].find((query) => query.isError && !query.data);
  return {
    signedIn,
    items,
    loading: followed.isLoading || markets.isLoading,
    retry: failed && (() => failed.refetch()),
  };
}

/**
 * The design's Live pane: a bookmark on the right edge opens a pane with what happened lately on the funded
 * markets ("For you") and on the markets in the reader's collections ("Following"). The bookmark
 * counts what is new since the pane was last opened, slides in after load and squeezes now and then until the
 * pane has been opened once. F toggles the pane, Escape closes it.
 */
export function LiveFeed() {
  const pid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const bmRef = useRef<HTMLButtonElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [shownPane, setShownPane] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const [tab, setTab] = useState<"all" | "following">("all");
  const [shown, setShown] = useState(PAGE);
  const [seen, setSeen] = useState<number | null>(null);

  const feedQuery = useLiveFeed();
  const feed = feedQuery.data;
  const following = useFollowingItems(open && tab === "following");
  const items = tab === "all" ? (feed ? [...feed.events, ...feed.latest] : []) : following.items;
  const fresh = feed && seen !== null ? feed.events.filter((e) => (e.at ?? 0) > seen).length : 0;

  useEffect(() => {
    const v = Number(localStorage.getItem(SEEN_KEY));
    // A first visit counts the last month as new
    setSeen(v > 0 ? v : Math.floor(Date.now() / 1000) - 30 * 86400);
  }, []);

  const openPane = () => {
    returnTo.current = document.activeElement as HTMLElement | null;
    setShownPane(true);
    setEverOpened(true);
    // Mounted hidden first, so the slide has a start
    requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
    if (feed) {
      localStorage.setItem(SEEN_KEY, String(feed.generatedAt));
      setSeen(feed.generatedAt);
    }
  };
  const close = (refocus = true) => {
    setOpen(false);
    window.setTimeout(() => setShownPane(false), reducedMotion() ? 0 : 260);
    if (refocus) (returnTo.current && document.contains(returnTo.current) ? returnTo.current : bmRef.current)?.focus();
  };
  const toggle = () => (open ? close() : openPane());

  useEffect(() => {
    document.body.classList.toggle("if-feed-open", open);
    if (open) {
      const t = window.setTimeout(
        () => paneRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus(),
        30,
      );
      return () => window.clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        e.preventDefault();
        close();
        return;
      }
      if ((e.key !== "f" && e.key !== "F") || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable))
        return;
      e.preventDefault();
      toggle();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  // Slide in after load, then squeeze every 10s (the count pulsing with it) until the pane is opened once
  useEffect(() => {
    const bm = bmRef.current;
    if (!bm || reducedMotion() || !bm.animate) return;
    bm.animate(
      [{ transform: "translateX(110%)" }, { transform: "translateX(-3px)", offset: 0.75 }, { transform: "none" }],
      {
        duration: 560,
        delay: 900,
        easing: EASE,
        fill: "backwards",
      },
    );
  }, []);
  useEffect(() => {
    const bm = bmRef.current;
    if (!bm || everOpened || reducedMotion() || !bm.animate) return;
    const timer = window.setInterval(() => {
      if (document.hidden || bm.matches(":hover, :focus")) return;
      bm.animate(
        [
          { transform: "none" },
          { transform: "scaleX(.6)", offset: 0.35 },
          { transform: "scaleX(1.18)", offset: 0.7 },
          { transform: "none" },
        ],
        { duration: 700, easing: EASE },
      );
      bm.querySelector(".if-bookmark-count")?.animate(
        [{ transform: "none" }, { transform: "scale(1.35)", offset: 0.4 }, { transform: "none" }],
        { duration: 700, easing: EASE },
      );
    }, 10000);
    return () => window.clearInterval(timer);
  }, [everOpened]);

  // More items as the list scrolls to its end
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !shownPane) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setShown((n) => n + PAGE);
      },
      { root: scrollRef.current, rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shownPane, tab]);

  const pick = (t: "all" | "following") => {
    setTab(t);
    setShown(PAGE);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  };

  // Swipe right to close (touch and pen)
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const loading = tab === "all" ? feedQuery.isLoading : following.loading;
  const retry = tab === "all" ? feedQuery.isError && !feed && (() => feedQuery.refetch()) : following.retry;
  const empty =
    tab === "following"
      ? following.signedIn
        ? "Nothing followed yet. Star a market and it shows up here."
        : "Sign in and star a market, and it shows up here."
      : "Nothing yet.";
  const visible = items.slice(0, shown);
  const done = shown >= items.length;

  return (
    <>
      <button
        ref={bmRef}
        type="button"
        className="if-bookmark"
        aria-expanded={open}
        aria-controls={pid}
        aria-keyshortcuts="F"
        aria-label={`Live feed${fresh ? `, ${fresh} new` : ""}`}
        onClick={toggle}
      >
        {fresh > 0 && !everOpened && (
          <span className="if-bookmark-count" aria-hidden="true">
            {fresh > 9 ? "9+" : fresh}
          </span>
        )}
        <span className="if-bookmark-word" aria-hidden="true">
          Live
        </span>
      </button>
      <aside
        ref={paneRef}
        className={`if-feed${open ? " is-open" : ""}`}
        id={pid}
        aria-labelledby={`${pid}-h`}
        hidden={!shownPane}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") swipe.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (s && e.clientX - s.x > 80 && Math.abs(e.clientY - s.y) < 60) close();
        }}
        onPointerCancel={() => {
          swipe.current = null;
        }}
      >
        <div className="if-feed-head">
          <h2 className="if-feed-title" id={`${pid}-h`}>
            Recent
          </h2>
          {feed && <span className="if-feed-sub">as of {feedDay(feed.generatedAt)}</span>}
          <button type="button" className="if-iconbtn if-feed-x" aria-label="Close live feed" onClick={() => close()}>
            <EfIcon name="x" />
          </button>
        </div>
        <div className="ef-utabs if-feed-tabs" role="tablist" aria-label="Feed">
          {(
            [
              ["all", "For you"],
              ["following", "Following"],
            ] as const
          ).map(([value, label], i, all) => (
            <button
              key={value}
              type="button"
              className="ef-utab"
              role="tab"
              id={`${pid}-t-${value}`}
              aria-selected={tab === value}
              aria-controls={`${pid}-p`}
              tabIndex={tab === value ? 0 : -1}
              onClick={() => pick(value)}
              onKeyDown={(e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                e.preventDefault();
                const next = all[1 - i][0];
                pick(next);
                document.getElementById(`${pid}-t-${next}`)?.focus();
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          ref={scrollRef}
          className="if-feed-scroll"
          id={`${pid}-p`}
          role="tabpanel"
          aria-labelledby={`${pid}-t-${tab}`}
          tabIndex={-1}
        >
          <ol className="if-feed-list">
            {loading ? (
              [0, 1, 2].map((n) => <li key={n} className="shimmer-container h-[104px] rounded-card" aria-hidden />)
            ) : retry ? (
              <li className="if-feed-empty" role="alert">
                {tab === "following" ? "The markets you follow" : "The latest events"} could not be loaded.{" "}
                <button type="button" className="mk-link" onClick={retry}>
                  Try again
                </button>
              </li>
            ) : visible.length === 0 ? (
              <li className="if-feed-empty">{empty}</li>
            ) : (
              visible.map((e) => <FeedItem key={e.key} e={e} />)
            )}
          </ol>
          <div ref={sentinelRef} className="if-feed-sentinel" aria-hidden="true" />
          {!loading && done && items.length > 0 && (
            <p className="if-feed-end">{tab === "following" ? "End of the markets you follow." : "End of the feed."}</p>
          )}
        </div>
      </aside>
    </>
  );
}
