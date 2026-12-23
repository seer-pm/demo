import type { MarketDataMapping } from "@seer-pm/sdk";
import { getTokensPairKey } from "@seer-pm/sdk/market-pools";
import { describe, expect, it, vi } from "vitest";
import { fetchAccountDexEvents } from "./fetchAccountDexEvents";

const ACCOUNT = "0xe18ff9d58b4deb8c17ccba79a87fbed548ab06b3";
const BASE_POSITION_MANAGER = "0x7c5f5a4bbd8fd63184577525326123b519429bdc";
const SUSDS = "0x5875eee11cf8398102fdad704c9e96607675467a";
const UP = "0x775188771239fa7a6e17637ba7b7d334e0ab40e2";
const POOL = "0xc105044af9583c97e5ce74126e414447e0d6e46e0ec550d2bff9416922b0ae4b";
const MARKET = "0xd3a23e8b6a1e8d12a3e7e844823e6cf5ed1b3449";

const v4Where: unknown[] = [];

function modifyLiquidity(id: string, timestamp: number, amount: string, amount0: string, amount1: string) {
  return {
    id,
    amount,
    tickLower: "540",
    tickUpper: "9180",
    pool: { id: POOL },
    amount0,
    amount1,
    token0: { id: SUSDS, symbol: "sUSDS", decimals: "18" },
    token1: { id: UP, symbol: "UP", decimals: "18" },
    timestamp: String(timestamp),
    transaction: { id: `0x${id}`, blockNumber: "1" },
  };
}

vi.mock("../goldskyClient", () => ({
  getDexSubgraphSdk: () => ({
    GetAccountDexEvents: async () => ({ swaps: [], mints: [], burns: [] }),
  }),
  getUniswapV4SubgraphSdk: () => ({
    GetV4AccountLiquidityEvents: async ({ where }: { where: unknown }) => {
      v4Where.push(where);
      return {
        modifyLiquidities: [
          modifyLiquidity("remove", 3_000, "-200", "-0.05", "-0.04"),
          modifyLiquidity("collect", 2_000, "0", "0", "0"),
          modifyLiquidity("add", 1_000, "600", "0.12", "0.1"),
        ],
      };
    },
  }),
}));
vi.mock("../markets", () => ({ getCollateralFromDexTx: () => undefined }));
vi.mock("./cowswapSwaps", () => ({ getCowswapSwapsCached: async () => [] }));

describe("fetchAccountDexEvents", () => {
  it("maps the wallet's V4 PositionManager liquidity changes to mints and burns", async () => {
    const mappings = {
      allTokensIds: new Set([UP, SUSDS]),
      outcomeTokenToCollateral: new Map([[UP, SUSDS]]),
      tokenPairToMarketMapping: { [getTokensPairKey(SUSDS, UP)]: { id: MARKET, marketName: "Nvidia" } },
    } as unknown as MarketDataMapping;

    const { mints, burns } = await fetchAccountDexEvents(mappings, ACCOUNT, 8453, 0, 10_000);

    // Limit orders modify liquidity through the LimitOrderHook, which owns it: only the
    // PositionManager's changes belong to positions the portfolio credits to this wallet.
    expect(JSON.stringify(v4Where)).toContain(`"sender":"${BASE_POSITION_MANAGER}"`);
    expect(
      mints.map(({ type, liquidity, amount0, amount1, poolId, marketId }) => ({
        type,
        liquidity,
        amount0,
        amount1,
        poolId,
        marketId,
      })),
    ).toEqual([
      {
        type: "lp",
        liquidity: "600",
        amount0: "120000000000000000",
        amount1: "100000000000000000",
        poolId: POOL,
        marketId: MARKET,
      },
    ]);
    // A removal carries a negative delta; the P/L rolls burns back by a positive `liquidity`.
    expect(burns.map(({ type, liquidity, amount0, amount1 }) => ({ type, liquidity, amount0, amount1 }))).toEqual([
      { type: "lp-burn", liquidity: "200", amount0: "50000000000000000", amount1: "40000000000000000" },
    ]);
  });
});
