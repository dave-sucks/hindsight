/**
 * The account's periods, one function for the dashboard header and the
 * portfolio snapshot (periods.ts). Made-up amounts.
 */
import { accountCurves, curvesFor, inPeriod, periodChange, type AccountCurves } from "./periods";

const NOW = Date.parse("2026-11-12T01:00:00.000Z"); // 8 PM ET, Nov 11
const pts = (rows: [string, number][]) => rows.map(([date, value]) => ({ date, value }));

describe("the points a period covers", () => {
  it("reads a bare date at noon in New York, so the browser and the server cut the same day", () => {
    // A month back from 8 PM ET Nov 11 is the evening of Oct 12: Oct 12's noon is out, Oct 13's in, wherever the code runs.
    const daily = pts([["2026-10-12", 1], ["2026-10-13", 2], ["2026-11-11", 3]]);
    expect(inPeriod(daily, "1M", NOW).map((p) => p.date)).toEqual(["2026-10-13", "2026-11-11"]);
  });

  it("1D runs from the previous session's close, not the last 24 hours", () => {
    const intraday = pts([["2026-11-09T21:00:00.000Z", 1], ["2026-11-10T21:00:00.000Z", 2], ["2026-11-11T15:00:00.000Z", 3], ["2026-11-11T21:00:00.000Z", 4]]);
    expect(inPeriod(intraday, "1D", NOW).map((p) => p.value)).toEqual([2, 3, 4]);
  });

  it("a curve with one point or none in the period keeps its last two", () => {
    expect(inPeriod(pts([["2026-01-02", 1], ["2026-03-02", 2], ["2026-11-11", 3]]), "1W", NOW).map((p) => p.value)).toEqual([2, 3]);
  });
});

describe("which curves a period reads", () => {
  const c: AccountCurves = { equity: pts([["2026-11-10", 1]]), pnl: pts([["2026-11-10", 2]]), intradayEquity: pts([["2026-11-10T21:00:00.000Z", 3]]), intradayPnl: [] };

  it("1D and 1W the 15-minute ones when there are any, longer periods the daily ones; a P&L curve that's missing is the value curve", () => {
    expect(curvesFor("1W", c)).toEqual({ equity: c.intradayEquity, pnl: c.pnl });
    expect(curvesFor("1M", c)).toEqual({ equity: c.equity, pnl: c.pnl });
    expect(curvesFor("1M", { ...c, pnl: [] }).pnl).toBe(c.equity);
  });
});

describe("what the account made over a period", () => {
  // $50,000 put in on Jan 2, $10,000 more on Nov 2.
  const curves = accountCurves(
    {
      daily: [
        { date: "2026-01-02", equity: 50_000 },
        { date: "2026-10-20", equity: 52_000 },
        { date: "2026-11-02", equity: 63_000 },
        { date: "2026-11-11", equity: 61_000 },
      ],
      intraday: [],
      funding: [
        { date: "2026-01-02", amount: 50_000 },
        { date: "2026-11-02", amount: 10_000 },
      ],
    },
    { value: 61_500 },
  );
  const account = { totalPnl: 61_500 - 60_000, netContributed: 60_000 };

  it("ends at the snapshot's value and leaves the deposit out: the month is $52,000 − $50,000 put in to $61,500 − $60,000", () => {
    const month = periodChange("1M", curves, account, NOW);
    expect(month).toEqual({ dollars: -500, pct: (-500 / 52_000) * 100, from: "2026-10-20", sinceStart: false, wholeAccount: false });
  });

  it("a period that reaches the first day, and Max, are the whole account against the money put in", () => {
    for (const p of ["1Y", "Max"] as const) expect(periodChange(p, curves, account, NOW)).toMatchObject({ dollars: 1_500, pct: 2.5, sinceStart: true, wholeAccount: true });
  });

  it("a deposit made before the week began but in the account's value inside it is no gain: the week made $500", () => {
    // $10,000 sent Thu Dec 3, in the value Fri Dec 4; read Thu Dec 10, 10 AM ET. The 15-minute curve starts Dec 3.
    const c = accountCurves({
      daily: [{ date: "2026-11-02", equity: 50_000 }, { date: "2026-12-03", equity: 50_000 }, { date: "2026-12-04", equity: 60_000 }, { date: "2026-12-09", equity: 60_500 }],
      intraday: [{ date: "2026-12-03T15:30:00.000Z", equity: 50_000 }, { date: "2026-12-04T15:00:00.000Z", equity: 60_000 }, { date: "2026-12-10T15:00:00.000Z", equity: 60_500 }],
      funding: [{ date: "2026-11-02", amount: 50_000 }, { date: "2026-12-03", amount: 10_000 }],
    });
    expect(periodChange("1W", c, { totalPnl: 500, netContributed: 60_000 }, Date.parse("2026-12-10T15:00:00.000Z")).dollars).toBe(500);
  });
});
