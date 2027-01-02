import {
  type Market,
  MarketTypes,
  displayScalarBound,
  getMarketType,
  getMultiScalarEstimate,
  getQuestionParts,
  isInvalidOutcome,
  isOdd,
  rescaleOdds,
} from "@seer-pm/sdk";

/** The hemicycle draws one dot per seat, so a market with an arbitrary upper bound must not reach it */
const MAX_SEATS = 3000;

export type SeatGroup = {
  index: number;
  name: string;
  value: number;
  /** Position by seats, from the largest */
  rank: number;
};

export type Seats = {
  total: number;
  /** What the outcomes are, from the market's name: "bloc", "party" */
  noun: string;
  /** The outcomes that hold seats, in seating order from left to right */
  groups: SeatGroup[];
  /** Seats that no outcome holds, because its prices are missing or add up to less than 100% */
  unassigned: number;
  /** Whether the largest group is sure to be the largest outcome */
  leads: boolean;
  /** The values are the market's answers, not an estimate from its prices */
  resolved: boolean;
};

/** "[party bloc]" reads "bloc", and "[party name]" reads "party" */
export function getOutcomeNoun(market: Market): string {
  const type = getQuestionParts(market.marketName, MarketTypes.MULTI_SCALAR)?.outcomeType ?? "";
  const words = type
    .toLowerCase()
    .replace(/\s+names?\s*$/, "")
    .trim();
  return words.split(/\s+/).pop() || "outcome";
}

/**
 * Seats per outcome of a multi scalar market measured in seats: its answers once it resolves, and until then
 * the estimate from its prices. Null for any other market, and when no outcome has a price.
 */
export function getSeats(market: Market, odds: (number | null)[]): Seats | null {
  if (market.type !== "Generic" || getMarketType(market) !== MarketTypes.MULTI_SCALAR) return null;
  const full = getMultiScalarEstimate(market, 100);
  if (!full || !/^seats$/i.test(full.unit.trim())) return null;

  const resolved = market.payoutReported;
  // Prices that add up to more than 100% would overflow the chamber
  const scaled = rescaleOdds(odds);
  const values = market.outcomes.map((_, i) => {
    if (isInvalidOutcome(market, i)) return 0;
    if (resolved) return displayScalarBound(market.payoutNumerators[i] ?? 0n);
    return isOdd(scaled[i]) ? (getMultiScalarEstimate(market, scaled[i])?.value ?? 0) : 0;
  });
  // The answers are the whole chamber: the bound can be wider than the seats at stake
  const total = resolved ? values.reduce((sum, v) => sum + v, 0) : full.value;
  if (total > MAX_SEATS) return null;

  const groups = values
    .map((value, index) => ({ index, name: market.outcomes[index].replace(/\s*\([^()]*\)+\s*$/, "").trim(), value }))
    .filter((g) => g.value > 0)
    .sort((a, b) => b.value - a.value)
    .map((g, rank) => ({ ...g, rank }))
    // A market carries no seating, so its outcomes are read from right to left, as the French blocs are listed
    .sort((a, b) => b.index - a.index);
  if (groups.length === 0) return null;

  // "Other" comes last in a market, which would seat it at the far left, where it reads as a political side
  const isOther = (g: { name: string }) => /^others?\b/i.test(g.name);
  if (isOther(groups[0]) && groups.length > 2) groups.splice(1, 0, ...groups.splice(0, 1));

  const unassigned = Math.max(0, total - groups.reduce((sum, g) => sum + g.value, 0));
  const [lead, second] = [...groups].sort((a, b) => a.rank - b.rank);
  // An unpriced outcome could hold every unassigned seat, and "Other" adds up several outcomes
  const leads = !isOther(lead) && lead.value > unassigned && lead.value > (second?.value ?? 0);

  return { total, noun: getOutcomeNoun(market), groups, unassigned, leads, resolved };
}

export const HEMICYCLE = { cx: 370, cy: 346, inner: 112, outer: 292 };

type Dot = { x: number; y: number; angle: number };

/** One dot per seat on concentric half circles, sorted from the left end of the chamber to the right */
export function layoutSeats(total: number): { dots: Dot[]; radius: number } {
  const { cx, cy, inner, outer } = HEMICYCLE;
  // The widest spacing whose rows still hold every seat
  let gap = 90;
  let rows: { r: number; capacity: number }[] = [];
  let capacity = 0;
  for (; gap > 2; gap -= 0.25) {
    const n = Math.floor((outer - inner) / gap) + 1;
    rows = Array.from({ length: n }, (_, i) => {
      const r = inner + ((outer - inner) * i) / (n - 1);
      return { r, capacity: Math.floor((Math.PI * r) / gap) + 1 };
    });
    capacity = rows.reduce((sum, row) => sum + row.capacity, 0);
    if (capacity >= total) break;
  }

  const dots: (Dot & { r: number })[] = [];
  let filled = 0;
  for (const row of rows) {
    filled += row.capacity;
    // Each row takes its share of the seats; rounding the running total keeps the sum exact
    const n = Math.round((filled / capacity) * total) - dots.length;
    for (let i = 0; i < n; i++) {
      const angle = n === 1 ? Math.PI / 2 : Math.PI * (1 - i / (n - 1));
      dots.push({ x: cx + row.r * Math.cos(angle), y: cy - row.r * Math.sin(angle), angle, r: row.r });
    }
  }
  dots.sort((a, b) => b.angle - a.angle || a.r - b.r);
  return { dots, radius: Math.min(16, gap * 0.41) };
}

/**
 * Where each group's dots start and end. The rounded estimates can add up to a seat or two more than the
 * chamber has, so the running total is scaled down to it.
 */
export function splitSeats(groups: SeatGroup[], total: number): [number, number][] {
  const sum = groups.reduce((acc, g) => acc + g.value, 0);
  const scale = sum > total ? total / sum : 1;
  let end = 0;
  return groups.map((g) => {
    const start = end;
    end += g.value;
    return [Math.round(start * scale), Math.round(end * scale)];
  });
}
