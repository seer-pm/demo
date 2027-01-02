import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { cn } from "./cn";
import { Icon } from "./Icon";

/* Zoom and pan for hand-drawn SVG charts (ChartKit in the rebrand). The chart keeps drawing
   itself from `domain`; this hook owns the visible x-range.
   Gestures on the box: ⌘/Ctrl + wheel or a trackpad pinch zooms at the pointer, drag pans once
   zoomed, double-click resets, two-finger pinch on touch, keys + − 0 when the box has focus.
   Plain wheel scrolls the page and flashes a hint. */

export type ChartZoomOptions = {
  /** Full x-range, in the chart's own units */
  x0: number;
  x1: number;
  /** Narrowest range; default a 40th of the full one */
  minSpan?: number;
  /** The plot's left and right edges in px inside the box; default the whole box */
  plot?: () => { left: number; right: number } | null;
};

export type ChartZoom = {
  boxRef: RefObject<HTMLDivElement>;
  domain: [number, number];
  zoomed: boolean;
  dragging: boolean;
  hinting: boolean;
  /** Eases to a range */
  set: (a: number, b: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
};

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function useChartZoom({ x0, x1, minSpan, plot }: ChartZoomOptions): ChartZoom {
  const boxRef = useRef<HTMLDivElement>(null);
  const [domain, setDomain] = useState<[number, number]>([x0, x1]);
  const [dragging, setDragging] = useState(false);
  const [hinting, setHinting] = useState(false);
  const dom = useRef(domain);
  const anim = useRef(0);
  const opts = useRef({ x0, x1, min: minSpan ?? (x1 - x0) / 40, plot });
  opts.current = { x0, x1, min: minSpan ?? (x1 - x0) / 40, plot };

  // A new extent (new data) shows the whole range again
  useEffect(() => {
    dom.current = [x0, x1];
    setDomain([x0, x1]);
  }, [x0, x1]);

  const clamp = useCallback((na: number, nb: number): [number, number] => {
    const { x0: X0, x1: X1, min } = opts.current;
    const span = Math.max(min, Math.min(X1 - X0, nb - na));
    const c = (na + nb) / 2;
    na = c - span / 2;
    nb = c + span / 2;
    if (na < X0) { nb += X0 - na; na = X0; }
    if (nb > X1) { na -= nb - X1; nb = X1; }
    return [Math.max(X0, na), Math.min(X1, nb)];
  }, []);

  const apply = useCallback((na: number, nb: number) => {
    const r = clamp(na, nb);
    if (r[0] === dom.current[0] && r[1] === dom.current[1]) return;
    dom.current = r;
    setDomain(r);
  }, [clamp]);

  // Eases to a range over 220 ms
  const glide = useCallback((na: number, nb: number) => {
    cancelAnimationFrame(anim.current);
    if (reducedMotion()) return apply(na, nb);
    const [sa, sb] = dom.current;
    const r = clamp(na, nb);
    let t0 = 0;
    const step = (t: number) => {
      if (!t0) t0 = t;
      const k = Math.min(1, (t - t0) / 220), e = 1 - Math.pow(1 - k, 3);
      apply(sa + (r[0] - sa) * e, sb + (r[1] - sb) * e);
      if (k < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, [apply, clamp]);

  const zoomAt = useCallback((x: number, f: number, smooth: boolean) => {
    const [a, b] = dom.current;
    (smooth ? glide : apply)(x - (x - a) * f, x + (b - x) * f);
  }, [apply, glide]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const plotOf = () => opts.current.plot?.() ?? { left: 0, right: box.clientWidth };
    const toX = (px: number) => {
      const p = plotOf(), [a, b] = dom.current;
      return a + ((px - p.left) / Math.max(1, p.right - p.left)) * (b - a);
    };
    const mid = () => (dom.current[0] + dom.current[1]) / 2;
    let hintTimer = 0;

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) {
        setHinting(true);
        clearTimeout(hintTimer);
        hintTimer = window.setTimeout(() => setHinting(false), 1400);
        return;
      }
      e.preventDefault();
      const r = box.getBoundingClientRect();
      zoomAt(toX(e.clientX - r.left), Math.exp(e.deltaY * 0.01), false);
    };
    const onDbl = (e: MouseEvent) => {
      if ((e.target as Element).closest("[data-chart-controls]")) return;
      glide(opts.current.x0, opts.current.x1);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomAt(mid(), 0.5, true); }
      else if (e.key === "-" || e.key === "_") { e.preventDefault(); zoomAt(mid(), 2, true); }
      else if (e.key === "0") { e.preventDefault(); glide(opts.current.x0, opts.current.x1); }
    };

    // Drag pans once zoomed; two touches pinch
    const pts = new Map<number, number>();
    let drag: { x: number; a: number; b: number } | null = null;
    let pinch: { d: number; c: number; a: number; b: number } | null = null;
    const isZoomed = () => dom.current[1] - dom.current[0] < (opts.current.x1 - opts.current.x0) * 0.999;
    const onDown = (e: PointerEvent) => {
      if ((e.target as Element).closest("[data-chart-controls], [data-chart-own-pointer], a, button")) return;
      pts.set(e.pointerId, e.clientX);
      if (pts.size === 2) {
        const [xa, xb] = [...pts.values()], r = box.getBoundingClientRect();
        pinch = { d: Math.abs(xa - xb) || 1, c: toX((xa + xb) / 2 - r.left), a: dom.current[0], b: dom.current[1] };
        drag = null;
      } else if (isZoomed()) {
        drag = { x: e.clientX, a: dom.current[0], b: dom.current[1] };
        box.setPointerCapture(e.pointerId);
        setDragging(true);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, e.clientX);
      const p = plotOf(), w = Math.max(1, p.right - p.left);
      if (pinch && pts.size >= 2) {
        const [xa, xb] = [...pts.values()], f = pinch.d / (Math.abs(xa - xb) || 1);
        apply(pinch.c - (pinch.c - pinch.a) * f, pinch.c + (pinch.b - pinch.c) * f);
      } else if (drag) {
        const dx = ((e.clientX - drag.x) / w) * (drag.b - drag.a);
        apply(drag.a - dx, drag.b - dx);
      }
    };
    const onUp = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (!pts.size) { drag = null; setDragging(false); }
    };

    box.addEventListener("wheel", onWheel, { passive: false });
    box.addEventListener("dblclick", onDbl);
    box.addEventListener("keydown", onKey);
    box.addEventListener("pointerdown", onDown);
    box.addEventListener("pointermove", onMove);
    box.addEventListener("pointerup", onUp);
    box.addEventListener("pointercancel", onUp);
    return () => {
      clearTimeout(hintTimer);
      cancelAnimationFrame(anim.current);
      box.removeEventListener("wheel", onWheel);
      box.removeEventListener("dblclick", onDbl);
      box.removeEventListener("keydown", onKey);
      box.removeEventListener("pointerdown", onDown);
      box.removeEventListener("pointermove", onMove);
      box.removeEventListener("pointerup", onUp);
      box.removeEventListener("pointercancel", onUp);
    };
  }, [apply, glide, zoomAt]);

  const zoomed = domain[1] - domain[0] < (x1 - x0) * 0.999;
  return {
    boxRef,
    domain,
    zoomed,
    dragging,
    hinting,
    set: glide,
    zoomIn: () => zoomAt((dom.current[0] + dom.current[1]) / 2, 0.5, true),
    zoomOut: () => zoomAt((dom.current[0] + dom.current[1]) / 2, 2, true),
    reset: () => glide(x0, x1),
  };
}

/** Class names for the element that takes zoom.boxRef */
export function chartBoxClass(zoom: ChartZoom) {
  return cn(
    "group/chart relative touch-pan-y focus-visible:rounded-row focus-visible:outline-offset-4",
    zoom.zoomed && "cursor-grab",
    zoom.dragging && "cursor-grabbing select-none",
  );
}

const ctlBtn =
  "inline-grid size-7 cursor-pointer place-items-center rounded-card border border-line bg-[color-mix(in_srgb,var(--surface)_88%,transparent)] text-fg-2 hover:border-fg-3 hover:text-fg";

/** Zoom buttons and the ⌘-scroll hint, top right of the box */
export function ChartZoomControls({ zoom }: { zoom: ChartZoom }) {
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  return (
    <div
      data-chart-controls
      className={cn(
        "absolute top-1.5 right-1.5 z-[3] flex items-center gap-1 opacity-55 transition-opacity duration-150 group-hover/chart:opacity-100 group-focus-within/chart:opacity-100",
        zoom.zoomed && "opacity-100",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "pointer-events-none rounded-row bg-surface-2 px-2 py-0.5 text-xs whitespace-nowrap text-fg-2 opacity-0 transition-[opacity,translate] duration-200 [@media(hover:none)]:hidden",
          zoom.hinting ? "translate-x-0 opacity-100" : "translate-x-1",
        )}
      >
        {mac ? "⌘" : "Ctrl"} + scroll to zoom
      </span>
      <button type="button" aria-label="Zoom in" onClick={zoom.zoomIn} className={ctlBtn}>
        <Icon name="plus" size={14} strokeWidth={1.6} />
      </button>
      <button type="button" aria-label="Zoom out" onClick={zoom.zoomOut} className={ctlBtn}>
        <Icon name="minus" size={14} strokeWidth={1.6} />
      </button>
      {zoom.zoomed && (
        <button type="button" aria-label="Show the whole range" onClick={zoom.reset} className={ctlBtn}>
          <svg viewBox="0 0 16 16" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2M3.5 2.8v2.4h2.4" />
          </svg>
        </button>
      )}
    </div>
  );
}

/** A floating readout inside a relative box, kept within its edges. x and y are px inside the box */
export function ChartTip({ x, y, children, className }: { x: number; y: number; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<[number, number]>([x, y]);
  useLayoutEffect(() => {
    const el = ref.current, box = el?.parentElement;
    if (!el || !box) return;
    const w = el.offsetWidth, h = el.offsetHeight, W = box.clientWidth;
    const px = x + 14 + w > W ? x - 14 - w : x + 14;
    setPos([Math.round(Math.max(4, px)), Math.round(Math.max(4, y - h - 10))]);
  }, [x, y, children]);
  return (
    <div
      ref={ref}
      aria-hidden
      style={{ transform: `translate(${pos[0]}px, ${pos[1]}px)` }}
      className={cn(
        "pointer-events-none absolute top-0 left-0 z-[4] grid max-w-[260px] min-w-[120px] gap-0.5 rounded-card border border-line bg-surface px-2.5 py-2 text-xs leading-snug text-fg shadow-overlay",
        className,
      )}
    >
      {children}
    </div>
  );
}
