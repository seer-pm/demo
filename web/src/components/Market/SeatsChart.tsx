import { HEMICYCLE, type Seats, getSeats, layoutSeats, splitSeats } from "@/lib/seats";
import { useMarketOdds } from "@seer-pm/react";
import type { Market } from "@seer-pm/sdk";
import { useMemo, useState } from "react";
import { CHART_COLORS, useOutcomeColorOrder } from "./MarketChart/MarketChart";

const VIEW = { x: -20, width: 780, height: 360 };

/** The colour the price chart gives each outcome. Outcomes without price history follow in order of seats. */
function useSeatColors(market: Market, seats: Seats | null) {
  const colorOrder = useOutcomeColorOrder(market);
  return useMemo(() => {
    const charted = colorOrder.map((name) => market.outcomes.indexOf(name));
    const bySeats = [...(seats?.groups ?? [])].sort((a, b) => a.rank - b.rank).map((g) => g.index);
    const order = [...new Set([...charted, ...bySeats])];
    return (index: number) => {
      const i = order.indexOf(index);
      return i < 6 ? `var(--chart-${i + 1})` : CHART_COLORS[i % CHART_COLORS.length];
    };
  }, [market, seats, colorOrder]);
}

function layoutChart({ groups, total }: Seats) {
  const { dots, radius } = layoutSeats(total);
  const ranges = splitSeats(groups, total);
  // A single path per group: a chamber has hundreds of seats
  const toPath = (start: number, end: number) =>
    dots
      .slice(start, end)
      .map(
        ({ x, y }) =>
          `M${(x - radius).toFixed(1)} ${y.toFixed(1)}a${radius} ${radius} 0 1 0 ${2 * radius} 0a${radius} ${radius} 0 1 0 ${-2 * radius} 0`,
      )
      .join("");

  const blocs = groups.map((group, i) => {
    const [start, end] = ranges[i];
    const seats = dots.slice(start, end);
    const angle = seats.reduce((sum, d) => sum + d.angle, 0) / (seats.length || 1);
    const x = HEMICYCLE.cx + (HEMICYCLE.outer + 22) * Math.cos(angle);
    const y = HEMICYCLE.cy - (HEMICYCLE.outer + 22) * Math.sin(angle);
    const anchor = Math.abs(angle - Math.PI / 2) < 0.25 ? "middle" : angle > Math.PI / 2 ? "end" : "start";
    // About 7.5 units per character at the label's size
    const width = Math.max(group.name.length, 5) * 7.5;
    const left = x - (anchor === "middle" ? width / 2 : anchor === "end" ? width : 0);
    return { group, path: toPath(start, end), label: { x, y, anchor, left, right: left + width } as const };
  });

  // Labels that overlap or leave the drawing give way to the key under it
  const crowded = blocs.some(
    ({ label: a }, i) =>
      a.left < VIEW.x ||
      a.right > VIEW.x + VIEW.width ||
      blocs.slice(i + 1).some(({ label: b }) => a.left < b.right && b.left < a.right && Math.abs(a.y - b.y) < 32),
  );
  return { blocs, crowded, unpriced: toPath(ranges[ranges.length - 1][1], total) };
}

/** A multi scalar market measured in seats, drawn as its chamber: a dot per seat, coloured by outcome */
export function SeatsChart({ market }: { market: Market }) {
  const { data: odds = [] } = useMarketOdds(market, true);
  const seats = useMemo(() => getSeats(market, odds), [market, odds]);
  const chart = useMemo(() => seats && layoutChart(seats), [seats]);
  const seatColor = useSeatColors(market, seats);
  const [hovered, setHovered] = useState<number | null>(null);
  if (!seats || !chart) return null;

  const approx = (value: number) => `${seats.resolved ? "" : "~"}${value.toLocaleString("en-US")}`;
  const lead = seats.groups.find((g) => g.rank === 0)!;
  const active = seats.groups.find((g) => g.index === hovered);
  const dim = (index: number) => (active && active.index !== index ? 0.25 : 1);

  return (
    <section className="mk-sec mk-seats" aria-labelledby="mk-seats-h" data-crowded={chart.crowded}>
      <h2 id="mk-seats-h" className="mk-seats-head">
        <b>{approx(lead.value)}</b>{" "}
        <span>
          seats for {lead.name}
          {seats.leads && `, the most of any ${seats.noun}`}
        </span>
      </h2>
      <svg
        viewBox={`${VIEW.x} 0 ${VIEW.width} ${VIEW.height}`}
        role="img"
        aria-label={`Seats of ${seats.total}: ${[
          ...seats.groups.map((g) => `${g.name} ${approx(g.value)}`),
          ...(seats.unassigned > 0 ? [`unassigned ${approx(seats.unassigned)}`] : []),
        ].join(", ")}`}
      >
        {chart.unpriced && (
          <path className="mk-seats-none" d={chart.unpriced}>
            <title>Seats that current prices assign to no outcome</title>
          </path>
        )}
        {chart.blocs.map(({ group, path }) => (
          <path
            key={group.index}
            className="mk-seats-bloc"
            d={path}
            fill={seatColor(group.index)}
            opacity={dim(group.index)}
            onMouseEnter={() => setHovered(group.index)}
            onMouseLeave={() => setHovered(null)}
          />
        ))}
        {chart.blocs.map(({ group, label }) => (
          <text key={group.index} className="mk-seats-label" textAnchor={label.anchor} opacity={dim(group.index)}>
            <tspan x={label.x} y={label.y - 2}>
              {group.name}
            </tspan>
            <tspan x={label.x} y={label.y + 14} className="num">
              {approx(group.value)}
            </tspan>
          </text>
        ))}
        <text className="mk-seats-mid" textAnchor="middle">
          <tspan x={HEMICYCLE.cx} y={314} className="num">
            {active ? approx(active.value) : seats.total.toLocaleString("en-US")}
          </tspan>
          <tspan x={HEMICYCLE.cx} y={338}>
            seats
          </tspan>
        </text>
      </svg>
      <ul className="if-chart-key">
        {seats.groups.map((g) => (
          <li key={g.index} onMouseEnter={() => setHovered(g.index)} onMouseLeave={() => setHovered(null)}>
            <i style={{ background: seatColor(g.index) }} />
            <span>{g.name}</span>
            <b>{approx(g.value)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}
