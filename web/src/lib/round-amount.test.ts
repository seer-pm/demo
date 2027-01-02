import { describe, expect, it } from "vitest";
import { roundAmount } from "./utils";

describe("roundAmount", () => {
  it.each([
    ["5.859022865902", "5.859", "5.8591"],
    ["219.381274", "219.3812", "219.3813"],
    ["9999.99995", "9999.9999", "10000"],
    ["12345.678912", "12345.67", "12345.68"],
    ["0.0123456", "0.01234", "0.01235"],
    ["0.99996", "0.9999", "1"],
    ["1.23456e-7", "0.0000001234", "0.0000001235"],
    // Already short: no direction may move it
    ["1.0001", "1.0001", "1.0001"],
    ["0.07", "0.07", "0.07"],
    ["100", "100", "100"],
    ["", "", ""],
  ])("rounds %s to %s received and %s paid", (amount, received, paid) => {
    expect(roundAmount(amount, "down")).toBe(received);
    expect(roundAmount(amount, "up")).toBe(paid);
  });
});
