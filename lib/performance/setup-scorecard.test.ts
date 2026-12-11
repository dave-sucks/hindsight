/**
 * R, give-back and each playbook's record on trades whose answer is known.
 */

import {
  giveBackPts,
  parseStopFromDecision,
  recordByPlaybook,
  recordLine,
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

describe("recordByPlaybook", () => {
  it("one line per playbook, in the words the playbook ends with", () => {
    expect(recordByPlaybook([trade({}), trade({ close: 92, peak: 104, outcome: "LOSS" })])).toEqual({
      BASE_BREAKOUT: "Our record: 2 closed, 1 won, on average +0.5 times the risk and 10 days held.",
    });
  });
  it("counts a win from the position's outcome: a trimmed one that closed below its cost still won", () => {
    // Bought 20 at $100; trimmed 10 at $120 (+$200); the last 10 sold at $95 (−$50): +$150 on $2,000.
    expect(recordByPlaybook([trade({ close: 95, realizedPnl: 150, outcome: "WIN" })]).BASE_BREAKOUT).toContain("1 won");
    expect(recordByPlaybook([trade({ close: 101, outcome: "BREAKEVEN" })]).BASE_BREAKOUT).toContain("none won");
  });
  it("leaves out trades with no playbook named", () => {
    expect(recordByPlaybook([trade({ setupId: null })])).toEqual({});
  });
  it("names a trade with no playbook none, the one word", () => {
    expect(setupName(null)).toBe("none");
  });
  it("says none won", () => {
    expect(recordLine({ trades: 3, wins: 0, avgR: -0.7, avgHoldDays: 8 })).toBe("Our record: 3 closed, none won, on average -0.7 times the risk and 8 days held.");
  });
});
