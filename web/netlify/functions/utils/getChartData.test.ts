import type { Market } from "@seer-pm/sdk";
import { base } from "viem/chains";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getChartData, mergePriceHistories } from "./getChartData";

const v3Sdk = { GetPools: vi.fn(), GetPoolHourDatas: vi.fn(), GetSwaps: vi.fn() };
const v4Sdk = { GetPoolHourDatas: vi.fn(), GetSwaps: vi.fn() };

vi.mock("./goldskyClient.ts", () => ({
  getDexGraphQLClient: () => ({ request: async () => ({}) }),
  getDexSubgraphSdk: () => v3Sdk,
  getUniswapV4SubgraphSdk: () => v4Sdk,
  runGoldskyDexRequest: (action: () => Promise<unknown>) => action(),
}));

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

describe("getChartData", () => {
  const market = {
    id: "0x01",
    chainId: base.id,
    type: "Generic",
    blockTimestamp: 3600,
    wrappedTokens: ["0x00000000000000000000000000000000000000a1"],
    collateralToken: "0x00000000000000000000000000000000000000c1",
    parentMarket: { id: "0x0000000000000000000000000000000000000000" },
  } as unknown as Market;

  beforeEach(() => {
    v3Sdk.GetPools.mockResolvedValue({
      pools: [{ id: "v3", token0: { id: market.wrappedTokens[0] }, token1: { id: market.collateralToken } }],
    });
    for (const [id, sdk] of Object.entries({ v3: v3Sdk, v4: v4Sdk })) {
      sdk.GetPoolHourDatas.mockResolvedValue({ poolHourDatas: rows(id, id === "v4" ? "5" : "1", [7200]) });
      sdk.GetSwaps.mockResolvedValue({ swaps: [] });
    }
  });

  it("returns the history when every query answers", async () => {
    expect((await getChartData(market)).map(line)).toEqual([["v4@7200"]]);
  });

  // An empty result is what keeps the cached chart in place.
  it.each([
    ["V3", v3Sdk],
    ["V4", v4Sdk],
  ])("returns nothing instead of a partial history when the %s swaps fail", async (_, sdk) => {
    sdk.GetSwaps.mockRejectedValue(new Error("subgraph down"));

    expect(await getChartData(market)).toEqual([]);
  });
});
