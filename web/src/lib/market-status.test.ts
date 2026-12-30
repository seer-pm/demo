import { ANSWERED_TOO_SOON, INVALID_RESULT, type Market, MarketStatus, getMarketStatus } from "@seer-pm/sdk";
import { describe, expect, it } from "vitest";

const now = Math.floor(Date.now() / 1000);

function question(bestAnswer: string, finalizeTs = now - 60) {
  return {
    opening_ts: now - 3600,
    finalize_ts: finalizeTs,
    is_pending_arbitration: false,
    best_answer: bestAnswer,
  };
}

function status(questions: ReturnType<typeof question>[], payoutReported = false) {
  return getMarketStatus({ questions, payoutReported } as unknown as Market);
}

describe("getMarketStatus with finalized questions", () => {
  it("is open while any question was answered too soon", () => {
    expect(status([question(ANSWERED_TOO_SOON)])).toBe(MarketStatus.OPEN);
    expect(status([question("0x01"), question(ANSWERED_TOO_SOON)])).toBe(MarketStatus.OPEN);
  });

  it("is pending execution when every answer can be reported, including invalid", () => {
    expect(status([question("0x01"), question(INVALID_RESULT)])).toBe(MarketStatus.PENDING_EXECUTION);
  });

  it("waits for the correction period of the remaining questions", () => {
    expect(status([question(ANSWERED_TOO_SOON), question("0x01", now + 3600)])).toBe(MarketStatus.ANSWER_NOT_FINAL);
  });
});
