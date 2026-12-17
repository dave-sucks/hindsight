/**
 * R and give-back on trades whose answer is known.
 */

import {
  giveBackPts,
  parseStopFromDecision,
  setupName,
  tradeR,
  type ClosedTrade,
} from "./setup-scorecard";

const d = (s: string) => new Date(`${s}T15:00:00Z`);
const trade = (over: Partial<ClosedTrade>): ClosedTrade => ({
  setupId: "BASE_BREAKOUT",
  analyst: "PEAD Specialist",
  environment: "LIVE",
  direction: "LONG",
  entry: 100,
  initialStop: 92,
  close: 116,
  peak: 124,
  outcome: "WIN",
  openedAt: d("2026-08-01"),
  closedAt: d("2026-08-11"),
  ...over,
});

describe("tradeR", () => {
  it("is the gain in units of the risk taken at entry", () => {
    // Risked $8, made $16 → +2R.
    expect(tradeR(trade({}))).toBe(2);
    // Stopped out at the stop → −1R.
    expect(tradeR(trade({ close: 92 }))).toBe(-1);
  });
  it("measures a short from a stop above entry", () => {
    expect(tradeR(trade({ direction: "SHORT", entry: 100, initialStop: 105, close: 90 }))).toBe(2);
  });
  it("is null with no entry stop, or one on the wrong side", () => {
    expect(tradeR(trade({ initialStop: null }))).toBeNull();
    expect(tradeR(trade({ initialStop: 101 }))).toBeNull();
  });
});

describe("giveBackPts", () => {
  it("is the peak gain minus the gain at the sale, in points", () => {
    // Peak +24%, sold +16% → 8 points given back.
    expect(giveBackPts(trade({}))).toBe(8);
  });
  it("never negative; null with no peak", () => {
    expect(giveBackPts(trade({ peak: 110 }))).toBe(0);
    expect(giveBackPts(trade({ peak: null }))).toBeNull();
  });
});

describe("parseStopFromDecision", () => {
  it("reads the entry stop off an INITIATE decision", () => {
    expect(parseStopFromDecision("LONG 12 shares — submitting market order (target $95.00, stop $74.00)")).toBe(74);
    expect(parseStopFromDecision("LONG 5 shares — submitting market order (target $1,150.00, stop $1,020.50)")).toBe(1020.5);
    expect(parseStopFromDecision("no stop here")).toBeNull();
    expect(parseStopFromDecision(null)).toBeNull();
  });
});

describe("setupName", () => {
  it("names a trade with no playbook none, the one word", () => {
    expect(setupName(null)).toBe("none");
  });
});
