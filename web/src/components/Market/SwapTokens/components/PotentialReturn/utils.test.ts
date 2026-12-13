import { REALITY_TEMPLATE_UINT } from "@seer-pm/sdk";
import type { Market, Token } from "@seer-pm/sdk";
import { parseEther, zeroAddress } from "viem";
import { describe, expect, it } from "vitest";
import { getDefaultInput, getReturnPerToken } from "./utils";

const DOWN = "0x00000000000000000000000000000000000000aa";
const UP = "0x00000000000000000000000000000000000000bb";

// Bounds stored in wei, as markets created with decimal bounds are: 0.1 to 120 gwei
const market = {
  id: zeroAddress,
  type: "Generic",
  outcomes: ["DOWN", "UP", "Invalid"],
  wrappedTokens: [DOWN, UP, "0x00000000000000000000000000000000000000cc"],
  parentMarket: { id: zeroAddress },
  templateId: BigInt(REALITY_TEMPLATE_UINT),
  questions: [{}],
  lowerBound: parseEther("0.1"),
  upperBound: parseEther("120"),
} as unknown as Market;

const token = (address: `0x${string}`) => ({ address }) as Token;

describe("potential return calculator defaults", () => {
  it("starts a scalar market at the bound the outcome pays out on, in the market's units", () => {
    const down = getDefaultInput(market, token(DOWN), "DOWN", []);
    const up = getDefaultInput(market, token(UP), "UP", []);

    expect(down.scalar).toBe(0.1);
    expect(up.scalar).toBe(120);
    // At its own bound each token redeems in full
    expect(getReturnPerToken(market, token(DOWN), "DOWN", down)).toBe(1);
    expect(getReturnPerToken(market, token(UP), "UP", up)).toBe(1);
  });
});
