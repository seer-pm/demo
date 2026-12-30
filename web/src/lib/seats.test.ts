import type { Market } from "@seer-pm/sdk";
import { describe, expect, it } from "vitest";
import { getSeats, layoutSeats, splitSeats } from "./seats";

const WEI = 10n ** 18n;

const market = (overrides: Partial<Market>) =>
  ({
    id: "0x0000000000000000000000000000000000000001",
    type: "Generic",
    templateId: 1n,
    marketName: "How many seats will [party name] win? [seats]",
    outcomes: ["Right (R, RR)", "Left", "Others", "Invalid"],
    wrappedTokens: ["0x1", "0x2", "0x3", "0x4"],
    questions: [{}, {}, {}],
    upperBound: 200n * WEI,
    payoutReported: false,
    payoutNumerators: [0n, 0n, 0n, 0n],
    ...overrides,
  }) as unknown as Market;

const values = (m: Market, odds: (number | null)[]) => getSeats(m, odds)?.groups.map((g) => [g.name, g.value]);

describe("getSeats", () => {
  it("estimates seats from prices, in seating order", () => {
    expect(values(market({}), [30, 55, 5, 1])).toEqual([
      ["Left", 110],
      ["Others", 10],
      ["Right", 60],
    ]);
    expect(getSeats(market({}), [30, 55, 5, 1])).toMatchObject({ total: 200, noun: "party", resolved: false });
  });

  it("scales prices that add up to more than 100% into the chamber", () => {
    expect(values(market({}), [50, 100, 50, null])).toEqual([
      ["Left", 100],
      ["Others", 50],
      ["Right", 50],
    ]);
  });

  it("uses the answers of a resolved market, whatever its prices and its bound", () => {
    const resolved = market({ payoutReported: true, payoutNumerators: [70n * WEI, 50n * WEI, 5n * WEI, 0n] });
    expect(values(resolved, [10, 80, 10, 0])).toEqual([
      ["Left", 50],
      ["Others", 5],
      ["Right", 70],
    ]);
    expect(getSeats(resolved, [])?.total).toBe(125);
  });

  it("names a leader only when no other outcome can hold more seats", () => {
    const leads = (odds: (number | null)[]) => getSeats(market({}), odds)?.leads;
    expect(leads([30, 55, 5, 1])).toBe(true);
    // An unpriced outcome smaller than the leader at most
    expect(leads([null, 55, 5, 1])).toBe(true);
    expect(leads([10, null, null, null])).toBe(false);
    expect(leads([40, 40, 20, null])).toBe(false);
    expect(leads([25, 30, 45, null])).toBe(false);
  });

  it("shortens a name by its closing parenthesis only", () => {
    const outcomes = ["Now (Ahora) Coalition", "Left (A, B, …)", "Others", "Invalid"];
    expect(values(market({ outcomes }), [30, 55, 5, 1])?.map(([name]) => name)).toEqual([
      "Left",
      "Others",
      "Now (Ahora) Coalition",
    ]);
  });

  it("covers only multi scalar markets in seats that have a price", () => {
    const odds = [30, 55, 5, 1];
    expect(getSeats(market({ marketName: "How many seats will [party name] win? [Seats]" }), odds)).not.toBeNull();
    expect(getSeats(market({ marketName: "How many seats will [party name] win? [percent]" }), odds)).toBeNull();
    expect(getSeats(market({ questions: [{}] as unknown as Market["questions"] }), odds)).toBeNull();
    expect(getSeats(market({}), [null, null, null, null])).toBeNull();
    expect(getSeats(market({ upperBound: 1_000_000n * WEI }), odds)).toBeNull();
    // Resolved to invalid: no outcome got an answer
    expect(getSeats(market({ payoutReported: true, payoutNumerators: [0n, 0n, 0n, 1n] }), odds)).toBeNull();
  });
});

describe("layout", () => {
  it("draws exactly one dot per seat, without overlaps", () => {
    for (const total of [1, 2, 14, 125, 199, 577, 3000]) {
      const { dots, radius } = layoutSeats(total);
      expect(dots).toHaveLength(total);
      let closest = Number.POSITIVE_INFINITY;
      dots.forEach((a, i) => {
        for (const b of dots.slice(i + 1)) closest = Math.min(closest, Math.hypot(a.x - b.x, a.y - b.y));
      });
      expect(closest).toBeGreaterThan(2 * radius);
    }
  });

  it("keeps rounded estimates inside the chamber", () => {
    const groups = [34, 34, 34].map((value, index) => ({ index, name: "", value, rank: index }));
    expect(splitSeats(groups, 100)).toEqual([
      [0, 33],
      [33, 67],
      [67, 100],
    ]);
  });
});
