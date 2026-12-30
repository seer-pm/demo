import type { Token } from "@seer-pm/sdk";
import type { Market } from "@seer-pm/sdk/market-types";
import { type Address, zeroAddress } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `./marketParentChain` reaches `./markets`, which builds a Supabase client at import time. Nothing here
// uses it, so placeholder credentials are enough.
process.env.SUPABASE_PROJECT_URL ||= "http://supabase.test";
process.env.SUPABASE_API_KEY ||= "test-key";

const { collateralPricesByMarketId, volumePriceForParentOutcome, volumePriceOfMarketCollateral } = await import(
  "./volumeCollateralPrice"
);

function numerators(count: number): bigint[] {
  return Array.from({ length: count }, () => 1n);
}

describe("volumePriceForParentOutcome", () => {
  it("returns 1/N for an unresolved parent, Invalid not counted", () => {
    expect(volumePriceForParentOutcome(numerators(15))).toBeCloseTo(1 / 14, 10);
  });

  it("values a yes/no parent's outcome at one half", () => {
    expect(volumePriceForParentOutcome(numerators(3))).toBe(0.5);
  });

  it("returns 1/N for a resolved winning outcome", () => {
    const payoutNumerators = [...numerators(14), 0n];
    payoutNumerators[3] = 1n;
    expect(volumePriceForParentOutcome(payoutNumerators)).toBeCloseTo(1 / 14, 10);
  });

  it("returns 1/N for a resolved losing outcome", () => {
    const payoutNumerators = [...numerators(14), 0n];
    payoutNumerators[3] = 1n;
    expect(volumePriceForParentOutcome(payoutNumerators)).toBeCloseTo(1 / 14, 10);
  });

  it("returns 0 when there are no payout numerators", () => {
    expect(volumePriceForParentOutcome([])).toBe(0);
  });
});

const COLLATERAL = "0x00000000000000000000000000000000000000aa" as Address;
const primary = { address: COLLATERAL, symbol: "sUSD", decimals: 18, chainId: 100 } as Token;

/** Address-shaped, and in mixed case: rows and links do not always agree on the case. */
const address = (kind: string, n: number) => `0x${kind}${n.toString(16).padStart(38, "0")}` as Address;
const outcomeToken = (marketNo: number, index: number) => address("Bb", marketNo * 1000 + index);

/** A market with `tokens` outcome tokens (Invalid included), conditional on `parent`'s outcome when given. */
function market(no: number, tokens: number, parent?: { market: Market; outcome: number }, overrides = {}): Market {
  return {
    id: address("Aa", no),
    type: "Generic",
    chainId: 100,
    collateralToken: parent ? parent.market.wrappedTokens[parent.outcome] : COLLATERAL,
    wrappedTokens: Array.from({ length: tokens }, (_, i) => outcomeToken(no, i)),
    payoutNumerators: Array.from({ length: tokens }, () => 0n),
    parentMarket: {
      id: parent?.market.id ?? zeroAddress,
      payoutNumerators: parent?.market.payoutNumerators ?? [],
    },
    ...overrides,
  } as unknown as Market;
}

function priceOf(target: Market, markets: Market[], collateral = primary) {
  const byId = new Map(markets.map((m) => [m.id.toLowerCase(), m]));
  return volumePriceOfMarketCollateral(target, byId, collateral);
}

/** What `volumePriceForParentOutcome` gives for a set of `tokens` outcome tokens. */
const share = (tokens: number) => volumePriceForParentOutcome(numerators(tokens));

describe("volumePriceOfMarketCollateral", () => {
  it("is 1 for a flat market", () => {
    const flat = market(1, 3);
    expect(priceOf(flat, [flat])).toBe(1);
  });

  // Yes/no and scalar parents both split into two outcomes plus Invalid.
  it.each([3, 6, 41])("is one share of a parent with %i outcome tokens", (tokens) => {
    const parent = market(1, tokens);
    const child = market(2, 3, { market: parent, outcome: 1 });
    expect(priceOf(child, [parent, child])).toBeCloseTo(share(tokens), 12);
  });

  it("multiplies the shares of two levels", () => {
    const root = market(1, 6);
    const middle = market(2, 21, { market: root, outcome: 4 });
    const leaf = market(3, 3, { market: middle, outcome: 7 });
    expect(priceOf(leaf, [leaf, middle, root])).toBeCloseTo(share(6) * share(21), 12);
  });

  it("multiplies the shares of three levels", () => {
    const root = market(1, 3);
    const second = market(2, 5, { market: root, outcome: 0 });
    const third = market(3, 9, { market: second, outcome: 2 });
    const leaf = market(4, 3, { market: third, outcome: 8 });
    expect(priceOf(leaf, [root, second, third, leaf])).toBeCloseTo(share(3) * share(5) * share(9), 12);
  });

  it("follows each branch of an uneven tree on its own", () => {
    const root = market(1, 4);
    const wide = market(2, 31, { market: root, outcome: 0 });
    const narrow = market(3, 3, { market: root, outcome: 1 });
    const underWide = market(4, 3, { market: wide, outcome: 5 });
    const underNarrow = market(5, 3, { market: narrow, outcome: 0 });
    const underRoot = market(6, 3, { market: root, outcome: 2 });
    const all = [root, wide, narrow, underWide, underNarrow, underRoot];

    expect(priceOf(underWide, all)).toBeCloseTo(share(4) * share(31), 12);
    expect(priceOf(underNarrow, all)).toBeCloseTo(share(4) * share(3), 12);
    expect(priceOf(underRoot, all)).toBeCloseTo(share(4), 12);
  });

  it("does not depend on how an ancestor settled", () => {
    const open = market(1, 3);
    const settled = market(1, 3, undefined, { payoutReported: true, payoutNumerators: [1n, 0n, 0n] });
    const child = (parent: Market, outcome: number) => market(2, 3, { market: parent, outcome });

    const expected = priceOf(child(open, 0), [open]);
    expect(expected).toBeCloseTo(share(3), 12);
    expect(priceOf(child(settled, 0), [settled])).toBe(expected);
    expect(priceOf(child(settled, 1), [settled])).toBe(expected);
  });

  it.each([
    ["Gnosis", 100, 18, "0xaf204776c7245bf4147c2612bf6e5972ee483701"],
    ["Optimism", 10, 18, "0xb5b2dc7fd34c249f4be7fb1fcea07950784229e0"],
    ["Base", 8453, 18, "0x5875eee11cf8398102fdad704c9e96607675467a"],
    ["Ethereum", 1, 18, "0x83f20f44975d03b1b09e64809b757c47f942beea"],
    ["a 6-decimals collateral", 10, 6, "0x00000000000000000000000000000000000000cc"],
  ])("gives the same shares on %s", (_name, chainId, decimals, collateralToken) => {
    const root = market(1, 4, undefined, { chainId, collateralToken });
    const middle = market(2, 5, { market: root, outcome: 0 }, { chainId });
    const leaf = market(3, 3, { market: middle, outcome: 0 }, { chainId });
    const collateral = { ...primary, chainId, decimals, address: collateralToken.toUpperCase().replace("0X", "0x") };
    expect(priceOf(leaf, [root, middle, leaf], collateral as Token)).toBeCloseTo(share(4) * share(5), 12);
  });

  describe("is unknown, never a partial product", () => {
    const root = market(1, 4);
    const middle = market(2, 5, { market: root, outcome: 0 });
    const leaf = market(3, 3, { market: middle, outcome: 0 });

    it("when the direct parent is not loaded", () => {
      expect(priceOf(leaf, [leaf, root])).toBeUndefined();
    });

    it("when an ancestor further up is not loaded", () => {
      expect(priceOf(leaf, [leaf, middle])).toBeUndefined();
    });

    it("when an ancestor has no outcomes", () => {
      expect(priceOf(leaf, [leaf, middle, { ...root, payoutNumerators: [] }])).toBeUndefined();
    });

    it("when the parent link names a market that did not issue the collateral", () => {
      const stranger = market(9, 4);
      const wrong = { ...leaf, parentMarket: { ...leaf.parentMarket, id: stranger.id } };
      expect(priceOf(wrong, [wrong, middle, root, stranger])).toBeUndefined();
    });

    it("when the links loop", () => {
      const a = market(11, 3);
      const b = market(12, 3, { market: a, outcome: 0 });
      const loopedA = { ...a, collateralToken: b.wrappedTokens[0], parentMarket: { ...b.parentMarket, id: b.id } };
      const own = { ...a, collateralToken: a.wrappedTokens[0], parentMarket: { ...a.parentMarket, id: a.id } };
      expect(priceOf(b, [loopedA, b])).toBeUndefined();
      expect(priceOf(loopedA, [loopedA, b])).toBeUndefined();
      expect(priceOf(own, [own])).toBeUndefined();
    });

    it("when the root is not in the requested collateral", () => {
      const other = { ...root, collateralToken: address("Cc", 1) };
      expect(priceOf(leaf, [leaf, middle, other])).toBeUndefined();
      expect(priceOf(other, [other])).toBeUndefined();
    });

    it("when the root is a Futarchy market, which is collateralised in two tokens", () => {
      const futarchy = market(21, 4, undefined, {
        type: "Futarchy",
        collateralToken: zeroAddress,
        collateralToken1: address("Cc", 1),
        collateralToken2: COLLATERAL,
        payoutNumerators: [0n, 0n],
      });
      const child = market(22, 3, { market: futarchy, outcome: 0 });
      expect(priceOf(futarchy, [futarchy])).toBeUndefined();
      expect(priceOf(child, [futarchy, child])).toBeUndefined();
    });
  });
});

describe("collateralPricesByMarketId", () => {
  const warn = vi.spyOn(console, "warn");
  beforeEach(() => void warn.mockImplementation(() => {}));
  afterEach(() => void warn.mockReset());

  it("has one entry per priced market, keyed by lowercase id, whatever the order", () => {
    const root = market(1, 4);
    const middle = market(2, 5, { market: root, outcome: 0 });
    const leaf = market(3, 3, { market: middle, outcome: 0 });

    for (const order of [
      [root, middle, leaf],
      [leaf, middle, root],
    ]) {
      const prices = collateralPricesByMarketId(order, primary);
      expect(prices.size).toBe(3);
      expect(prices.get(root.id.toLowerCase())).toBe(1);
      expect(prices.get(middle.id.toLowerCase())).toBeCloseTo(share(4), 12);
      expect(prices.get(leaf.id.toLowerCase())).toBeCloseTo(share(4) * share(5), 12);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it("leaves out and reports a conditional market whose ancestor is missing", () => {
    const root = market(1, 4);
    const middle = market(2, 5, { market: root, outcome: 0 });
    const leaf = market(3, 3, { market: middle, outcome: 0 });
    const flat = market(4, 3);

    const prices = collateralPricesByMarketId([leaf, middle, flat], primary);
    expect([...prices.keys()]).toEqual([flat.id.toLowerCase()]);
    expect(warn).toHaveBeenCalledWith(expect.any(String), [leaf.id.toLowerCase(), middle.id.toLowerCase()]);
  });
});
