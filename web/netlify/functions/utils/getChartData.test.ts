import { describe, expect, it } from "vitest";
import { mergePriceHistories } from "./getChartData";

type Rows = Parameters<typeof mergePriceHistories>[0];

const rows = (id: string, liquidity: string, times: number[]) =>
  times.map((periodStartUnix) => ({ periodStartUnix, pool: { id, liquidity } })) as unknown as Rows;

const line = (merged: Rows) => merged.map((row) => `${row.pool.id}@${row.periodStartUnix}`);

describe("mergePriceHistories", () => {
  it("prices the pair from the V4 pool when it is the only one", () => {
    expect(line(mergePriceHistories([], rows("v4", "5", [10, 20])))).toEqual(["v4@10", "v4@20"]);
  });

  it("follows the deepest pool and keeps the other one's earlier history", () => {
    const merged = mergePriceHistories(rows("v3", "1", [10, 20, 30]), rows("v4", "5", [20, 40]));

    expect(line(merged)).toEqual(["v3@10", "v4@20", "v4@40"]);
  });

  it("ignores a shallower V4 pool opened after the V3 one", () => {
    const merged = mergePriceHistories(rows("v3", "5", [10, 30]), rows("v4", "1", [20, 40]));

    expect(line(merged)).toEqual(["v3@10", "v3@30"]);
  });
});
