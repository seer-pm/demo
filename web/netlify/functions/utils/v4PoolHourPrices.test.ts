import { base, gnosis } from "viem/chains";
import { describe, expect, it, vi } from "vitest";
import { fetchV4PoolHourRows, withoutShallowerV4Rows } from "./v4PoolHourPrices";

const sdk = vi.hoisted(() => ({ GetV4IndexedBlock: vi.fn(), GetV4PoolHourCandles: vi.fn() }));
const getBlock = vi.hoisted(() => vi.fn());
vi.mock("viem/actions", async (original) => ({ ...(await original<object>()), getBlock }));
vi.mock("./goldskyClient.ts", () => ({ getUniswapV4SubgraphSdk: () => sdk }));
vi.mock("./fetchPools.ts", async (original) => ({ ...(await original<object>()), fetchPools: async () => [] }));

const OUTCOME = "0x0000000000000000000000000000000000000001";
const COLLATERAL = "0x0000000000000000000000000000000000000002";

const row = (liquidity: bigint) => ({
  id: "1",
  poolId: "0xv4",
  token0Id: OUTCOME,
  token1Id: COLLATERAL,
  token0Price: "2",
  token1Price: "0.5",
  periodStartUnix: 3600,
  liquidity,
});
const v3Pool = (liquidity: string) => ({ token0: { id: OUTCOME }, token1: { id: COLLATERAL }, liquidity });

describe("withoutShallowerV4Rows", () => {
  it("keeps the candles of a pair that only trades on V4", () => {
    expect(withoutShallowerV4Rows([row(5n)], [])).toHaveLength(1);
  });

  it("compares against the deepest V3 pool of the pair", () => {
    expect(withoutShallowerV4Rows([row(5n)], [v3Pool("9"), v3Pool("1")])).toEqual([]);
    expect(withoutShallowerV4Rows([row(10n)], [v3Pool("9"), v3Pool("1")])).toHaveLength(1);
  });

  it("prefers V3 when both are equally deep, empty pools included", () => {
    expect(withoutShallowerV4Rows([row(5n)], [v3Pool("5")])).toEqual([]);
    expect(withoutShallowerV4Rows([row(0n)], [v3Pool("0")])).toEqual([]);
  });
});

describe("fetchV4PoolHourRows", () => {
  const HOUR = 3600;

  it.each([
    ["stops at the last hour a lagging subgraph indexed in full", 50 * HOUR + 1800, 49 * HOUR],
    ["reaches the requested hour when the subgraph is up to date", 101 * HOUR + 60, 100 * HOUR],
  ])("%s", async (_, timestamp, expected) => {
    sdk.GetV4IndexedBlock.mockResolvedValue({ _meta: { block: { number: 7 } } });
    getBlock.mockResolvedValue({ timestamp: BigInt(timestamp) });
    sdk.GetV4PoolHourCandles.mockResolvedValue({ poolHourDatas: [] });

    const result = await fetchV4PoolHourRows(base.id, 0, 100 * HOUR);

    expect(result?.completedThrough).toBe(expected);
    expect(JSON.stringify(sdk.GetV4PoolHourCandles.mock.lastCall)).toContain(`"periodStartUnix_lte":${expected}`);
  });

  it("reads every page, each one after the last id of the previous", async () => {
    const candle = (id: string, hour: number) => ({
      id,
      pool: { id: "0xV4", token0: { id: OUTCOME }, token1: { id: COLLATERAL }, liquidity: "5" },
      periodStartUnix: hour * HOUR,
      token0Price: "2",
      token1Price: "0.5",
    });
    sdk.GetV4IndexedBlock.mockResolvedValue({ _meta: { block: { number: 7 } } });
    getBlock.mockResolvedValue({ timestamp: BigInt(101 * HOUR) });
    sdk.GetV4PoolHourCandles.mockReset()
      .mockResolvedValueOnce({ poolHourDatas: [candle("a", 3), candle("b", 1)] })
      .mockResolvedValueOnce({ poolHourDatas: [candle("c", 2)] })
      .mockResolvedValue({ poolHourDatas: [] });

    const result = await fetchV4PoolHourRows(base.id, 0, 100 * HOUR);

    expect(result?.rows.map(({ id, periodStartUnix }) => [id, periodStartUnix])).toEqual([
      ["a", 3 * HOUR],
      ["b", HOUR],
      ["c", 2 * HOUR],
    ]);
    const cursors = sdk.GetV4PoolHourCandles.mock.calls.map(([{ where }]) => where.and[1].id_gt);
    expect(cursors).toEqual(["", "b", "c"]);
  });

  it("reports no watermark on a chain without the order book", async () => {
    expect(await fetchV4PoolHourRows(gnosis.id, 0, 100 * HOUR)).toBeUndefined();
  });
});
