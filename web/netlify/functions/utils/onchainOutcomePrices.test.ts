import { createPublicClient, custom, encodeFunctionResult, multicall3Abi } from "viem";
import { base, gnosis } from "viem/chains";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentOutcomePrices } from "./onchainOutcomePrices";

const { fetchPools, fetchV4Pools, getPublicClientByChainId, multicall } = vi.hoisted(() => ({
  fetchPools: vi.fn(),
  fetchV4Pools: vi.fn(),
  getPublicClientByChainId: vi.fn(),
  multicall: vi.fn(),
}));
vi.mock("viem/actions", async (original) => ({ ...(await original<object>()), multicall }));
vi.mock("./config", async (original) => ({ ...(await original<object>()), getPublicClientByChainId }));
vi.mock("./fetchPools", async (original) => ({ ...(await original<object>()), fetchPools, fetchV4Pools }));

const OUTCOME = "0x0000000000000000000000000000000000000001";
const COLLATERAL = "0x0000000000000000000000000000000000000002";
const V3_POOL = "0x00000000000000000000000000000000000000a3";
const V4_POOL = `0x${"a4".repeat(32)}`;

const pool = (id: string, liquidity: string, volumeToken0 = "0") => ({
  id,
  liquidity,
  volumeToken0,
  token0: { id: OUTCOME },
  token1: { id: COLLATERAL },
});

/** sqrtPriceX96 on chain: a price of 0.25 in the V3 pool and 0.0625 in the V4 pool. */
const readOnChain = (_: unknown, { contracts }: { contracts: { address: string; args?: string[] }[] }) =>
  contracts.map(({ address, args }) => {
    if (args?.[0] === V4_POOL) return { status: "success", result: [2n ** 94n] };
    if (address === V3_POOL) return { status: "success", result: [2n ** 95n] };
    throw new Error(`unexpected read of ${address}`);
  });

const currentPrice = async () =>
  (await getCurrentOutcomePrices([{ tokenId: OUTCOME, collateralToken: COLLATERAL }], base.id))[OUTCOME];

describe("getCurrentOutcomePrices", () => {
  beforeEach(() => {
    multicall.mockImplementation(async (...args: Parameters<typeof readOnChain>) => readOnChain(...args));
  });

  it.each([
    ["the V4 pool of a pair without V3", [], [pool(V4_POOL, "5")], 0.0625],
    ["the V4 pool when it is deeper", [pool(V3_POOL, "4")], [pool(V4_POOL, "5")], 0.0625],
    ["the V3 pool when it is deeper", [pool(V3_POOL, "6")], [pool(V4_POOL, "5")], 0.25],
    ["the V3 pool when both are equally deep", [pool(V3_POOL, "5")], [pool(V4_POOL, "5")], 0.25],
    ["the last trade of a V4 pool left without liquidity", [], [pool(V4_POOL, "0", "1.5")], 0.0625],
    ["no V4 pool that was only initialized", [], [pool(V4_POOL, "0")], 0],
  ])("reads %s", async (_, v3Pools, v4Pools, expected) => {
    fetchPools.mockResolvedValue(v3Pools);
    fetchV4Pools.mockResolvedValue(v4Pools);

    expect(await currentPrice()).toBe(expected);
  });

  // Through viem's own multicall, because how it reports a failed request is what tells the two apart.
  describe("when a pool cannot be read", () => {
    const zeroData = encodeFunctionResult({
      abi: multicall3Abi,
      functionName: "aggregate3",
      result: [{ success: true, returnData: "0x" }],
    });
    const rpc = {
      "no contract": async () => zeroData,
      "network error": async () => {
        throw new Error("rpc down");
      },
      // viem turns this code into the same error class as a revert.
      "internal RPC error": async () => {
        throw Object.assign(new Error("rpc down"), { code: -32603 });
      },
    };

    beforeEach(async () => {
      const actions = await vi.importActual<typeof import("viem/actions")>("viem/actions");
      multicall.mockImplementation(actions.multicall);
      fetchPools.mockResolvedValue([pool(V3_POOL, "5")]);
      fetchV4Pools.mockResolvedValue([]);
    });

    const priceWith = (chain: typeof base | typeof gnosis, failure: keyof typeof rpc) => {
      getPublicClientByChainId.mockReturnValue(
        createPublicClient({ chain, transport: custom({ request: rpc[failure] }, { retryCount: 0 }) }),
      );
      return getCurrentOutcomePrices([{ tokenId: OUTCOME, collateralToken: COLLATERAL }], chain.id);
    };

    it("prices an Algebra pool that was never deployed at 0", async () => {
      expect(await priceWith(gnosis, "no contract")).toEqual({ [OUTCOME]: 0 });
    });

    it.each([
      ["Algebra", "network error", gnosis],
      ["Algebra", "internal RPC error", gnosis],
      ["Uniswap", "network error", base],
      ["Uniswap", "no contract", base],
    ] as const)("fails on %s after: %s", async (_, failure, chain) => {
      await expect(priceWith(chain, failure)).rejects.toThrow(
        `Could not read the current pool prices on chain ${chain.id}`,
      );
    });
  });
});
