/**
 * screens.test.ts — the deterministic candidate screens (DAV-255),
 * replayed from real charts and calendar rows:
 *
 *   HPE 2026-09-15 chart: uptrend, +12.5 pts vs SPY over 3M, 2.8% above
 *     the rising 20-day, 1.33× volume — a pullback candidate.
 */
import { screenPead, screenPullback, screenEpisodicPivot, screenBaseBreakout, runScreen, reactionDay, screenSecondChance, type ScreenInput } from "./screens";
import { computePriceStructure, type DailyBar, type PriceStructure } from "@/lib/market-data/price-structure";
import type { EarningsReport } from "@/lib/agent/triggers/earnings";

const ma = (value: number, slope: "RISING" | "FALLING" | "FLAT", pctFromPrice: number) => ({ value, slope, pctFromPrice });

/** HPE's chart as the writer saw it on 2026-09-15 (260 sessions through 09-14). */
const HPE: PriceStructure = {
  asOf: "2026-09-14",
  bars: 260,
  price: 55.99,
  priceIsLive: true,
  lastClose: 55.41,
  sma: { d20: ma(54.48, "RISING", 2.8), d50: ma(51.39, "RISING", 8.9), d150: ma(37.94, "RISING", 47.6), d200: ma(34.18, "RISING", 63.8) },
  ema: { d10: 55.88, d21: 54.64 },
  rsi14: 52.1,
  atr14: { dollars: 3.75, pct: 6.7 },
  adr20Pct: 5.8,
  range: { high20: 62.15, low20: 45.7, high52w: 64.25, low52w: 19.84, pctBelow52wHigh: 12.9, pctAbove52wLow: 182.2 },
  swings: { lastHigh: { price: 55.78, date: "2026-08-27" }, lastLow: { price: 45.7, date: "2026-09-03" } },
  base: null,
  volume: { lastVsAvg20: 1.33, avg20: 24_417_299, avgDollarVolume50: 1.05e9, upDownRatio20: 1.13 },
  gaps: [
    { date: "2026-09-14", direction: "DOWN", pct: -10.4, volumeRatio: 1.3, low: 55.16, mid: 56.18, high: 57.2 },
    { date: "2026-09-03", direction: "DOWN", pct: -8.2, volumeRatio: 4.0, low: 45.7, mid: 50.29, high: 54.88 },
  ],
  relativeStrength: { vsSpy: { m1: -5.2, m3: 12.5, m6: 141.9 }, vsSector: { etf: "XLK", m1: -4.0, m3: 15.3, m6: 122.1 } },
  fib: null,
  trendTemplate: { passed: 8, of: 8, failing: [] },
  verdict: "UPTREND",
  suggested: { trendStrength: null, relativeStrength: null },
} as unknown as PriceStructure;

/**
 * The earnings screens on real reports and real bars (fixture: Alpaca SIP
 * daily bars through 2026-11-23 and the Finnhub calendar rows). `upTo` cuts
 * the bars where a run that evening, after the close, would have stopped:
 * getDailyBars leaves out a session until it finishes.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const FIX = require("./__fixtures__/reports-2026-11.json") as {
  bars: Record<string, DailyBar[]>;
  reports: Record<string, { date: string; hour: string; epsEstimate: number | null; epsActual: number | null; revenueEstimate: number | null; revenueActual: number | null }>;
};
const report = (t: string): EarningsReport => {
  const r = FIX.reports[t];
  return {
    symbol: t, reportDate: r.date, hour: r.hour, epsActual: r.epsActual, epsEstimate: r.epsEstimate,
    surprisePct: r.epsActual != null && r.epsEstimate ? ((r.epsActual - r.epsEstimate) / Math.abs(r.epsEstimate)) * 100 : null,
    revenueActual: r.revenueActual, revenueEstimate: r.revenueEstimate, quarter: null, year: null,
  };
};
const upTo = (t: string, last: string) => FIX.bars[t].filter((b) => b.date <= last);
const input = (t: string, last: string, rep: EarningsReport = report(t)): ScreenInput => {
  const bars = upTo(t, last);
  const spyBars = upTo("SPY", last);
  return { ticker: t, report: rep, bars, spyBars, structure: computePriceStructure({ bars, price: null, spyBars }) };
};

describe("screenPead — the reaction read from a finished trading day", () => {
  it("TGT 2026-11-18 (before the open): opened +0.9%, closed +4.0% on 3.1× volume — passes, read from the close", () => {
    const r = screenPead([input("TGT", "2026-11-18")]);
    expect(r.rejected).toEqual([]);
    expect(r.passed[0].screenRow).toMatch(/^reported 2026-11-18 before the open; EPS \+26\.\d% vs the street; revenue \+0\.9%; reaction 2026-11-18: \+4\.0% \(S&P [+-]\d\.\d%\) on \d\.\d× volume, closed \d+% up its range/);
    expect(r.passed[0].screenRow).toContain("day 1 of 3");
  });
  it("TGT during the reaction day: the session hasn't finished, so it is listed, not passed", () => {
    const r = screenPead([input("TGT", "2026-11-17")]);
    expect(r.passed).toEqual([]);
    expect(r.rejected[0].reason).toBe("reported 2026-11-18 before the open: its reaction day hasn't finished, so look again after the close");
  });
  it("KEYS on Finnhub's estimate ($3.44) beat by 4.99%: under the bar", () => {
    expect(screenPead([input("KEYS", "2026-11-20")]).rejected[0].reason).toBe("EPS surprise +5.0% is under the 5% bar");
  });
  // The street number the Writer cited was $3.37 (+7.1%): on that, the reaction decides.
  const KEYS_ON_337 = { ...report("KEYS"), epsEstimate: 3.37, surprisePct: 7.1 };
  it("KEYS 2026-11-19 (after the close): the reaction day closed −7.1% on 2.3× volume — a beat the market sold", () => {
    const r = screenPead([input("KEYS", "2026-11-20", KEYS_ON_337)]);
    expect(r.passed).toEqual([]);
    expect(r.rejected[0].reason).toMatch(/^a beat the market sold: closed -7\.\d% on 2026-11-20 on 2\.\d× volume$/);
  });
  it("IVVD under $1: never a candidate however big the beat", () => {
    expect(screenPead([input("IVVD", "2026-11-18")]).rejected[0].reason).toMatch(/^price \$0\.\d\d is under \$5$/);
  });
  it("an estimate too close to zero is no surprise at all", () => {
    const rep = { ...report("TGT"), epsEstimate: 0.01, epsActual: 0.14, surprisePct: 1300 };
    expect(screenPead([input("TGT", "2026-11-18", rep)]).rejected[0].reason).toBe("the EPS estimate was $0.01, too close to zero to measure a surprise against");
  });
  it("no revenue estimate reads as 'revenue: no estimate', never NaN", () => {
    const rep = { ...report("TGT"), revenueEstimate: 0 };
    expect(screenPead([input("TGT", "2026-11-18", rep)]).passed[0].screenRow).toContain("revenue: no estimate");
  });
  it("past day 3 the drift entry is gone", () => {
    expect(screenPead([input("TGT", "2026-11-23")]).rejected[0].reason).toBe("reacted on 2026-11-18, 3 sessions ago — the drift entry is days 1–3");
  });
});

describe("reactionDay", () => {
  it("a report after the close is answered by the next session; one before the open, the same day", () => {
    expect(reactionDay(upTo("KEYS", "2026-11-23"), report("KEYS"))?.date).toBe("2026-11-20");
    expect(reactionDay(upTo("TGT", "2026-11-23"), report("TGT"))?.date).toBe("2026-11-18");
    expect(reactionDay(upTo("KEYS", "2026-11-19"), report("KEYS"))).toBeNull();
  });
});

describe("screenSecondChance", () => {
  const KEYS_ON_337 = { ...report("KEYS"), epsEstimate: 3.37, surprisePct: 7.1 };
  it("a report the market sold never becomes a pullback candidate", () => {
    const r = screenSecondChance([input("KEYS", "2026-11-23", KEYS_ON_337)]);
    expect(r.passed).toEqual([]);
    expect(r.rejected[0].reason).toMatch(/^a beat the market sold/);
  });
  it("inside its first three days it is the PEAD screen's stock, not a pullback", () => {
    expect(screenSecondChance([input("TGT", "2026-11-19")]).rejected[0].reason).toBe("still inside the drift entry (day 2): that is the PEAD screen's stock");
  });
});

describe("screenPullback", () => {
  it("HPE 09-15: 2.8% above the rising 20-day in an uptrend beating SPY — a candidate, with the numbers", () => {
    const r = screenPullback([{ ticker: "HPE", structure: HPE }]);
    expect(r.passed).toHaveLength(1);
    expect(r.passed[0].screenRow).toBe(
      "+2.8% from the rising 20-day $54.48; Trend Template 8/8; vs SPY 3M +12.5%; last session 1.33× volume; price $55.99; ATR $3.75",
    );
  });
  it("a downtrend or a laggard is out, with the reason", () => {
    expect(screenPullback([{ ticker: "X", structure: { ...HPE, verdict: "DOWNTREND" } as PriceStructure }]).rejected[0].reason).toBe("not in an uptrend (DOWNTREND)");
    expect(
      screenPullback([{ ticker: "X", structure: { ...HPE, relativeStrength: { vsSpy: { m1: 0, m3: -4, m6: 0 }, vsSector: null } } as PriceStructure }]).rejected[0].reason,
    ).toBe("lagging SPY over 3 months (-4.0%)");
  });
});

describe("screenEpisodicPivot and screenBaseBreakout", () => {
  it("HPE has no gap up: not an episodic pivot; and no base: not a breakout", () => {
    expect(screenEpisodicPivot([{ ticker: "HPE", structure: HPE }]).rejected[0].reason).toBe("no gap up in the last 10 sessions");
    expect(screenBaseBreakout([{ ticker: "HPE", structure: HPE }]).rejected[0].reason).toContain("no base");
  });
  it("a tight base under its pivot passes with the distance to the pivot", () => {
    const based = { ...HPE, price: 60, base: { lengthBars: 24, startDate: "2026-08-10", endDate: "2026-09-12", pivot: 62.15, low: 54, depthPct: 13.1, lastContractionPct: 4.2, brokenOut: false } } as PriceStructure;
    const r = runScreen("BASE_BREAKOUT", [{ ticker: "HPE", structure: based }]);
    expect(r.passed[0].screenRow).toContain("pivot $62.15 (+3.6% away)");
  });
  it("no chart is a named rejection, never a crash", () => {
    expect(runScreen("MA_PULLBACK", [{ ticker: "ZZZZ", structure: null }]).rejected[0].reason).toBe("no chart");
  });
});
