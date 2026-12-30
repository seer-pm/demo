import type { Market } from "@seer-pm/sdk";
import { describe, expect, it } from "vitest";
import {
  buildSellToNumberPlan,
  getOrderTypes,
  getTokenActionsCopy,
  getTradeWidgetKind,
  getYesNoIndexes,
} from "./trade-widget";

function market(templateId: bigint, outcomes: string[], extra: Partial<Market> = {}): Market {
  return {
    id: "0x0000000000000000000000000000000000000001",
    type: "Generic",
    chainId: 100,
    marketName: "A market",
    templateId,
    outcomes: [...outcomes, "Invalid result"],
    wrappedTokens: [...outcomes, "Invalid result"].map(() => "0x0000000000000000000000000000000000000002"),
    questions: [{}],
    lowerBound: 0n,
    upperBound: 0n,
    ...extra,
  } as unknown as Market;
}

describe("getTradeWidgetKind", () => {
  it("tells apart the kinds that share a Reality template", () => {
    expect(getTradeWidgetKind(market(2n, ["Yes", "No"]))).toBe("yesno");
    expect(getTradeWidgetKind(market(2n, ["Argentina", "France"]))).toBe("pair");
    expect(getTradeWidgetKind(market(2n, ["Yes", "No", "Maybe"]))).toBe("picks");
    expect(getTradeWidgetKind(market(1n, ["DOWN", "UP"]))).toBe("scalar");
    expect(getTradeWidgetKind(market(1n, ["Left", "Right"], { questions: [{}, {}] as never }))).toBe("multiscalar");
  });

  it("keeps a multi categorical market on picks: Yes and No can both be answers there", () => {
    expect(getTradeWidgetKind(market(3n, ["Yes", "No"]))).toBe("picks");
  });
});

describe("getYesNoIndexes", () => {
  it("follows the names, not the order", () => {
    expect(getYesNoIndexes(market(2n, ["No", "Yes"]))).toEqual({ yes: 1, no: 0 });
  });
});

describe("getOrderTypes", () => {
  it("offers a multi scalar number only where the market has a total to share out", () => {
    const questions = [{}, {}] as never;
    const withTotal = { questions, upperBound: 577n * 10n ** 18n, marketName: "How many? [seats]" };
    expect(getOrderTypes(market(1n, ["Left", "Right"], withTotal))).toContain("number");
    expect(getOrderTypes(market(1n, ["Left", "Right"], { questions }))).not.toContain("number");
  });
});

describe("getTokenActionsCopy", () => {
  const ONE = 10n ** 18n;
  const mint = (m: Market) => getTokenActionsCopy(m, ["sDAI"]).mint.text;
  const redeem = (m: Market) => getTokenActionsCopy(m, ["sDAI"]).redeem.text;

  it("names a short set and counts a long one", () => {
    expect(mint(market(2n, ["Yes", "No"]))).toBe("1 sDAI becomes one Yes, one No and one Invalid share.");
    expect(mint(market(2n, ["A", "B", "C", "D"]))).toBe(
      "1 sDAI becomes one share of each of the 4 answers and one Invalid share.",
    );
  });

  it("tells how each type pays", () => {
    const range = { lowerBound: 10n * ONE, upperBound: 50n * ONE, marketName: "How many? [notes]" };
    expect(redeem(market(1n, ["DOWN", "UP"], range))).toContain("lands between 10 notes and 50 notes");
    expect(redeem(market(3n, ["A", "B"]))).toContain("winning answers share 1 sDAI equally");
    const seats = { questions: [{}, {}] as never, upperBound: 577n * ONE, marketName: "How many? [seats]" };
    expect(redeem(market(1n, ["Left", "Right"], seats))).toContain("its bloc's part of the seats");
  });
});

describe("buildSellToNumberPlan", () => {
  const ONE = 10n ** 18n;
  const plan = (held: bigint, budget: bigint) =>
    buildSellToNumberPlan({
      outcomeIndex: 2,
      target: 100,
      current: 174,
      sharesToTarget: 10,
      held,
      budget,
      quoteSale: (shares) => ({ proceeds: shares * 0.25, numberAfter: 174 - shares }),
    });

  it("sells held shares without minting when they are enough", () => {
    const result = plan(15n * ONE, 5n * ONE);
    expect(result?.legs).toEqual([{ kind: "sell", outcomeIndex: 2, amount: 10n * ONE }]);
    expect(result?.estimatedNetSpend).toBe(0n);
    expect(result?.isPartial).toBe(false);
  });

  it("mints only the shares it lacks, before selling", () => {
    const result = plan(4n * ONE, 50n * ONE);
    expect(result?.legs).toEqual([
      { kind: "split", outcomeIndex: 2, amount: 6n * ONE },
      { kind: "sell", outcomeIndex: 2, amount: 10n * ONE },
    ]);
    // 6 minted, 2.5 back from the sale
    expect(result?.estimatedNetSpend).toBe((35n * ONE) / 10n);
    expect(result?.achievableEstimate).toBe(100);
  });

  it("stops short of the number when the budget runs out", () => {
    const result = plan(4n * ONE, 1n * ONE);
    expect(result?.legs.map((leg) => leg.amount)).toEqual([ONE, 5n * ONE]);
    expect(result?.isPartial).toBe(true);
    expect(result?.achievableEstimate).toBe(169);
  });

  it("has no plan with nothing to sell or mint", () => {
    expect(plan(0n, 0n)).toBeUndefined();
  });
});
