/**
 * The report day (expert review 1.6): the drift's buy line, floor and watch
 * end are the numbers of the first session that traded a report, gap or no
 * gap, once it has closed. Replayed on PANW and KEYS in Nov 2026, Alpaca's
 * bars (./__fixtures__/report-day-2026-11.json).
 *
 * PANW reported Nov 18 after the close: its report day is Nov 19 (open +4.7%,
 * close +6.4% against the S&P's −2.0%, 2.8× volume; low $350.52, middle
 * $360.26). KEYS reported Nov 19 after the close and opened +0.2% on Nov 20,
 * so the chart's gap line has nothing for it; on Nov 23 the S&P opened +5%
 * and KEYS +8.6%, a market day, not its report.
 */
import fixture from "./__fixtures__/report-day-2026-11.json";
import { computePriceStructure, reportDayOf, REPORT_DAY_LOOKBACK, type DailyBar } from "./price-structure";
import { fillValue, noNumberWhy } from "@/lib/agent/knowledge/playbooks";
import { priceExpectation } from "@/lib/agent/expectation";
import { getSetup } from "@/lib/agent/knowledge/setups";
import { lastReportLine } from "@/lib/agent/last-report";

type Raw = [string, number, number, number, number, number];
const bars = (name: "PANW" | "SPY" | "KEYS", through = "2026-11-25"): DailyBar[] =>
  (fixture[name] as Raw[]).filter(([d]) => d <= through).map(([date, open, high, low, close, volume]) => ({ date, open, high, low, close, volume }) as DailyBar);

describe("the report day: the first session that traded the report, once it closed", () => {
  it("PANW, after the close on Nov 18: Nov 19, with its move against the S&P's and its volume", () => {
    const d = reportDayOf(bars("PANW"), { date: "2026-11-18", hour: "amc" }, bars("SPY"))!;
    expect(d).toMatchObject({ reportDate: "2026-11-18", hour: "amc", date: "2026-11-19", pct: 6.42, openPct: 4.67, spyPct: -1.96, low: 350.52, high: 370, sessionsAgo: 4 });
    expect(d.mid).toBeCloseTo(360.26, 2);
    expect(d.volumeRatio).toBeGreaterThan(2);
  });

  it("before the open, the report's own date", () => {
    expect(reportDayOf(bars("PANW"), { date: "2026-11-19", hour: "bmo" })?.date).toBe("2026-11-19");
  });

  it("the hour not said: whichever of the date and the next session traded heavier against its normal", () => {
    // PANW: Nov 18 closed +9.9% on 2.7× its volume, Nov 19 (its real report day) traded heavier.
    expect(reportDayOf(bars("PANW"), { date: "2026-11-18", hour: null })?.date).toBe("2026-11-19");
    expect(reportDayOf(bars("KEYS"), { date: "2026-11-19", hour: "" })?.date).toBe("2026-11-20");
  });

  it("not yet: a report after the close whose next session hasn't closed has no report day", () => {
    expect(reportDayOf(bars("PANW", "2026-11-18"), { date: "2026-11-18", hour: "amc" })).toBeNull();
  });

  it(`past ${REPORT_DAY_LOOKBACK} sessions it is off the chart`, () => {
    expect(reportDayOf(bars("PANW"), { date: "2026-11-06", hour: "amc" })).toBeNull();
  });

  it("KEYS: the report day is Nov 20 with no gap at the open, and the Nov 23 market gap doesn't replace it", () => {
    const chart = computePriceStructure({ bars: bars("KEYS"), spyBars: bars("SPY"), report: { date: "2026-11-19", hour: "amc" } })!;
    expect(chart.reportDay).toMatchObject({ date: "2026-11-20", pct: -7.07, spyPct: -3.64, low: 260.41 });
    expect(chart.gaps.find((g) => g.direction === "UP")?.date).toBe("2026-11-23");
    const at = { chart, buy: null, sale: null };
    expect(fillValue("{reportDayLow}", at)).toBe(260.41);
    expect(fillValue("{reportDayMid}", at)).toBeCloseTo(272.98, 2);
  });

  it("a chart read without the report has no report day, and the keys say why", () => {
    const chart = computePriceStructure({ bars: bars("PANW") })!;
    expect(chart.reportDay).toBeNull();
    expect(fillValue("{reportDayMid}", { chart, buy: null, sale: null })).toBeUndefined();
    expect(noNumberWhy("{reportDayMid}", { chart, buy: null, sale: null })).toMatch(/no report day in the last 10 sessions/);
  });
});

describe("what a drift buy expects: twice its risk above the buy in about 60 trading days", () => {
  it("PANW bought at $360.26 with its floor at $340.07 expects $400.64", () => {
    const chart = computePriceStructure({ bars: bars("PANW"), report: { date: "2026-11-18", hour: "amc" } });
    expect(fillValue("{twiceRisk}", { chart, buy: 360.26, sale: 340.07 })).toBe(400.64);
    expect(priceExpectation({ setup: getSetup("PEAD")!, from: 360.26, floor: 340.07, chart })).toMatchObject({ setupId: "PEAD", from: 360.26, to: 400.64, tradingDays: 60, floor: 340.07 });
  });

  it("no floor under the buy, no number", () => {
    expect(fillValue("{twiceRisk}", { chart: null, buy: 100, sale: null })).toBeUndefined();
    expect(noNumberWhy("{twiceRisk}", { chart: null, buy: 100, sale: null })).toBe("the stock has no sell price under the buy");
  });
});

describe("the row's last report", () => {
  const report = { symbol: "PANW", reportDate: "2026-11-18", hour: "amc", epsActual: 1.05, epsEstimate: 0.99, surprisePct: 6.06, revenueActual: null, revenueEstimate: null, quarter: 1, year: 2027 };

  it("the numbers, then how the report day traded", () => {
    const chart = computePriceStructure({ bars: bars("PANW"), spyBars: bars("SPY"), report: { date: "2026-11-18", hour: "amc" } });
    expect(lastReportLine(report, chart)).toBe(
      "Reported 2026-11-18 (after close): EPS $1.05 vs $0.99 est — beat by 6.1%. Report day 2026-11-19 (the report came after the close on 2026-11-18; 4 sessions ago): closed +6.4% against the S&P's -2.0%, opened +4.7%, " +
        `${chart!.reportDay!.volumeRatio!.toFixed(1)}× its 20-day volume; low $350.52 · middle $360.26 · high $370.00.`,
    );
  });

  it("the evening of the report: its report day hasn't closed yet", () => {
    const chart = computePriceStructure({ bars: bars("PANW", "2026-11-18"), report: { date: "2026-11-18", hour: "amc" } });
    expect(lastReportLine(report, chart)).toMatch(/beat by 6\.1%\. Its report day hasn't closed yet\.$/);
  });
});
