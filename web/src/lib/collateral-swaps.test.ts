import { TOKENS_BY_CHAIN } from "@seer-pm/sdk";
import { base, optimism } from "viem/chains";
import { describe, expect, it } from "vitest";
import { isCollateralSwapOffered } from "./collateral-swaps";

describe("isCollateralSwapOffered", () => {
  it("hides USDC and USDS on Optimism but keeps sUSDS", () => {
    expect(isCollateralSwapOffered(optimism.id, TOKENS_BY_CHAIN[optimism.id].USDC)).toBe(false);
    expect(isCollateralSwapOffered(optimism.id, TOKENS_BY_CHAIN[optimism.id].USDS)).toBe(false);
    expect(isCollateralSwapOffered(optimism.id, TOKENS_BY_CHAIN[optimism.id].sUSDS)).toBe(true);
  });

  it("keeps USDC and USDS on Base", () => {
    expect(isCollateralSwapOffered(base.id, TOKENS_BY_CHAIN[base.id].USDC)).toBe(true);
    expect(isCollateralSwapOffered(base.id, TOKENS_BY_CHAIN[base.id].USDS)).toBe(true);
  });
});
