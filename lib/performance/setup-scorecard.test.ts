/**
 * setup-scorecard.test.ts — R and give-back on trades whose answer is known.
 */

import {
  buildScorecard,
  giveBackPts,
  parseStopFromDecision,
  recordByPlaybook,
  recordLine,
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

describe("buildScorecard", () => {
  const trades = [
    trade({}), // +2R, 8pts, 10d
    trade({ close: 92, peak: 104, outcome: "LOSS" }), // −1R, 12pts given back, loss
    trade({ setupId: null, analyst: "Secular Compounder", close: 130, peak: 140 }),
  ];
  const rows = buildScorecard(trades, [
    { setupId: "BASE_BREAKOUT", analyst: "PEAD Specialist", environment: "LIVE", proposals: 4, declined: 3 },
    { setupId: "MA_PULLBACK", analyst: "PEAD Specialist", environment: "LIVE", proposals: 2, declined: 2 },
  ]);

  it("groups by setup × analyst × environment", () => {
    const b = rows.find((r) => r.setupId === "BASE_BREAKOUT")!;
    expect(b).toMatchObject({
      setupName: "Base breakout",
      trades: 2,
      wins: 1,
      winRatePct: 50,
      avgR: 0.5,
      rTrades: 2,
      avgHoldDays: 10,
      avgGiveBackPts: 10,
      sellProposals: 4,
      sellDeclined: 3,
      declineRatePct: 75,
    });
  });

  it("counts a win from the position's outcome: a trimmed one that closed below its cost still won", () => {
    // Bought 20 at $100; trimmed 10 at $120 (+$200); the last 10 sold at $95 (−$50): +$150 on $2,000.
    expect(buildScorecard([trade({ close: 95, realizedPnl: 150, outcome: "WIN" })])[0].wins).toBe(1);
    expect(buildScorecard([trade({ close: 101, outcome: "BREAKEVEN" })])[0].wins).toBe(0);
  });

  it("files a thesis with no playbook under none, the one word (ER-150)", () => {
    expect(rows.find((r) => r.setupId == null)?.setupName).toBe("none");
  });

  it("keeps a setup that has sell proposals but no closed trade yet", () => {
    const p = rows.find((r) => r.setupId === "MA_PULLBACK")!;
    expect(p.trades).toBe(0);
    expect(p.declineRatePct).toBe(100);
    expect(p.avgR).toBeNull();
  });
});

describe("recordByPlaybook", () => {
  it("one line per playbook, in the words the playbook ends with", () => {
    expect(recordByPlaybook([trade({}), trade({ close: 92, peak: 104, outcome: "LOSS" })])).toEqual({
      BASE_BREAKOUT: "Our record: 2 closed, 1 won, on average +0.5 times the risk and 10 days held.",
    });
  });
  it("leaves out trades with no playbook named", () => {
    expect(recordByPlaybook([trade({ setupId: null })])).toEqual({});
  });
  it("says none won", () => {
    expect(recordLine({ trades: 3, wins: 0, avgR: -0.7, avgHoldDays: 8 })).toBe("Our record: 3 closed, none won, on average -0.7 times the risk and 8 days held.");
  });
});
