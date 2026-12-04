/**
 * get-earnings-data.replay.test.ts — the next report is the scheduled one.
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
import { replayTool } from "@/lib/replay";
import type { DailyBar } from "@/lib/market-data/price-structure";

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
let history: Array<Record<string, unknown>> = HISTORY;
let filings: Array<{ acceptedAt: string }> | null = FILINGS;
let calendarDown = false;
afterEach(() => {
  history = HISTORY;
  filings = FILINGS;
  calendarDown = false;
});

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

async function readJbl(windowed: Record<string, unknown> = WINDOWED, at: Date = AT) {
  jest.useFakeTimers({
    now: at,
    doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"],
  });
  try {
    return await replayTool("get-earnings-data", "getEarningsData", {
      args: { ticker: "JBL" },
      mocks: {
        "@/lib/agent/research-helpers": () => ({
          ...jest.requireActual("@/lib/agent/research-helpers"),
          finnhub: jest.fn(async (path: string) =>
            path.startsWith("/calendar/earnings")
              ? calendarDown
                ? { data: null, error: "Finnhub 429" }
                : { data: path.includes("from=") ? windowed : SYMBOL_ONLY }
              : path.startsWith("/stock/earnings")
                ? { data: history }
                : { data: null },
          ),
        }),
        "@/lib/market-data/report-moves": () => ({ ...jest.requireActual("@/lib/market-data/report-moves"), loadResultsFilings: async () => filings }),
        "@/lib/alpaca": () => ({ ...jest.requireActual("@/lib/alpaca"), getDailyBars: async () => ({ feed: "sip", bars: bars() }) }),
      },
    });
  } finally {
    jest.useRealTimers();
  }
}

describe("get_earnings_data — JBL as read on 2026-10-07", () => {
  it("the next report is the scheduled 2026-12-15, not the 2026-09-30 one already reported", async () => {
    const { result, crashed } = await readJbl();
    expect(crashed).toBe(false);
    expect(result.data?.nextReport).toMatchObject({ date: "2026-12-15", epsEstimate: 3.6822, revenueEstimate: 10143582802 });
    expect(result.summary).toContain("Next report 2026-12-15");
    expect(result.summary).not.toMatch(/Next report 2026-09-30/);
  });

  it("today is Eastern: at 21:30 ET a report dated today and not yet out is still the next one", async () => {
    const tonight = { ...PAST, date: "2026-10-07", hour: "amc", epsActual: null, revenueActual: null };
    const { result } = await readJbl({ earningsCalendar: [tonight, PAST] }, new Date("2026-10-08T01:30:00Z"));
    expect(result.data?.nextReport).toMatchObject({ date: "2026-10-07", when: "after the close", epsEstimate: 4.109 });
  });

  it("with nothing scheduled, it says when it last reported and that no date is out", async () => {
    const { result } = await readJbl({ earningsCalendar: [PAST] });
    expect(result.data?.nextReport).toBeNull();
    expect(result.summary).toContain("Last reported 2026-09-30; the next date isn't announced");
  });

  it("each report day carries its EPS, its revenue and how the stock traded it", async () => {
    const { result } = await readJbl();
    const reports = result.data?.reports as Array<Record<string, unknown>>;
    expect(reports).toHaveLength(2);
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
    expect(result.data?.averageMovePct).toBe(6);
    expect(result.summary).toContain("On its last 2 report days it closed 6% from the prior close on average");
  });

  it("a history that hasn't caught up with the latest report: that day takes the calendar's EPS, and no day takes the quarter before's", async () => {
    history = HISTORY.slice(1);
    const { result } = await readJbl();
    const reports = result.data?.reports as Array<Record<string, unknown>>;
    expect(reports[0]).toMatchObject({ reported: "2026-09-30 before the open", eps: { actual: 4.4, estimate: 4.109, surprisePct: 7.1 } });
    expect(reports[1]).toMatchObject({ reported: "2026-06-17 before the open", eps: { actual: 3.16 } });
  });

  it("with no report days (a 6-K filer, or EDGAR down), the EPS rows still come, with no move", async () => {
    filings = [];
    const { result } = await readJbl();
    const reports = result.data?.reports as Array<Record<string, unknown>>;
    expect(reports).toHaveLength(4);
    expect(reports[0]).toMatchObject({ reported: "quarter ended Sep 2026", tradedOn: null, eps: { actual: 4.4 }, move: null });
    expect(result.summary).toContain("no results 8-Ks");
    filings = null;
    const down = await readJbl();
    expect(down.result.data?.reports).toHaveLength(4);
    expect(down.result.summary).toContain("couldn't be read from EDGAR");
  });

  it("a calendar that couldn't be read says so, never \"no report scheduled\"", async () => {
    calendarDown = true;
    const { result, crashed } = await readJbl();
    expect(crashed).toBe(false);
    expect(result.summary).toContain("The earnings calendar couldn't be read");
    expect(result.summary).not.toContain("No report scheduled");
  });

  it("the calendar's EPS and the history's match within a cent: a rounding difference doesn't move the quarters", async () => {
    history = [{ ...HISTORY[0], actual: 4.399 }, ...HISTORY.slice(1)];
    const { result } = await readJbl();
    const reports = result.data?.reports as Array<Record<string, unknown>>;
    expect(reports[0]).toMatchObject({ reported: "2026-09-30 before the open", eps: { actual: 4.399 } });
    expect(reports[1]).toMatchObject({ eps: { actual: 3.16 } });
  });

  it("two results filings in the latest quarter: the one on the calendar's report date is the day", async () => {
    // A second 2.02 8-K two weeks after the Sep 30 report.
    filings = [{ acceptedAt: "2026-10-14T20:30:00Z" }, ...FILINGS];
    const { result } = await readJbl();
    const reports = result.data?.reports as Array<Record<string, unknown>>;
    expect(reports[0]).toMatchObject({ reported: "2026-09-30 before the open", eps: { actual: 4.4 } });
  });

  it("a quarter with no estimate says so instead of failing the read", async () => {
    history = [{ ...HISTORY[0], estimate: null, surprisePercent: undefined }, ...HISTORY.slice(1)];
    const { result, crashed } = await readJbl();
    expect(crashed).toBe(false);
    const reports = result.data?.reports as Array<{ eps: { estimate: number | null } }>;
    expect(reports[0].eps.estimate).toBeNull();
  });

  it("the model reads the rows once: the screen's lines stay off it", async () => {
    const { result, modelSaw } = await readJbl();
    expect((result.data as Record<string, unknown>).items).toBeDefined();
    expect(((modelSaw as { data: Record<string, unknown> }).data).items).toBeUndefined();
  });
});
