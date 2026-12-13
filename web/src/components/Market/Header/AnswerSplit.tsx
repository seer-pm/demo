import { useId, useLayoutEffect, useRef, useState } from "react";

type Branch = { kind: string; y: number };
type Geometry = { pad: number; xs: number; xa: number; W: number; H: number; rows: Branch[] };

const SVGNS = "http://www.w3.org/2000/svg";
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const TRUNK_MS = 300;

function cssMs(name: string, fallback: number) {
  return Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || fallback;
}

/**
 * Draws a path from its start, as the design does. A solid line animates its own dash; a dashed or dotted
 * one would lose its pattern that way, so a drawn mask reveals it instead.
 */
function drawLine(path: SVGPathElement, svg: SVGSVGElement, maskId: string, delay: number, duration: number) {
  const L = path.getTotalLength();
  if (!L) return;
  if (!/is-more|is-invalid/.test(path.getAttribute("class") ?? "")) {
    path.style.strokeDasharray = `${L} ${L}`;
    const a = path.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], {
      duration,
      delay,
      easing: EASE,
      fill: "backwards",
    });
    a.onfinish = () => {
      path.style.strokeDasharray = "";
    };
    return;
  }
  const vb = svg.viewBox.baseVal;
  const mask = document.createElementNS(SVGNS, "mask");
  mask.setAttribute("id", maskId);
  mask.setAttribute("maskUnits", "userSpaceOnUse");
  mask.setAttribute("x", String(vb.x - 10));
  mask.setAttribute("y", "-10");
  mask.setAttribute("width", String(vb.width + 20));
  mask.setAttribute("height", String(vb.height + 20));
  const reveal = document.createElementNS(SVGNS, "path");
  reveal.setAttribute("d", path.getAttribute("d") ?? "");
  reveal.setAttribute("stroke", "#fff");
  reveal.setAttribute("stroke-width", "8");
  reveal.setAttribute("fill", "none");
  reveal.style.strokeDasharray = `${L} ${L}`;
  mask.appendChild(reveal);
  svg.insertBefore(mask, svg.firstChild);
  path.setAttribute("mask", `url(#${maskId})`);
  const b = reveal.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], {
    duration,
    delay,
    easing: EASE,
    fill: "both",
  });
  b.onfinish = () => {
    path.removeAttribute("mask");
    mask.remove();
  };
}

const CLS: Record<string, string> = {
  lead: "is-branch is-lead",
  branch: "is-branch",
  more: "is-more",
  invalid: "is-invalid",
};

/**
 * The design's split line: a trunk from the card's edge that forks into one curve per outcome row.
 * Rows are the `[data-branch]` siblings of the svg (lead, branch, more, invalid); the kit's .if-split
 * styles each kind (solid, accent, dashed, dotted). It redraws whenever the rows change size.
 * The first drawing animates as the design's does: the trunk, then each branch from the lead down, each row
 * rising in as its branch reaches it. Later redraws (a resize) appear at once.
 * The svg renders from the first commit, so the effects can find the block through it: React attaches a
 * parent's ref only after its children's layout effects have run.
 */
export function AnswerSplit({ conditional }: { conditional?: boolean }) {
  const [g, setG] = useState<Geometry | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const played = useRef(false);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  useLayoutEffect(() => {
    const block = svgRef.current?.parentElement;
    if (!block) return;
    const measure = () => {
      const card = block.closest(".if-card") ?? block;
      const cs = getComputedStyle(card);
      const px = (name: string, fallback: number) => Number.parseFloat(cs.getPropertyValue(name)) || fallback;
      const top = block.getBoundingClientRect().top;
      const rows = [...block.querySelectorAll<HTMLElement>("[data-branch]")].map((el) => {
        const r = el.getBoundingClientRect();
        return { kind: el.dataset.branch ?? "branch", y: r.top - top + r.height / 2 };
      });
      setG({
        pad: px("--pad", 24),
        xs: px("--xs", 40),
        xa: px("--xa", 112),
        W: block.clientWidth,
        H: block.clientHeight,
        rows,
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(block);
    for (const el of block.querySelectorAll("[data-branch]")) ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The answer arrives while the rest of the page (chart, pools) still loads, and a draw that runs then skips
  // most of its frames. So the answer stays hidden until the browser is idle (at most 1.5s), then plays,
  // reading the rows and lines as they are at that moment.
  const ready = g !== null && g.rows.length > 0;
  useLayoutEffect(() => {
    const block = svgRef.current?.parentElement;
    if (!ready || !block || played.current) return;
    played.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !block.animate) return;
    block.classList.add("is-pre");
    const play = () => {
      block.classList.remove("is-pre");
      const svg = svgRef.current;
      if (!svg) return;
      const dur = cssMs("--dur-branch", 450);
      const stagger = cssMs("--stagger-branch", 40);
      const trunk = svg.querySelector<SVGPathElement>(".is-trunk");
      if (trunk) drawLine(trunk, svg, `${uid}-m-trunk`, 0, TRUNK_MS);
      const rows = [...block.querySelectorAll<HTMLElement>("[data-branch]")];
      for (const path of svg.querySelectorAll<SVGPathElement>("path[data-i]")) {
        const i = Number(path.dataset.i);
        const delay = TRUNK_MS + i * stagger;
        drawLine(path, svg, `${uid}-m${i}`, delay, dur);
        rows[i]?.animate(
          [
            { opacity: 0, transform: "translateY(8px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 250, delay: delay + dur * 0.6, easing: EASE, fill: "backwards" },
        );
      }
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(play, { timeout: 1500 });
      return () => {
        window.cancelIdleCallback(id);
        block.classList.remove("is-pre");
      };
    }
    const id = window.setTimeout(play, 300);
    return () => {
      window.clearTimeout(id);
      block.classList.remove("is-pre");
    };
  }, [ready, uid]);

  if (!g || !g.W || g.rows.length === 0)
    return <svg ref={svgRef} className="if-split" aria-hidden="true" display="none" />;
  const ym = (g.rows[0].y + g.rows[g.rows.length - 1].y) / 2;
  const R = g.xa - g.xs;
  return (
    <svg
      ref={svgRef}
      className="if-split"
      aria-hidden="true"
      focusable="false"
      width={g.W + g.pad}
      height={g.H}
      viewBox={`${-g.pad} 0 ${g.W + g.pad} ${g.H}`}
    >
      <path className="is-trunk" d={`M${-g.pad} ${ym}H${g.xs}`} />
      {conditional && <circle className="is-cap" cx={-g.pad + 2} cy={ym} r={2.5} />}
      {/* Reverse order, so the lead branch paints on top of the others */}
      {g.rows
        .map((r, i) => ({ ...r, i }))
        .reverse()
        .map((r) => (
          <path
            key={`${r.i}-${r.kind}`}
            data-i={r.i}
            className={CLS[r.kind] ?? "is-branch"}
            d={`M${g.xs} ${ym}C${g.xs + R / 2} ${ym} ${g.xa - R / 2} ${r.y} ${g.xa} ${r.y}H${g.xa + 4}`}
          />
        ))}
    </svg>
  );
}
