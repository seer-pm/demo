// @vitest-environment jsdom
import { probabilityRangeToTicks } from "@seer-pm/order-book/v4";
import { getSqrtRatioAtTick } from "@seer-pm/sdk/tick-math";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/Form/SwitchChainButtonWrapper", () => ({
  SwitchChainButtonWrapper: ({ children }: { children: unknown }) => children,
}));
vi.mock("@/components/Form/ApproveButton", () => ({ ApproveButton: () => null }));

const { AddLiquidityForm } = await import("./AddLiquidityForm");

const token = (symbol: string, address: string) => ({
  address: address as `0x${string}`,
  symbol,
  decimals: 18,
  balance: 10n ** 20n,
});

/** Token labels of the amount inputs the form asks for, at the given pool price. */
function depositSides(sqrtPriceX96: bigint) {
  const { container } = render(
    <AddLiquidityForm
      chainId={100}
      token0={token("OUT", "0x0000000000000000000000000000000000000001")}
      token1={token("sDAI", "0x0000000000000000000000000000000000000002")}
      outcomeIsToken0
      currentPrice={0.3}
      currentSqrtPriceX96={sqrtPriceX96}
      tickSpacing={60}
      isPoolInitialized
      onComputeDerivedAmount={(v) => v}
      onSubmit={async () => {}}
      closeModal={() => {}}
      poolLabel="Swapr pool"
    />,
  );
  const labels = Array.from(container.querySelectorAll("div.font-semibold")).map((d) => d.textContent);
  return labels.filter((l) => l === "OUT" || l === "sDAI");
}

// The form's default range is 0.01 to 0.99.
describe("required deposit sides at the range bounds", () => {
  afterEach(cleanup);
  const { tickLower, tickUpper } = probabilityRangeToTicks(0.01, 0.99, true, 60);

  it("price exactly on the lower bound takes token0 only", () => {
    expect(depositSides(getSqrtRatioAtTick(tickLower))).toEqual(["OUT"]);
  });
  it("price just above the lower bound takes both", () => {
    expect(depositSides(getSqrtRatioAtTick(tickLower) + 1n)).toEqual(["OUT", "sDAI"]);
  });
  it("price exactly on the upper bound takes token1 only", () => {
    expect(depositSides(getSqrtRatioAtTick(tickUpper))).toEqual(["sDAI"]);
  });
});
