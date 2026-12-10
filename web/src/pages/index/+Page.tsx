import { MarketCard } from "@/components/Market/MarketCard";
import { useMarketSummary } from "@/hooks/useMarketSummary";
import { paths } from "@/lib/paths";
import { useMarkets } from "@seer-pm/react";
import { type Market, MarketStatus } from "@seer-pm/sdk";
import { AppIcon, EfIcon, SEER_APPS } from "@seer-pm/ui-kit";
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { navigate } from "vike/client/router";

const OPEN_STATUSES = [
  MarketStatus.NOT_OPEN,
  MarketStatus.OPEN,
  MarketStatus.ANSWER_NOT_FINAL,
  MarketStatus.IN_DISPUTE,
];
const DAY = 86400;
const WINDOW = 30 * DAY;

function formatDate(ts: number) {
  return new Date(ts * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** The hero's backdrop of market cells, in the status colours. Seeded, so server and client draw the same mosaic */
function HeroCells() {
  const cols = 75;
  const rows = 24;
  let seed = 20261210;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const pick = () => {
    const r = rand();
    if (r < 0.55) return "s-open";
    if (r < 0.8) return "s-closed";
    if (r < 0.92) return "s-notopen";
    if (r < 0.96) return "s-waiting";
    if (r < 0.98) return "s-pending";
    return "s-dispute";
  };
  return (
    <div className="home-cells" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${cols}, 12px)` }}>
      {Array.from({ length: cols * rows }, (_, i) => (
        <i key={i} className={pick()} />
      ))}
    </div>
  );
}

/** The hero's question field: it suggests matching markets and opens one, or searches the list for the question */
function AskField({ placeholder }: { placeholder: string }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const [error, setError] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const { data } = useMarkets({ marketName: term, limit: 6, disabled: term.length < 2 });
  const items = term.length >= 2 ? (data?.markets ?? []) : [];
  const open = focused && items.length > 0;
  useEffect(() => setActive(-1), [term]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (open && active >= 0) {
      navigate(paths.market(items[active]));
      return;
    }
    if (!q.trim()) {
      setError("Type a question first.");
      return;
    }
    navigate(`/markets?marketName=${encodeURIComponent(q.trim())}`);
  };

  return (
    <form className="if-ask if-ask--hero" noValidate onSubmit={submit}>
      <div className="t-input-wrap">
        <label className="ef-sr-only" htmlFor={`${id}-q`}>
          Ask the market
        </label>
        <div className="if-ask-box t-input">
          <svg className="ef-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            className="if-ask-input"
            id={`${id}-q`}
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder={placeholder}
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={open && active >= 0 ? `${id}-o${active}` : undefined}
            aria-describedby={`${id}-err`}
            value={q}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(e) => {
              setQ(e.target.value);
              setError("");
            }}
            onKeyDown={(e) => {
              if (!open) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => (a + 1) % items.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
              } else if (e.key === "Escape") {
                setFocused(false);
              }
            }}
          />
          {q && (
            <button type="button" className="if-ask-clear" aria-label="Clear question" onClick={() => setQ("")}>
              <EfIcon name="x" size={20} />
            </button>
          )}
          <button type="submit" className="ef-btn ef-btn--primary ef-btn--pill if-ask-go">
            <span className="if-ask-go-label">Ask</span>
            <span className="if-ask-go-icon" aria-hidden="true">
              <EfIcon name="arrow-right" size={20} />
            </span>
            <span className="ef-sr-only if-ask-go-icon">Ask</span>
          </button>
        </div>
        <p className="t-error-msg" id={`${id}-err`} role="alert">
          {error}
        </p>
      </div>
      {/* biome-ignore lint/a11y/useFocusableInteractive: the input keeps focus for the listbox (combobox pattern) */}
      <ul
        className="if-suggest t-dropdown is-open"
        id={`${id}-list`}
        // The ARIA combobox pattern: focus stays in the input, which names the active option
        // biome-ignore lint/a11y/useSemanticElements: no native element is a combobox popup
        // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: same
        role="listbox"
        aria-label="Matching markets"
        hidden={!open}
      >
        {items.map((m, i) => (
          // The input keeps focus; the list is driven by its arrow keys, so options need no key handler of their own
          // biome-ignore lint/a11y/useFocusableInteractive: see above
          <li
            key={`${m.chainId}-${m.id}`}
            id={`${id}-o${i}`}
            // biome-ignore lint/a11y/useSemanticElements: an option of the combobox popup above
            // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: same
            role="option"
            aria-selected={i === active}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => navigate(paths.market(m))}
          >
            <svg className="ef-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span>{m.marketName}</span>
          </li>
        ))}
      </ul>
    </form>
  );
}

function SectionHead({ id, title, sub, children }: { id: string; title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="home-sec-head">
      <div>
        <h2 className="home-h2" id={id}>
          {title}
        </h2>
        {sub && <p className="home-sec-sub">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

/** The most funded open questions, one answer card per slide */
function AskedSlider({ markets, isPending }: { markets: Market[]; isPending: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const update = () => {
    const el = track.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
  };
  useEffect(update, [markets.length]);
  const slide = (dir: number) => {
    const el = track.current;
    const card = el?.firstElementChild as HTMLElement | null;
    if (el && card) el.scrollBy({ left: dir * (card.offsetWidth + 16), behavior: "smooth" });
  };
  return (
    <section className="home-sec" aria-labelledby="asked-h">
      <SectionHead id="asked-h" title="Asked by people, priced by markets" sub="Most money behind them right now.">
        <div className="home-arrows">
          <button
            type="button"
            className="if-iconbtn home-arrow"
            aria-label="Previous questions"
            aria-controls="asked-track"
            disabled={edge.start}
            onClick={() => slide(-1)}
          >
            <EfIcon name="chevron-right" style={{ transform: "rotate(180deg)" }} />
          </button>
          <button
            type="button"
            className="if-iconbtn home-arrow"
            aria-label="Next questions"
            aria-controls="asked-track"
            disabled={edge.end}
            onClick={() => slide(1)}
          >
            <EfIcon name="chevron-right" />
          </button>
        </div>
      </SectionHead>
      <div
        className="home-slider"
        id="asked-track"
        ref={track}
        // biome-ignore lint/a11y/useSemanticElements: the WAI carousel pattern names its track a region
        role="region"
        aria-roledescription="carousel"
        aria-label="Most funded questions"
        onScroll={update}
      >
        {isPending
          ? [0, 1, 2, 3].map((n) => (
              <div key={n} className="home-slide">
                <div className="shimmer-container h-[300px] rounded-card" />
              </div>
            ))
          : markets.map((m, i) => (
              <div
                key={`${m.chainId}-${m.id}`}
                className="home-slide"
                // biome-ignore lint/a11y/useSemanticElements: a slide of the carousel pattern
                role="group"
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${markets.length}`}
              >
                <MarketCard market={m} answer />
              </div>
            ))}
      </div>
      <p className="home-more">
        <a href="/markets">All markets →</a>
      </p>
    </section>
  );
}

const GLYPHS: Record<string, ReactNode> = {
  elections: (
    <>
      <path d="M14 40h68v40H14z" />
      <path d="M30 40V22h36v18" />
      <path d="M40 30h16" />
      <path d="M48 16l6 6-6 6" />
      <path d="M14 56h68" />
    </>
  ),
  crypto: (
    <>
      <circle cx="48" cy="48" r="30" />
      <circle cx="48" cy="48" r="20" />
      <path d="M44 38h8a5 5 0 0 1 0 10h-8zM44 48h9a5 5 0 0 1 0 10h-9zM44 36v24M49 34v4M49 58v4" />
    </>
  ),
  dao: (
    <path d="M30 54V30a4 4 0 0 1 8 0v18M38 46V24a4 4 0 0 1 8 0v22M46 46V26a4 4 0 0 1 8 0v22M54 48V34a4 4 0 0 1 8 0v20c0 12-8 20-18 20h-2c-8 0-12-4-16-10l-8-12a4 4 0 0 1 7-4l5 6" />
  ),
  funding: (
    <>
      <path d="M48 82V50" />
      <path d="M48 50L30 34M48 50l18-16M48 60L34 52M48 60l14-8" />
      <circle cx="30" cy="30" r="6" />
      <circle cx="66" cy="30" r="6" />
      <circle cx="48" cy="22" r="6" />
      <path d="M48 28v22" />
      <path d="M34 82h28" />
    </>
  ),
  safety: (
    <>
      <path d="M14 36L48 18l34 18" />
      <path d="M18 36h60" />
      <path d="M24 40v28M38 40v28M58 40v28M72 40v28" />
      <path d="M14 76h68M18 70h60" />
    </>
  ),
};

function NeedNumber({ market }: { market: Market }) {
  const s = useMarketSummary(market);
  if (!s.leadNum) return null;
  return (
    <p className="home-need-num">
      <b>
        {s.leadNum}
        {s.leadUnit && ` ${s.leadUnit}`}
      </b>
      <span>
        {market.marketName.length > 40 ? `${market.marketName.slice(0, 38)}…` : market.marketName} · {s.leadName}
      </span>
    </p>
  );
}

/** A need tile: a search of the list, headed by the number of its most funded question */
function SearchNeed({
  glyph,
  name,
  href,
  query,
}: { glyph: string; name: string; href: string; query: Parameters<typeof useMarkets>[0] }) {
  const { data } = useMarkets({ ...query, marketStatusList: OPEN_STATUSES, orderBy: "liquidityUSD", limit: 1 });
  const top = data?.markets[0];
  return (
    <NeedTile glyph={glyph} name={name} href={href}>
      {top && <NeedNumber market={top} />}
    </NeedTile>
  );
}

function NeedTile({ glyph, name, href, children }: { glyph: string; name: string; href: string; children: ReactNode }) {
  return (
    <li className="home-need">
      <a className="if-stretch" href={href}>
        <span className="home-need-name">{name}</span>
      </a>
      <svg className="home-glyph" viewBox="0 0 96 96" aria-hidden="true" focusable="false">
        {GLYPHS[glyph]}
      </svg>
      {children}
    </li>
  );
}

function Needs() {
  const deep = SEER_APPS.find((a) => a.id === "deep");
  const futarchy = SEER_APPS.find((a) => a.id === "futarchy");
  const risk = SEER_APPS.find((a) => a.id === "risk");
  return (
    <section className="home-sec" aria-labelledby="needs-h">
      <SectionHead id="needs-h" title="Browse by need" />
      <ul className="home-needs">
        <SearchNeed
          glyph="elections"
          name="Elections"
          href="/markets?marketName=election"
          query={{ marketName: "election" }}
        />
        <SearchNeed
          glyph="crypto"
          name="Crypto"
          href="/markets?marketName=Ethereum"
          query={{ marketName: "Ethereum" }}
        />
        <NeedTile glyph="dao" name="DAO decisions" href={futarchy?.href ?? "https://futarchy.seer.pm"}>
          <p className="home-need-num">
            <span>Proposals priced if they pass and if they fail, on Futarchy.</span>
          </p>
        </NeedTile>
        <NeedTile glyph="funding" name="Funding" href={deep?.href ?? "https://deep.seer.pm"}>
          <p className="home-need-num">
            <span>Markets weigh which projects get funded, on Deep.</span>
          </p>
        </NeedTile>
        <NeedTile glyph="safety" name="Safety of assets" href={risk?.href ?? "https://risk.seer.pm"}>
          <p className="home-need-num">
            <span>The yearly default risk of stablecoins and vaults, on {risk?.name ?? "Riskline"}.</span>
          </p>
        </NeedTile>
      </ul>
    </section>
  );
}

const APP_COPY: Record<string, { glyph: ReactNode; text: string }> = {
  deep: {
    text: "Contests where agents and people predict how judges weigh each entry.",
    glyph: (
      <svg className="home-g-tree" viewBox="0 0 120 64" aria-hidden="true" focusable="false">
        <path className="home-g-trunk" d="M8 2V60" strokeWidth="3" />
        {[12.7, 22, 31.3, 40.7, 50, 59.3].map((y, i) => (
          <path
            key={y}
            className="home-g-br"
            strokeWidth={4 - i * 0.05}
            d={`M8 ${y - 5.6}Q8 ${y} 20 ${y}H${112 - i * 1.2}`}
          />
        ))}
      </svg>
    ),
  },
  futarchy: {
    text: "DAO proposals priced twice: if they pass and if they fail.",
    glyph: (
      <svg className="home-g-fork" viewBox="0 0 120 32" aria-hidden="true" focusable="false">
        <path className="home-g-trunk" d="M2 16H38.4" />
        <path className="home-g-pass" d="M38.4 16C66 16 66 6 116 6" />
        <path className="home-g-fail" d="M38.4 16C66 16 66 26 116 26" />
        <circle className="home-g-pass-d" cx="116" cy="6" r="2.5" />
        <circle className="home-g-fail-d" cx="116" cy="26" r="2.5" />
      </svg>
    ),
  },
  opportunity: {
    text: "Calls for entries, ranked by what the market expects each to win.",
    glyph: (
      <div className="home-g-list" aria-hidden="true">
        {[100, 77, 66].map((w, i) => (
          <span key={w} className={i === 1 ? "home-g-row is-cut" : "home-g-row"}>
            <i style={{ width: `${w}%` }} />
          </span>
        ))}
      </div>
    ),
  },
  risk: {
    text: "The chance a stablecoin or vault defaults within a year.",
    glyph: (
      <span className="home-g-ramp" data-zone="low" aria-hidden="true">
        <i style={{ left: "6%" }} />
      </span>
    ),
  },
};

function Apps() {
  return (
    <section className="home-sec" aria-labelledby="apps-h">
      <SectionHead id="apps-h" title="Four apps, one price" />
      <ul className="home-apps">
        {SEER_APPS.filter((a) => a.id !== "seer").map((a) => (
          <li key={a.id} className="home-app" data-product={a.id}>
            <a className="if-stretch home-app-name" href={a.href}>
              <AppIcon name={a.icon} />
              <b>{a.name}</b>
            </a>
            <span className="home-app-glyph">{APP_COPY[a.id]?.glyph}</span>
            <p className="home-need-num">
              <span>{APP_COPY[a.id]?.text ?? a.note}</span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

type SoonItem = { market: Market; ts: number; kind: "due" | "settled" };

/** Questions whose answers open in the next 30 days, and those settled in the last 30, on one axis around today */
function ResolvingSoon() {
  const due = useMarkets({
    marketStatusList: [MarketStatus.NOT_OPEN],
    minLiquidity: 1,
    orderBy: "openingTs",
    orderDirection: "asc",
    limit: 24,
  });
  const settled = useMarkets({
    marketStatusList: [MarketStatus.CLOSED],
    orderBy: "openingTs",
    orderDirection: "desc",
    limit: 24,
  });
  if (!due.data || !settled.data) {
    return (
      <section className="home-sec" aria-labelledby="soon-h">
        <SectionHead id="soon-h" title="Resolving soon · just settled" sub="30 days either side of today." />
        <div className="shimmer-container h-[180px] rounded-card" />
      </section>
    );
  }
  const now = Math.floor(Date.now() / 1000);
  const items: SoonItem[] = [
    ...due.data.markets
      .filter((m) => m.openingTs > now && m.openingTs < now + WINDOW)
      .slice(0, 6)
      .map((m) => ({ market: m, ts: m.openingTs, kind: "due" as const })),
    ...settled.data.markets
      .map((m) => ({ market: m, ts: m.finalizeTs || m.openingTs, kind: "settled" as const }))
      .filter((x) => x.ts <= now && x.ts > now - WINDOW)
      .slice(0, 6),
  ].sort((a, b) => a.ts - b.ts);
  const left = (ts: number) => `${(((ts - (now - WINDOW)) / (2 * WINDOW)) * 100).toFixed(2)}%`;

  return (
    <section className="home-sec" aria-labelledby="soon-h">
      <SectionHead id="soon-h" title="Resolving soon · just settled" sub="30 days either side of today." />
      {items.length === 0 ? (
        <p className="home-sec-sub">Nothing resolves within 30 days of today.</p>
      ) : (
        <div className="home-strip">
          <div className="home-axis" aria-hidden="true">
            <span className="home-axis-now" style={{ left: "50%" }}>
              <b>today</b>
            </span>
            <span className="home-axis-tick" style={{ left: 0 }}>
              {formatDate(now - WINDOW)}
            </span>
            <span className="home-axis-tick is-end" style={{ left: "100%" }}>
              {formatDate(now + WINDOW)}
            </span>
            {items.map((x, i) => (
              <a
                key={`${x.market.chainId}-${x.market.id}`}
                className="home-dot"
                data-kind={x.kind}
                href={paths.market(x.market)}
                tabIndex={-1}
                title={x.market.marketName}
                style={{ left: left(x.ts), "--row": i % 3 } as CSSProperties}
              >
                <span className="ef-sr-only">{x.market.marketName}</span>
              </a>
            ))}
          </div>
          <ul className="home-soon">
            {items.map((x) => (
              <li key={`${x.market.chainId}-${x.market.id}`} data-kind={x.kind}>
                <span className="home-soon-dot" aria-hidden="true" />
                <a href={paths.market(x.market)} title={x.market.marketName}>
                  {x.market.marketName}
                </a>
                <span className="home-soon-when">
                  {x.kind === "due" ? "answers open" : "settled"} {formatDate(x.ts)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Home() {
  const top = useMarkets({ marketStatusList: OPEN_STATUSES, orderBy: "liquidityUSD", limit: 8 });
  const markets = top.data?.markets ?? [];
  const examples = markets.slice(0, 4);

  return (
    <div className="if-main home">
      <section className="home-hero" aria-labelledby="ask-h1">
        <HeroCells />
        <h1 className="home-h1" id="ask-h1">
          Ask the market
        </h1>
        <p className="home-lede">The answer people with money on the line expect.</p>
        <div className="home-field">
          <AskField placeholder={examples[0]?.marketName ?? "Will the National Rally's candidate win in France?"} />
        </div>
        <div className="home-try">
          {examples.length > 0 && (
            <>
              <span className="home-try-label">Try</span>
              <ul className="if-examples" aria-label="Example questions">
                {examples.map((m) => (
                  <li key={`${m.chainId}-${m.id}`}>
                    <a className="if-example" href={paths.market(m)} title={m.marketName}>
                      <span>{m.marketName}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>

      <AskedSlider markets={markets} isPending={top.isPending} />
      <Needs />
      <Apps />
      <ResolvingSoon />
    </div>
  );
}

export default Home;
