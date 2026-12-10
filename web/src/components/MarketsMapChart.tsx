import { SUPPORTED_CHAINS } from "@/lib/chains";
import { STATUS_BADGE } from "@/lib/market-status";
import { paths } from "@/lib/paths";
import type { MarketsMapApp, MarketsMapPoint } from "@/types/markets-map";
import { MarketStatus } from "@seer-pm/sdk";
import { AppIcon, Sheet } from "@seer-pm/ui-kit";
import clsx from "clsx";
import {
  type CSSProperties,
  type KeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

const DAY = 864e5;
/** Past this the time axis would stretch for a handful of far dates (some markets use 2033 as "no date") */
const HORIZON = 2 * 365 * DAY;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ORDER = [
  MarketStatus.NOT_OPEN,
  MarketStatus.OPEN,
  MarketStatus.ANSWER_NOT_FINAL,
  MarketStatus.IN_DISPUTE,
  MarketStatus.PENDING_EXECUTION,
  MarketStatus.CLOSED,
];
const CLS: Record<MarketStatus, string> = {
  [MarketStatus.NOT_OPEN]: "notopen",
  [MarketStatus.OPEN]: "open",
  [MarketStatus.ANSWER_NOT_FINAL]: "waiting",
  [MarketStatus.IN_DISPUTE]: "dispute",
  [MarketStatus.PENDING_EXECUTION]: "pending",
  [MarketStatus.CLOSED]: "closed",
};
const APPS: MarketsMapApp[] = ["seer", "futarchy", "deep", "opportunity"];
const APP_NAME: Record<MarketsMapApp, string> = {
  seer: "Seer",
  futarchy: "Futarchy",
  deep: "Deep",
  opportunity: "Opportunity",
};
const APP_ICON = {
  seer: "app-seer",
  futarchy: "app-futarchy",
  deep: "app-deep",
  opportunity: "app-opportunity",
} as const;

/** Colour is the state, shape is the app: circle for Seer, diamond, triangle and square for the others */
function Shape({
  app,
  x,
  y,
  r,
  className,
}: { app: MarketsMapApp; x: number; y: number; r: number; className: string }) {
  let d: string;
  if (app === "futarchy") {
    const k = r * 1.25;
    d = `M${x} ${y - k}L${x + k} ${y}L${x} ${y + k}L${x - k} ${y}Z`;
  } else if (app === "deep") {
    const t = r * 1.35;
    d = `M${x} ${y - t}L${x + t * 0.866} ${y + t / 2}L${x - t * 0.866} ${y + t / 2}Z`;
  } else if (app === "opportunity") {
    const s = r * 0.88;
    d = `M${x - s} ${y - s}h${2 * s}v${2 * s}h${-2 * s}Z`;
  } else {
    return <circle className={className} cx={x} cy={y} r={r} />;
  }
  return <path className={className} d={d} strokeLinejoin="round" />;
}

function qStart(t: number) {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1);
}
function qNext(t: number) {
  const d = new Date(qStart(t));
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1);
}

/** x ticks: the finest step of days or months whose ticks keep minGap px apart */
function ticks(a: number, b: number, w: number, minGap: number) {
  const per = w / (b - a);
  const out: { t: number; label: string; year?: string; major: boolean }[] = [];
  const k = [1, 2, 7, 14].find((n) => n * DAY * per >= minGap);
  if (k) {
    const d = new Date(a);
    for (let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); t <= b; t += k * DAY) {
      const day = new Date(t);
      if (t >= a)
        out.push({ t, label: `${day.getUTCDate()} ${MON[day.getUTCMonth()]}`, major: day.getUTCDate() === 1 });
    }
    return out;
  }
  const ms = [1, 3, 6, 12].find((n) => n * 30.4 * DAY * per >= minGap) ?? 12;
  const d = new Date(a);
  for (let t = Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / ms) * ms, 1); t <= b; ) {
    const mo = new Date(t).getUTCMonth();
    const yr = new Date(t).getUTCFullYear();
    if (t >= a) {
      out.push({
        t,
        label: ms === 12 ? String(yr) : MON[mo] + (mo === 0 ? ` ${yr}` : ""),
        year: ms === 12 || mo === 0 ? "" : ` ${yr}`,
        major: mo === 0,
      });
    }
    t = Date.UTC(yr, mo + ms, 1);
  }
  return out;
}

function day(t: number) {
  const d = new Date(t);
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function money(v: number) {
  if (!v) return "no figure";
  if (v < 1) return "under $1";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(v);
}

function short(name: string) {
  return name.length > 30 ? `${name.slice(0, 28).replace(/\s+\S*$/, "")}…` : name;
}

function hrefOf(m: MarketsMapPoint) {
  return paths.market(m.url || m.id, m.chainId);
}

type Pt = {
  m: MarketsMapPoint;
  t: number;
  dated: boolean;
  x: number;
  y: number;
  r: number;
  lane: boolean;
  i: number;
};

const CHAIN_HUE: Record<number, string> = {
  100: "--chain-gnosis",
  10: "--chain-op",
  8453: "--chain-base",
  1: "--chain-ethereum",
};

function chainName(chainId: number) {
  return SUPPORTED_CHAINS[chainId as keyof typeof SUPPORTED_CHAINS]?.name ?? String(chainId);
}

/** The line beside the chart's heading: every market Seer holds, split by chain */
export function MarketsMapTally({ byChain }: { byChain: Record<string, number> }) {
  const chains = Object.entries(byChain)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  const total = chains.reduce((sum, [, n]) => sum + n, 0);
  return (
    <p className="home-sec-sub home-tally">
      <span>
        Seer holds <b>{total.toLocaleString("en-US")}</b> questions
      </span>
      {chains.map(([chainId, n]) => (
        <span key={chainId}>
          <i style={{ background: `var(${CHAIN_HUE[Number(chainId)] ?? "--chart-6"})` }} />
          {chainName(Number(chainId))} <b>{n.toLocaleString("en-US")}</b>
        </span>
      ))}
    </p>
  );
}

function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

/** Money in pools: what they hold now among the markets still trading, the most they ever held across all of them */
function poolsOf(m: MarketsMapPoint, activeOnly: boolean) {
  return activeOnly ? m.liquidityUSD : m.maxLiquidityUSD;
}

function layoutOf(markets: MarketsMapPoint[], width: number, phone: boolean, activeOnly: boolean) {
  const now = Date.now();
  const W = Math.max(300, width);
  const ML = phone ? 44 : 64;
  const MR = phone ? 12 : 24;
  const MT = 26;
  const PH = phone ? 300 : 380;
  const LANE = 44;
  const AX = 30;
  const NDW = phone ? 56 : 76;
  const top = MT;
  const bot = MT + PH;
  const laneY = bot + LANE / 2 + 4;
  const H = bot + LANE + AX + 8;
  const XR = W - MR - NDW;
  const colX = XR + 8 + (W - MR - XR - 8) / 2;

  const whenOf = (m: MarketsMapPoint) => {
    const t = m.opensAt * 1000;
    return t > 0 && t <= now + HORIZON ? t : null;
  };
  const created = markets.map((m) => m.createdAt * 1000).filter((t) => t > 0);
  const ends = markets.map(whenOf).filter((t): t is number => t !== null);
  const A = qStart(Math.min(...created, ...ends, now));
  const B = qNext(Math.max(...ends, now));
  const DEC = Math.max(5, Math.ceil(Math.log10(Math.max(10, ...markets.map((m) => poolsOf(m, activeOnly) || 0)))));
  const VMAX = Math.sqrt(Math.max(1, ...markets.map((m) => m.volumeUSD || 0)));
  const px = (t: number) => ML + ((t - A) / (B - A)) * (XR - ML);
  const py = (v: number) => bot - (Math.log10(v) / DEC) * PH;

  const yTicks = Array.from({ length: DEC + 1 }, (_, d) => ({
    y: py(10 ** d),
    label: d < 3 ? `$${10 ** d}` : d < 6 ? `$${10 ** (d - 3)}K` : `$${10 ** (d - 6)}M`,
  }));
  const xTicks = ticks(A, B, XR - ML, phone ? 64 : 72)
    .map((k) => ({ ...k, x: px(k.t) }))
    .map((k, i, all) => ({
      ...k,
      // The first labelled month carries its year
      text:
        k.x > ML + 16 && k.x < XR - 24
          ? k.label + (all.findIndex((o) => o.x > ML + 16 && o.x < XR - 24) === i && k.year ? k.year : "")
          : null,
    }));

  const pts: Pt[] = markets.map((m) => {
    const t = whenOf(m);
    const pools = poolsOf(m, activeOnly);
    const lane = !(pools >= 1);
    return {
      m,
      t: t ?? 0,
      dated: t !== null,
      x: t !== null ? px(t) : colX,
      y: lane ? laneY : py(pools),
      r: (10 + (18 * Math.sqrt(Math.max(0, m.volumeUSD || 0))) / VMAX) / 2,
      lane,
      i: 0,
    };
  });
  // The lane and the No date column spread their points so they stay readable
  const placed: Pt[] = [];
  const free = (p: Pt, x: number, y: number) => {
    const pad = p.dated ? -3 : 1;
    return !placed.some((q) => Math.hypot(q.x - x, q.y - y) < q.r + p.r + pad);
  };
  const offs = [0, -9, 9, -15, 15];
  for (const p of [...pts].sort((a, b) => a.x - b.x)) {
    if (!p.lane && p.dated) continue;
    if (p.dated) {
      const o = offs.find((dy) => free(p, p.x, laneY + dy));
      if (o !== undefined) p.y = laneY + o;
    } else {
      const xo = phone ? [0, -12, 12] : [0, -14, 14, -24, 24];
      const y0 = p.y;
      search: for (let j = 0; j < (p.lane ? offs.length : 4); j++) {
        const yy = p.lane ? laneY + offs[j] : y0 + [0, -12, 12, -24][j];
        for (const dx of xo) {
          if (free(p, colX + dx, yy)) {
            p.x = colX + dx;
            p.y = yy;
            break search;
          }
        }
      }
    }
    placed.push(p);
  }
  // Focus order is by date, undated last
  const order = [...pts].sort(
    (a, b) => (a.dated ? a.t : Number.POSITIVE_INFINITY) - (b.dated ? b.t : Number.POSITIVE_INFINITY) || a.y - b.y,
  );
  order.forEach((p, i) => {
    p.i = i;
  });

  // Direct labels: the five largest by volume, where they collide with nothing (wide screens only)
  const labels: { x: number; y: number; anchor: "start" | "end" | "middle"; text: string }[] = [];
  if (!phone) {
    const boxes = pts.map((p) => ({ x0: p.x - p.r, x1: p.x + p.r, y0: p.y - p.r, y1: p.y + p.r }));
    for (const p of pts
      .filter((q) => q.dated && q.x >= ML && q.x <= XR)
      .sort((a, b) => (b.m.volumeUSD || 0) - (a.m.volumeUSD || 0))
      .slice(0, 5)) {
      const text = short(p.m.name);
      const w = text.length * 6.4 + 4;
      const cands: [number, number, "start" | "end" | "middle"][] = [
        [p.x + p.r + 6, p.y + 4, "start"],
        [p.x - p.r - 6, p.y + 4, "end"],
        [p.x, p.y - p.r - 8, "middle"],
        [p.x, p.y + p.r + 16, "middle"],
      ];
      for (const [x, y, anchor] of cands) {
        const x0 = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
        const b = { x0, x1: x0 + w, y0: y - 12, y1: y + 3 };
        if (b.x0 < ML || b.x1 > XR || b.y0 < top) continue;
        if (boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0)) continue;
        boxes.push(b);
        labels.push({ x, y, anchor, text });
        break;
      }
    }
  }

  const nowX = px(now);
  return { W, H, ML, MR, XR, top, bot, LANE, laneY, colX, yTicks, xTicks, nowX, pts, order, labels, now };
}

function TipBody({ p, link }: { p: Pt; link: boolean }) {
  const m = p.m;
  const past = p.dated && p.t <= Date.now();
  return (
    <>
      <p className="dv-tip-q">{m.name}</p>
      {m.lead && (
        <p className="dv-tip-lead">
          <b>{m.lead.name}</b> {Number(m.lead.odds.toFixed(1))}%
        </p>
      )}
      <dl className="dv-tip-dl">
        <div>
          <dt>In pools</dt>
          <dd>{money(m.liquidityUSD)}</dd>
        </div>
        <div>
          <dt>Most in pools</dt>
          <dd>{money(m.maxLiquidityUSD)}</dd>
        </div>
        <div>
          <dt>Traded</dt>
          <dd>{money(m.volumeUSD)}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{STATUS_BADGE[m.status].label}</dd>
        </div>
        <div>
          <dt>{p.dated ? (past ? "Answers opened" : "Answers open") : "Close date"}</dt>
          <dd>{p.dated ? day(p.t) : "none set"}</dd>
        </div>
      </dl>
      <p className="dv-tip-foot">
        <span className="dv-tip-app">
          <AppIcon name={APP_ICON[m.app]} />
          {APP_NAME[m.app]} · {chainName(m.chainId)}
        </span>
        {link ? (
          <a className="ef-btn ef-btn--primary ef-btn--pill" href={hrefOf(m)}>
            Open market →
          </a>
        ) : (
          <span>Click to open →</span>
        )}
      </p>
    </>
  );
}

/**
 * The design's "Every market on one chart": when each market opens for answers × the money in its pools.
 * Colour is the state, shape the app, size the volume traded. Points pop in once the chart is half in view.
 */
export function MarketsMapChart({ markets, minMaxLiquidity }: { markets: MarketsMapPoint[]; minMaxLiquidity: number }) {
  const clip = `dv-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const figRef = useRef<HTMLElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const phone = usePhone();
  const [width, setWidth] = useState(0);
  const [entered, setEntered] = useState(false);
  const [at, setAt] = useState(0);
  const [tip, setTip] = useState<number | null>(null);
  const [sheet, setSheet] = useState<{ open: boolean; i: number }>({ open: false, i: 0 });
  const [activeOnly, setActiveOnly] = useState(false);
  const shown = useMemo(
    () => (activeOnly ? markets.filter((m) => m.status !== MarketStatus.CLOSED) : markets),
    [markets, activeOnly],
  );

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = figRef.current;
    if (!el || entered) return;
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setEntered(true);
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [entered]);

  const layout = useMemo(
    () => (width && shown.length ? layoutOf(shown, width, phone, activeOnly) : null),
    [shown, width, phone, activeOnly],
  );
  const tipPt = layout && tip !== null ? layout.order[tip] : null;

  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!el || !tipPt || !layout) return;
    const left = Math.max(0, Math.min(layout.W - el.offsetWidth, tipPt.x - el.offsetWidth / 2));
    let topY = tipPt.y - tipPt.r - el.offsetHeight - 12;
    if (topY < 0) topY = tipPt.y + tipPt.r + 12;
    el.style.left = `${left}px`;
    el.style.top = `${topY}px`;
  }, [tipPt, layout]);

  const counts = useMemo(() => {
    const status: Partial<Record<MarketStatus, number>> = {};
    const apps: Partial<Record<MarketsMapApp, number>> = {};
    for (const m of shown) {
      status[m.status] = (status[m.status] ?? 0) + 1;
      apps[m.app] = (apps[m.app] ?? 0) + 1;
    }
    return { status, apps };
  }, [shown]);

  const onKeyDown = (e: KeyboardEvent<SVGGElement>) => {
    if (!layout) return;
    const n = layout.order.length;
    let j: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") j = Math.min(n - 1, at + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = Math.max(0, at - 1);
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = n - 1;
    else if (e.key === "Escape") setTip(null);
    if (j === null) return;
    e.preventDefault();
    setAt(j);
    figRef.current?.querySelector<SVGAElement>(`.dv-pt[data-i="${j}"]`)?.focus();
  };

  const mark = (p: Pt) => {
    const m = p.m;
    const aria = `${APP_NAME[m.app]}. ${m.name}. ${STATUS_BADGE[m.status].label}. In pools ${money(m.liquidityUSD)}, at most ${money(m.maxLiquidityUSD)}, traded ${money(m.volumeUSD)}. ${p.dated ? `Answers open ${day(p.t)}` : "No close date"}.`;
    return (
      <a
        key={`${m.chainId}-${m.id}`}
        className="dv-pt"
        href={hrefOf(m)}
        tabIndex={p.i === at ? 0 : -1}
        data-i={p.i}
        aria-label={aria}
        onPointerEnter={() => !phone && setTip(p.i)}
        onPointerLeave={() => setTip(null)}
        onFocus={() => {
          setAt(p.i);
          if (!phone) setTip(p.i);
        }}
        onBlur={() => setTip(null)}
        onClick={(e) => {
          if (!phone) return;
          e.preventDefault();
          setSheet({ open: true, i: p.i });
        }}
      >
        <g className="dv-mark" style={{ "--i": p.i } as CSSProperties}>
          <circle className="dv-focus" cx={p.x} cy={p.y} r={p.r + 6} />
          <Shape app={m.app} x={p.x} y={p.y} r={p.r + 2} className="dv-ring" />
          <Shape
            app={m.app}
            x={p.x}
            y={p.y}
            r={m.resolved ? p.r - 1 : p.r}
            className={clsx("dv-dot", `s-${CLS[m.status]}`, m.resolved && "is-hollow")}
          />
        </g>
      </a>
    );
  };
  // Biggest drawn first, so small points stay on top
  const draw = layout ? [...layout.pts].sort((a, b) => b.r - a.r) : [];

  return (
    <div className={clsx("home-chart", !entered && "is-pre")}>
      <figure ref={figRef} className={clsx("dv mk-dv", entered && "is-enter")} aria-label="Every market on one chart">
        <div className="dv-filter">
          <label className="ef-switch">
            <input
              type="checkbox"
              checked={activeOnly}
              onChange={(e) => {
                setActiveOnly(e.target.checked);
                setTip(null);
                setAt(0);
              }}
            />
            <span className="ef-switch-track" aria-hidden="true" />
            <span className="ef-switch-label">Active markets only</span>
          </label>
        </div>
        <ul className="dv-legend">
          {ORDER.filter((s) => counts.status[s]).map((s) => (
            <li key={s}>
              <svg width="14" height="14" aria-hidden="true">
                <circle className={`dv-dot s-${CLS[s]}`} cx="7" cy="7" r="5" />
              </svg>
              {STATUS_BADGE[s].label} <b>{counts.status[s]}</b>
            </li>
          ))}
          <li className="dv-legend-size">
            <svg width="34" height="18" aria-hidden="true">
              <circle className="dv-key" cx="6" cy="12" r="4" />
              <circle className="dv-key" cx="24" cy="9" r="8" />
            </svg>
            Size: volume traded
          </li>
        </ul>
        <ul className="dv-legend dv-legend--apps" aria-label="Shape: app">
          {APPS.filter((a) => counts.apps[a]).map((a) => (
            <li key={a}>
              <svg width="14" height="14" aria-hidden="true">
                <Shape app={a} x={7} y={7} r={5} className="dv-key" />
              </svg>
              {APP_NAME[a]} <b>{counts.apps[a]}</b>
            </li>
          ))}
        </ul>
        <div className="dv-plot">
          <div className="dv-svg-host" ref={hostRef}>
            {layout && (
              <svg className="dv-svg" viewBox={`0 0 ${layout.W} ${layout.H}`} width="100%" height={layout.H}>
                <title>When each market opens for answers, and how much money sits in its pools</title>
                {layout.yTicks.map((t) => (
                  <g key={t.label}>
                    <line className="dv-grid" x1={layout.ML} x2={layout.XR} y1={t.y} y2={t.y} />
                    <text className="dv-axis" x={layout.ML - 8} y={t.y + 4} textAnchor="end">
                      {t.label}
                    </text>
                  </g>
                ))}
                <rect
                  className="dv-lane"
                  x={layout.ML}
                  y={layout.bot + 8}
                  width={layout.W - layout.MR - layout.ML}
                  height={layout.LANE - 8}
                  rx="6"
                />
                <text className="dv-axis" x={layout.ML - 8} y={layout.laneY + 4} textAnchor="end">
                  {phone ? "<$1" : "Under $1"}
                </text>
                <rect
                  className="dv-lane"
                  x={layout.XR + 8}
                  y={layout.top}
                  width={layout.W - layout.MR - layout.XR - 8}
                  height={layout.bot - layout.top + layout.LANE}
                  rx="6"
                />
                <text className="dv-axis" x={layout.colX} y={layout.bot + layout.LANE + 20} textAnchor="middle">
                  No date
                </text>
                {layout.xTicks.map((k) => (
                  <g key={k.t}>
                    <line
                      className={clsx("dv-grid", k.major && "is-major")}
                      x1={k.x}
                      x2={k.x}
                      y1={layout.top}
                      y2={layout.bot + layout.LANE}
                    />
                    {k.text && (
                      <text className="dv-axis" x={k.x} y={layout.bot + layout.LANE + 20} textAnchor="middle">
                        {k.text}
                      </text>
                    )}
                  </g>
                ))}
                {layout.nowX >= layout.ML && layout.nowX <= layout.XR && (
                  <>
                    <line
                      className="dv-now"
                      x1={layout.nowX}
                      x2={layout.nowX}
                      y1={layout.top - 6}
                      y2={layout.bot + layout.LANE}
                    />
                    <text
                      className="dv-now-l"
                      x={layout.nowX}
                      y={layout.top - 12}
                      textAnchor={
                        layout.nowX < layout.ML + 90 ? "start" : layout.nowX > layout.XR - 90 ? "end" : "middle"
                      }
                    >
                      Today, {day(layout.now)}
                    </text>
                  </>
                )}
                <text className="dv-axis-label" x={layout.XR} y={layout.H - 2} textAnchor="end">
                  When answers open →
                </text>
                <defs>
                  <clipPath id={clip}>
                    <rect x={layout.ML} y="0" width={layout.XR - layout.ML} height={layout.H} />
                  </clipPath>
                </defs>
                {/* Roving focus: one point is in the tab order and the arrow keys move between them by date */}
                <g className="dv-pts" aria-label="Markets by answer date and money in pools" onKeyDown={onKeyDown}>
                  <g clipPath={`url(#${clip})`}>{draw.filter((p) => p.dated).map(mark)}</g>
                  {draw.filter((p) => !p.dated).map(mark)}
                </g>
                <g clipPath={`url(#${clip})`}>
                  {layout.labels.map((l) => (
                    <text key={l.text} className="dv-label" x={l.x} y={l.y} textAnchor={l.anchor}>
                      {l.text}
                    </text>
                  ))}
                </g>
              </svg>
            )}
          </div>
          <div className="dv-tip" role="tooltip" ref={tipRef} hidden={!tipPt}>
            {tipPt && <TipBody p={tipPt} link={false} />}
          </div>
        </div>
        <p className="dv-source">
          {activeOnly ? "Unresolved markets" : "Markets"} whose pools ever held ${minMaxLiquidity} or more. Placed at
          the date answers open; without one, in the No date column. Height:{" "}
          {activeOnly ? "money in the pools now; under $1, the bottom lane" : "the most money its pools ever held"}.
          Size: total traded. Shape: the app. Hollow points are resolved.{" "}
          <span className="dv-sum-hover">Arrow keys move between points; Enter opens the market.</span>
          <span className="dv-sum-tap">Tap a point to read it.</span>
        </p>
      </figure>
      <Sheet
        open={sheet.open}
        onClose={() => setSheet((s) => ({ ...s, open: false }))}
        title="Market"
        className="dv-sheet"
      >
        <div className="dv-sheet-body">
          {layout?.order[sheet.i] && <TipBody p={layout.order[sheet.i]} link={true} />}
        </div>
      </Sheet>
    </div>
  );
}
