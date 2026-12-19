import { base, gnosis, optimism } from "@/lib/chains";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchSUSDSPriceFromContract } from "./fetchSUSDSPriceFromContract";

const BASE_PSM3 = "0x1601843c5E9bC251A3272907010AFa41Fa18347E";
const reads: { chainId: number; address: string }[] = [];

vi.mock("./config", () => ({
  getPublicClientByChainId: (chainId: number) => ({
    readContract: async ({ address, functionName }: { address: string; functionName: string }) => {
      reads.push({ chainId, address });
      return functionName === "previewSwapExactIn" ? 1_120000000000000000n : address;
    },
  }),
}));

describe("fetchSUSDSPriceFromContract", () => {
  beforeEach(() => {
    reads.length = 0;
  });

  it.each([optimism.id, base.id])(
    "prices sUSDS on chain %i from Base, never from Optimism's drained PSM3",
    async (chainId) => {
      expect(await fetchSUSDSPriceFromContract(chainId)).toBe(1.12);
      expect(reads.length).toBeGreaterThan(0);
      for (const read of reads) expect(read).toEqual({ chainId: base.id, address: BASE_PSM3 });
    },
  );

  it("has no price for a chain without sUSDS", async () => {
    expect(await fetchSUSDSPriceFromContract(gnosis.id)).toBe(0);
    expect(reads).toEqual([]);
  });
});
