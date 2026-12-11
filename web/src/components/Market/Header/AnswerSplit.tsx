import { useLayoutEffect, useRef, useState } from "react";

type Branch = { kind: string; y: number };
type Geometry = { pad: number; xs: number; xa: number; W: number; H: number; rows: Branch[] };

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
 * The svg renders from the first commit, so the effect can find the block through it: React attaches a
 * parent's ref only after its children's layout effects have run.
 */
export function AnswerSplit({ conditional }: { conditional?: boolean }) {
  const [g, setG] = useState<Geometry | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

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
      {[...g.rows].reverse().map((r) => (
        <path
          key={`${r.kind}-${r.y}`}
          className={CLS[r.kind] ?? "is-branch"}
          d={`M${g.xs} ${ym}C${g.xs + R / 2} ${ym} ${g.xa - R / 2} ${r.y} ${g.xa} ${r.y}H${g.xa + 4}`}
        />
      ))}
    </svg>
  );
}
