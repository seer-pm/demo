import { describe, expect, it } from "vitest";
import { parseOutcomeParam } from "./outcome-param";

describe("parseOutcomeParam", () => {
  it("reads an index inside the outcome list", () => {
    expect(parseOutcomeParam("0", 3)).toBe(0);
    expect(parseOutcomeParam("2", 3)).toBe(2);
  });

  it("ignores a missing, wrong or out-of-range value", () => {
    for (const value of [null, "", " ", "3", "99", "-1", "1.5", "1e0", "0x1", " 1", "Yes", "NaN"]) {
      expect(parseOutcomeParam(value, 3)).toBeUndefined();
    }
    expect(parseOutcomeParam("0", 0)).toBeUndefined();
  });
});
