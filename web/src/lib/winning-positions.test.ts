import { type Market, getWinningPositions } from "@seer-pm/sdk";
import { type Client, createClient, custom, encodeAbiParameters, zeroAddress } from "viem";
import { gnosis } from "viem/chains";
import { describe, expect, it } from "vitest";

const ONE = 10n ** 18n;
const PARENT = "0x00000000000000000000000000000000000000bb";

const client = createClient({
  chain: gnosis,
  transport: custom({ request: async () => encodeAbiParameters([{ type: "bool[]" }], [[true, false, false]]) }),
}) as Client;

const positions = ["YES", "NO", "INVALID"].map((symbol) => ({
  tokenId: zeroAddress,
  balance: 5n * ONE,
  symbol,
  decimals: 18,
}));

const redeemable = async (parentMarket: Partial<Market["parentMarket"]>) => {
  const market = {
    id: "0x00000000000000000000000000000000000000aa",
    type: "Generic",
    chainId: gnosis.id,
    conditionId: `0x${"1".repeat(64)}`,
    payoutReported: true,
    payoutNumerators: [1n, 0n, 0n],
    parentOutcome: 0n,
    parentMarket: { payoutReported: false, payoutNumerators: [], ...parentMarket },
  } as unknown as Market;
  const { winningPositions } = await getWinningPositions({ client, market, positions });
  return winningPositions.map((position) => position.symbol);
};

describe("getWinningPositions of a resolved market", () => {
  it("redeems a child market into the parent's token while the parent has no answer", async () => {
    expect(await redeemable({ id: PARENT })).toEqual(["YES"]);
  });

  it("has nothing to redeem once the parent answered otherwise", async () => {
    expect(await redeemable({ id: PARENT, payoutReported: true, payoutNumerators: [0n, 1n] })).toEqual([]);
  });

  it("redeems the winning outcome of a market without a parent", async () => {
    expect(await redeemable({ id: zeroAddress })).toEqual(["YES"]);
  });
});
