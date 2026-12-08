import { computePriceStructure, type DailyBar } from "./price-structure";
import { liveRsi, movePctOverSessions, toIndicatorSnapshot, volumeRatio } from "./indicator-snapshot";
import { screenRow, sessionsSinceHigh, strengthRanks } from "./screen-row";

/** n trading days from 2025-11-03, a steady climb with a wobble, the last day given. */
function series(n: number, f: (i: number) => number, lastDay?: Partial<DailyBar>): DailyBar[] {
  const out: DailyBar[] = [];
  const d = new Date("2025-11-03T12:00:00Z");
  for (let i = 0; i < n; i++) {
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
    const c = f(i);
    out.push({ date: d.toISOString().slice(0, 10), open: c * 0.995, high: c * 1.01, low: c * 0.985, close: c, volume: 1_000_000 + (i % 7) * 50_000 });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  if (lastDay) Object.assign(out[n - 1], lastDay);
  return out;
}

const spy = series(275, (i) => 500 + i * 0.5 + Math.sin(i / 5) * 3);
const stock = series(275, (i) => 50 + i * 0.3 + Math.sin(i / 3) * 2, { open: 140, close: 142, high: 143, low: 139, volume: 3_000_000 });
const today = stock[274].date;

describe("screenRow", () => {
  const row = screenRow(stock, spy, [], today)!;

  it("reads the day the way the close pass does: yesterday's snapshot, today's bar as the price", () => {
    const prevBars = stock.slice(0, -1);
    const prev = toIndicatorSnapshot(computePriceStructure({ bars: prevBars, spyBars: spy.slice(0, -1) })!, prevBars);
    expect(row.volumeRatio).toBeCloseTo(volumeRatio(prev, 3_000_000, undefined)!, 2);
    expect(row.move5dPct).toBeCloseTo(movePctOverSessions(prev, 142, 5)!, 2);
    expect(row.rsi14).toBeCloseTo(liveRsi(prev, 142, 14)!, 1);
    const prevClose = prevBars[prevBars.length - 1].close;
    expect(row.gapPct).toBeCloseTo(((140 - prevClose) / prevClose) * 100, 2);
    expect(row.changePct).toBeCloseTo(((142 - prevClose) / prevClose) * 100, 2);
  });

  it("reads the levels off the whole year, as tomorrow's snapshot holds them", () => {
    const s = computePriceStructure({ bars: stock, spyBars: spy })!;
    expect(row.asOf).toBe(today);
    expect(row.vsSma50).toBeCloseTo(((142 - s.sma.d50!.value) / s.sma.d50!.value) * 100, 2);
    expect(row.sma200Rising).toBe(s.sma.d200!.slope === "RISING");
    expect(row.strength3M).toBe(s.relativeStrength.vsSpy!.m3);
    expect(row.trend).toBe(s.verdict);
    expect(row.strength12M).not.toBeNull();
  });

  it("finds the last report with results, its report day, and the next date", () => {
    const reportDate = stock[270].date;
    const withReports = screenRow(
      stock,
      spy,
      [
        { reportDate, hour: "bmo", epsActual: 1.1, epsEstimate: 1.0, revenueActual: 105, revenueEstimate: 100 },
        { reportDate: "2027-02-20", hour: null, epsActual: null, epsEstimate: 1.2, revenueActual: null, revenueEstimate: 110 },
      ],
      today,
    )!;
    expect(withReports.lastReportDate).toBe(reportDate);
    expect(withReports.epsSurprisePct).toBeCloseTo(10, 1);
    expect(withReports.revenueSurprisePct).toBeCloseTo(5, 1);
    expect(withReports.reportSessionsAgo).toBe(4);
    expect(withReports.reportDayMovePct).not.toBeNull();
    expect(withReports.nextReportDate).toBe("2027-02-20");
  });

  it("reads the market's reaction to the report: the report day's move against the S&P, times its volume against normal", () => {
    const reportDate = stock[274].date;
    const r = screenRow(stock, spy, [{ reportDate, hour: "bmo", epsActual: 1.1, epsEstimate: 1.0, revenueActual: 105, revenueEstimate: 100 }], today)!;
    const pc = stock[273].close;
    const spyPct = ((spy[274].close - spy[273].close) / spy[273].close) * 100;
    const vsSp = ((142 - pc) / pc) * 100 - spyPct;
    expect(r.reportSessionsAgo).toBe(0);
    expect(r.reportDayVsSpPct).toBeCloseTo(vsSp, 1);
    expect(r.reportReaction).toBeCloseTo(vsSp * r.reportDayVolumeRatio!, 0);
    expect(screenRow(stock, spy, [], today)!.reportReaction).toBeNull();
  });

  it("is null with too little history", () => {
    expect(screenRow(stock.slice(0, 10), spy, [], today)).toBeNull();
  });
});

describe("sessionsSinceHigh", () => {
  it("counts sessions since the year's highest high, the latest when tied", () => {
    const bars = series(30, (i) => (i === 20 ? 200 : 100));
    expect(sessionsSinceHigh(bars)).toBe(9);
  });
});

describe("strengthRanks", () => {
  it("ranks 1–99 on twice the 3-month plus the 6- and 12-month, and leaves out a stock without a 3-month", () => {
    const ranks = strengthRanks([
      { ticker: "WEAK", strength3M: -20, strength6M: -10, strength12M: -5 },
      { ticker: "MID", strength3M: 0, strength6M: 0, strength12M: 0 },
      { ticker: "STRONG", strength3M: 30, strength6M: null, strength12M: null },
      { ticker: "NEW", strength3M: null, strength6M: null, strength12M: null },
    ]);
    expect(ranks.get("WEAK")).toBe(1);
    expect(ranks.get("MID")).toBe(50);
    expect(ranks.get("STRONG")).toBe(99);
    expect(ranks.has("NEW")).toBe(false);
  });
});
