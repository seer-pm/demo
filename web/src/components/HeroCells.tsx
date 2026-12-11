import { useEffect, useRef } from "react";

const COLS = 75;
const ROWS = 24;
/** A cell is 12px with a 6px gap (home.css) */
const CELL = 12;
const PITCH = 18;

/** The mosaic's share of each market state. Seeded, so server and client draw the same mosaic */
function mosaic() {
  let seed = 20261210;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({ length: COLS * ROWS }, () => {
    const r = rand();
    if (r < 0.55) return "s-open";
    if (r < 0.8) return "s-closed";
    if (r < 0.92) return "s-notopen";
    if (r < 0.96) return "s-waiting";
    if (r < 0.98) return "s-pending";
    return "s-dispute";
  });
}
const CLASSES = mosaic();

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A swell that crosses the grid from bottom left to top right, one diagonal after another, as the design's
 * ripple: each diagonal grows to `peak` and back over `dur`, `step` after the one before, and the next swell
 * starts `gap` after the last diagonal settles.
 */
function swell(diagonals: HTMLElement[][], { peak = 1.45, dur = 700, gap = 400 } = {}) {
  const step = Math.max(12, Math.round(2400 / diagonals.length));
  const span = (diagonals.length - 1) * step + dur;
  const last = diagonals.map(() => 1);
  let raf = 0;
  let t0 = 0;
  let held = -1;
  const put = (d: number, v: number) => {
    if (v === last[d] || (v !== 1 && Math.abs(v - last[d]) < 0.004)) return;
    last[d] = v;
    const s = v === 1 ? "" : v.toFixed(3);
    for (const el of diagonals[d]) el.style.scale = s;
  };
  const frame = (now: number) => {
    let e = now - t0;
    if (e >= span + gap) {
      t0 += span + gap;
      e -= span + gap;
    }
    for (let d = 0; d < diagonals.length; d++) {
      const k = (e - d * step) / dur;
      const w = k > 0 && k < 1 ? Math.sin(Math.PI * k) : 0;
      put(d, w ? 1 + (peak - 1) * w * w : 1);
    }
    raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    held = -1;
    for (let d = 0; d < diagonals.length; d++) put(d, 1);
  };
  return {
    start() {
      stop();
      t0 = performance.now();
      raf = requestAnimationFrame(frame);
    },
    pause() {
      if (!raf) return;
      cancelAnimationFrame(raf);
      raf = 0;
      held = performance.now() - t0;
    },
    resume() {
      if (raf || held < 0) return;
      t0 = performance.now() - held;
      held = -1;
      raf = requestAnimationFrame(frame);
    },
    stop,
  };
}

/**
 * The hero's backdrop of market cells, in the status colours, animated as the design's: a swell crosses it,
 * a few cells clear of the text light up at random, and while the mouse is over the hero the cells near it
 * grow and brighten (the swell waits meanwhile). It holds still for reduced motion, and pauses out of view.
 */
export function HeroCells() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = ref.current;
    const hero = box?.parentElement;
    if (!box || !hero || reducedMotion()) return;
    const cells = [...box.children] as HTMLElement[];

    const diagonals: HTMLElement[][] = Array.from({ length: COLS + ROWS - 1 }, () => []);
    cells.forEach((el, k) => diagonals[(k % COLS) - Math.floor(k / COLS) + ROWS - 1].push(el));
    const wave = swell(diagonals);

    // Only cells clear of the heading, lede, field and examples light up
    let free: HTMLElement[] = [];
    let violet: HTMLElement[] = [];
    const findFree = () => {
      const PAD = 20;
      const rects = [...hero.children]
        .filter((el) => el !== box)
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width);
      if (!rects.length) return;
      const l = Math.min(...rects.map((r) => r.left)) - PAD;
      const t = Math.min(...rects.map((r) => r.top)) - PAD;
      const r = Math.max(...rects.map((q) => q.right)) + PAD;
      const b = Math.max(...rects.map((q) => q.bottom)) + PAD;
      const view = box.getBoundingClientRect();
      free = cells.filter((el) => {
        const q = el.getBoundingClientRect();
        const inView = q.right > view.left && q.left < view.right && q.bottom > view.top && q.top < view.bottom;
        return inView && (q.right < l || q.left > r || q.bottom < t || q.top > b);
      });
      violet = free.filter((el) => el.className === "s-open" || el.className === "s-notopen");
    };

    let seen = true;
    let lifting = false;
    let timer = 0;
    const live = () => seen && !document.hidden && free.length > 0;
    const pulse = () => {
      timer = 0;
      if (!live()) return;
      // Three pulses in four light a violet cell
      const pool = violet.length && Math.random() < 0.75 ? violet : free;
      const el = pool[Math.floor(Math.random() * pool.length)];
      if (!el.classList.contains("is-lit")) {
        el.classList.add("is-lit");
        window.setTimeout(() => el.classList.remove("is-lit"), 2400);
      }
      timer = window.setTimeout(pulse, 450 + Math.random() * 550);
    };
    const sync = () => {
      if (!timer && live()) timer = window.setTimeout(pulse, 600);
    };
    const hold = () => {
      if (lifting) return;
      if (!seen || document.hidden) wave.pause();
      else wave.resume();
    };

    // Lift: the cells within 8 cells of the mouse grow up to 2.5 times and brighten, with a soft falloff
    const R = 8;
    let on: HTMLElement[] = [];
    let x = 0;
    let y = 0;
    let raf = 0;
    let off = 0;
    const put = (el: HTMLElement, w: number) => {
      el.style.scale = w ? (1 + 1.5 * w).toFixed(3) : "";
      // Taller cells paint over their neighbours
      el.style.zIndex = w > 0.05 ? String(1 + Math.round(w * 2)) : "";
      el.style.opacity = w > 0.12 ? (0.16 + 0.54 * w).toFixed(3) : "";
    };
    const liftFrame = () => {
      raf = 0;
      if (!lifting) return;
      const first = cells[0].getBoundingClientRect();
      const r0 = (y - (first.top - (PITCH - CELL) / 2)) / PITCH;
      const c0 = (x - (first.left - (PITCH - CELL) / 2)) / PITCH;
      const next: HTMLElement[] = [];
      for (let r = Math.max(0, Math.floor(r0 - R)); r <= Math.min(ROWS - 1, Math.ceil(r0 + R)); r++) {
        for (let c = Math.max(0, Math.floor(c0 - R)); c <= Math.min(COLS - 1, Math.ceil(c0 + R)); c++) {
          const d = Math.hypot(r + 0.5 - r0, c + 0.5 - c0) / R;
          if (d >= 1) continue;
          const el = cells[r * COLS + c];
          next.push(el);
          put(el, (1 - d * d) * (1 - d * d));
        }
      }
      for (const el of on) if (!next.includes(el)) put(el, 0);
      on = next;
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      x = e.clientX;
      y = e.clientY;
      if (!lifting) {
        lifting = true;
        window.clearTimeout(off);
        hero.classList.add("is-lift");
        wave.stop();
      }
      if (!raf) raf = requestAnimationFrame(liftFrame);
    };
    const onLeave = () => {
      if (!lifting) return;
      lifting = false;
      cancelAnimationFrame(raf);
      raf = 0;
      for (const el of on) put(el, 0);
      on = [];
      // The cells settle through the .is-lift transition before the swell comes back
      off = window.setTimeout(() => {
        hero.classList.remove("is-lift");
        wave.start();
        hold();
      }, 240);
    };
    const onVisibility = () => {
      if (document.hidden) onLeave();
      sync();
      hold();
    };

    findFree();
    wave.start();
    sync();
    const ro = new ResizeObserver(findFree);
    ro.observe(hero);
    const io = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      sync();
      hold();
    });
    io.observe(hero);
    hero.addEventListener("pointermove", onMove);
    hero.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      wave.stop();
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.clearTimeout(off);
      ro.disconnect();
      io.disconnect();
      hero.removeEventListener("pointermove", onMove);
      hero.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      hero.classList.remove("is-lift");
    };
  }, []);

  return (
    <div
      ref={ref}
      className="home-cells"
      aria-hidden="true"
      style={{ gridTemplateColumns: `repeat(${COLS}, ${CELL}px)` }}
    >
      {CLASSES.map((c, i) => (
        <i key={i} className={c} />
      ))}
    </div>
  );
}
