/**
 * reports.replay.test.ts — a stock's reports, as get_stock_data gives them
 * (get_earnings_data's, folded in on Dec 10, TOOLS.md PR 3). The next report
 * is the scheduled one.
 *
 * Production, 2026-10-07: asked by symbol alone, Finnhub's earnings calendar
 * answered JBL with one entry, the 2026-09-30 report, actuals in.
 * get_earnings_data handed it back as `nextEarnings` and its summary said
 * "next earnings 2026-09-30". Asked for a window, the same calendar has
 * 2026-12-15 and 2027-03-16 scheduled. Both replies below are Finnhub's own,
 * read that morning; the double answers each query the way Finnhub did.
 *
 * And the report days (expert review 4.4-2): each with how the stock traded
 * it, each day's EPS the row whose period ended within a quarter of it.
 */
import type { DailyBar } from "@/lib/market-data/price-structure";
import type { EpsEstimateFacts } from "@/lib/market-data/street-consensus";

jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/agent/research-helpers", () => ({
  ...jest.requireActual("@/lib/agent/research-helpers"),
  finnhub: jest.fn(async (path: string) =>
    path.startsWith("/calendar/earnings")
      ? doubles.calendarDown
        ? { data: null, error: "Finnhub 429" }
        : { data: path.includes("from=") ? doubles.windowed : SYMBOL_ONLY }
      : path.startsWith("/stock/earnings")
        ? { data: doubles.history }
        : { data: null },
  ),
}));
jest.mock("@/lib/market-data/report-moves", () => ({
  ...jest.requireActual("@/lib/market-data/report-moves"),
  loadResultsFilings: async () => doubles.filings,
}));

import { loadReports } from "./reports";

const AT = new Date("2026-10-07T07:09:46Z");

const PAST = { symbol: "JBL", date: "2026-09-30", hour: "bmo", quarter: 4, year: 2026, epsEstimate: 4.109, epsActual: 4.4, revenueEstimate: 9808790740, revenueActual: 10616000000 };
/** By symbol alone. */
const SYMBOL_ONLY = { earningsCalendar: [PAST] };
/** With from/to, 100 days back to 180 ahead. */
const WINDOWED = {
  earningsCalendar: [
    { symbol: "JBL", date: "2027-03-16", hour: "", quarter: 2, year: 2027, epsEstimate: 3.8667, epsActual: null, revenueEstimate: 10252411191, revenueActual: null },
    { symbol: "JBL", date: "2026-12-15", hour: "", quarter: 1, year: 2027, epsEstimate: 3.6822, epsActual: null, revenueEstimate: 10143582802, revenueActual: null },
    PAST,
  ],
};
const HISTORY = [
  { symbol: "JBL", estimate: 4.109, actual: 4.4, period: "2026-09-30", surprise: 0.291, surprisePercent: 7.082, year: 2026, quarter: 4 },
  { symbol: "JBL", estimate: 3.1303, actual: 3.16, period: "2026-06-30", surprise: 0.0297, surprisePercent: 0.9488, year: 2026, quarter: 3 },
  { symbol: "JBL", estimate: 2.5329, actual: 2.69, period: "2026-03-31", surprise: 0.1571, surprisePercent: 6.2024, year: 2026, quarter: 2 },
  { symbol: "JBL", estimate: 2.7267, actual: 2.85, period: "2025-12-31", surprise: 0.1233, surprisePercent: 4.5219, year: 2026, quarter: 1 },
];

/** JBL's results 8-Ks as SEC accepted them: Sep 30 and Jun 17 before the open (stand-ins for the replay). */
const FILINGS = [{ acceptedAt: "2026-09-30T10:45:00Z" }, { acceptedAt: "2026-06-17T10:50:00Z" }];

/** What the doubles answer; a case changes them, and each case starts from these. */
const doubles: { history: Array<Record<string, unknown>>; filings: Array<{ acceptedAt: string }> | null; calendarDown: boolean; windowed: Record<string, unknown> } = {
  history: HISTORY,
  filings: FILINGS,
  calendarDown: false,
  windowed: WINDOWED,
};
afterEach(() => Object.assign(doubles, { history: HISTORY, filings: FILINGS, calendarDown: false, windowed: WINDOWED }));

/** Flat bars at $100 on 1M shares, with the Sep 30 session gapping to $108 and closing at $112 on 3M. */
function bars(): DailyBar[] {
  const out: DailyBar[] = [];
  for (let d = new Date("2026-05-01T12:00:00Z"); d < new Date("2026-10-07T12:00:00Z"); d = new Date(d.getTime() + 86_400_000)) {
    if ([0, 6].includes(d.getUTCDay())) continue;
    const date = d.toISOString().slice(0, 10);
    out.push(date === "2026-09-30" ? { date, open: 108, high: 113, low: 107, close: 112, volume: 3_000_000 } : { date, open: 100, high: 101, low: 99, close: 100, volume: 1_000_000 });
  }
  return out;
}

async function readJbl(windowed: Record<string, unknown> = WINDOWED, at: Date = AT, estimate?: EpsEstimateFacts) {
  doubles.windowed = windowed;
  jest.useFakeTimers({
    now: at,
    doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"],
  });
  try {
    const r = await loadReports("JBL", bars(), at, estimate);
    return { ...r, said: [r.lastLine, r.nextLine, r.countLine, r.moveLine, ...r.notes].filter(Boolean).join(" ") };
  } finally {
    jest.useRealTimers();
  }
}

describe("a stock's reports — JBL as read on 2026-10-07", () => {
  it("the next report is the scheduled 2026-12-15, not the 2026-09-30 one already reported", async () => {
    const result = await readJbl();
    expect(result.nextReport).toMatchObject({ date: "2026-12-15", epsEstimate: 3.6822, revenueEstimate: 10143582802 });
    expect(result.said).toContain("Next report 2026-12-15");
    expect(result.said).not.toMatch(/Next report 2026-09-30/);
  });

  it("the stored EPS estimate stands in for the calendar's, never one pulled before the last report", async () => {
    const estimate = { ticker: "JBL", asOf: "2026-10-07", currency: "USD", quarterEnd: "2026-11-30", quarterEps: 4.05, quarterEpsMonthAgo: 3.7, yearEnd: "2027-08-31", yearEps: 17.69, yearEpsMonthAgo: 16.1 };
    const result = await readJbl(WINDOWED, AT, estimate);
    expect(result.nextReport?.epsEstimate).toBe(4.05);
    expect(result.said).toContain("EPS est $4.05");
    expect((await readJbl(WINDOWED, AT, { ...estimate, asOf: "2026-09-29", quarterEnd: "2026-08-31" })).nextReport?.epsEstimate).toBe(3.6822);
  });

  it("today is Eastern: at 21:30 ET a report dated today and not yet out is still the next one", async () => {
    const tonight = { ...PAST, date: "2026-10-07", hour: "amc", epsActual: null, revenueActual: null };
    const result = await readJbl({ earningsCalendar: [tonight, PAST] }, new Date("2026-10-08T01:30:00Z"));
    expect(result.nextReport).toMatchObject({ date: "2026-10-07", when: "after the close", epsEstimate: 4.109 });
  });

  it("with nothing scheduled, it says when it last reported and that no date is out", async () => {
    const result = await readJbl({ earningsCalendar: [PAST] });
    expect(result.nextReport).toBeNull();
    expect(result.said).toContain("The next report date isn't announced.");
  });

  // HPE 2026-09-15: the per-quarter rows carry no report dates, so the Writer could not tell the print was 13 days
  // old and wrote it as a day-1–3 drift. The day count is the after-earnings trigger's.
  it("says when the last report was and how many days ago", async () => {
    const result = await readJbl();
    expect(result.lastLine).toBe("Last report: 2026-09-30, 7 days ago.");
  });
  it("says none, or that the calendar failed — never a failure shown as none", async () => {
    expect((await readJbl({ earningsCalendar: [] })).lastLine).toBe("Last report: none on the calendar in the last 100 days.");
    doubles.calendarDown = true;
    expect((await readJbl()).lastLine).toBe("Last report: unknown — the calendar call failed, so the day count since the report is not available.");
  });

  it("counts the last four reports and judges each one, as the Writer's Earnings History did", async () => {
    const result = await readJbl();
    expect(result.countLine).toBe("Last 4 reports: 3 beats, 1 in line, 0 misses.");
    expect(result.reports[0].outcome).toBe("BEAT");
  });

  it("every EPS row is said: the quarters no report day took follow, with no move", async () => {
    const result = await readJbl();
    expect(result.reports.map((r) => r.reported)).toEqual(["2026-09-30 before the open", "2026-06-17 before the open", "quarter ended Mar 2026", "quarter ended Dec 2025"]);
    expect(result.reports[2]).toMatchObject({ eps: { actual: 2.69 }, move: null });
    expect(result.quarterlyEps).toEqual([4.4, 3.16, 2.69, 2.85]);
  });

  it("each report day carries its EPS, its revenue and how the stock traded it", async () => {
    const result = await readJbl();
    const reports = result.reports;
    expect(reports.filter((r) => r.tradedOn)).toHaveLength(2);
    // The newest: the calendar's latest report, its revenue against the estimate, gap +8% and close +12% on 3× its volume.
    expect(reports[0]).toMatchObject({
      reported: "2026-09-30 before the open",
      tradedOn: "2026-09-30",
      eps: { actual: 4.4, estimate: 4.109, surprisePct: 7.1 },
      revenue: { actual: 10616000000, estimate: 9808790740 },
      move: { gapPct: 8, closePct: 12, volumeVsNormal: 3 },
    });
    // The one before: the next EPS row in order, flat on its day.
    expect(reports[1]).toMatchObject({ reported: "2026-06-17 before the open", eps: { actual: 3.16, estimate: 3.1303 }, move: { gapPct: 0, closePct: 0 } });
    expect(result.averageMovePct).toBe(6);
    expect(result.said).toContain("On its last 2 report days it closed 6% from the prior close on average");
  });

  it("a history that hasn't caught up with the latest report: that day takes the calendar's EPS, and no day takes the quarter before's", async () => {
    doubles.history = HISTORY.slice(1);
    const result = await readJbl();
    const reports = result.reports;
    expect(reports[0]).toMatchObject({ reported: "2026-09-30 before the open", eps: { actual: 4.4, estimate: 4.109, surprisePct: 7.1 } });
    expect(reports[1]).toMatchObject({ reported: "2026-06-17 before the open", eps: { actual: 3.16 } });
  });

  it("with no report days (a 6-K filer, or EDGAR down), the EPS rows still come, with no move", async () => {
    doubles.filings = [];
    const result = await readJbl();
    const reports = result.reports;
    expect(reports).toHaveLength(4);
    expect(reports[0]).toMatchObject({ reported: "quarter ended Sep 2026", tradedOn: null, eps: { actual: 4.4 }, move: null });
    expect(result.said).toContain("no results 8-Ks");
    doubles.filings = null;
    const down = await readJbl();
    expect(down.reports).toHaveLength(4);
    expect(down.said).toContain("couldn't be read from EDGAR");
  });

  it("a calendar that couldn't be read says so, never \"no report scheduled\"", async () => {
    doubles.calendarDown = true;
    const result = await readJbl();
    expect(result.said).toContain("The earnings calendar couldn't be read");
    expect(result.said).not.toContain("No report scheduled");
  });

  it("the calendar's EPS and the history's match within a cent: a rounding difference doesn't move the quarters", async () => {
    doubles.history = [{ ...HISTORY[0], actual: 4.399 }, ...HISTORY.slice(1)];
    const result = await readJbl();
    const reports = result.reports;
    expect(reports[0]).toMatchObject({ reported: "2026-09-30 before the open", eps: { actual: 4.399 } });
    expect(reports[1]).toMatchObject({ eps: { actual: 3.16 } });
  });

  it("two results filings in the latest quarter: the one on the calendar's report date is the day", async () => {
    // A second 2.02 8-K two weeks after the Sep 30 report.
    doubles.filings = [{ acceptedAt: "2026-10-14T20:30:00Z" }, ...FILINGS];
    const result = await readJbl();
    const reports = result.reports;
    expect(reports[0]).toMatchObject({ reported: "2026-09-30 before the open", eps: { actual: 4.4 } });
  });

  it("a quarter with no estimate says so instead of failing the read", async () => {
    doubles.history = [{ ...HISTORY[0], estimate: null, surprisePercent: undefined }, ...HISTORY.slice(1)];
    const result = await readJbl();
    const reports = result.reports;
    expect(reports[0].eps?.estimate).toBeNull();
  });
});
