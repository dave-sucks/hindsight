/**
 * The Next report cell on the Portfolio Manager's table (g-pm-report-dates-flicker): each stock
 * off the market's two-week calendar is asked for on its own, about forty at once, and a read
 * the vendor's rate limit refused read as a dash, which says "nothing scheduled". On Dec 3 the
 * same stocks' dates came and went between two runs an hour apart. A failed read now says
 * "not available", and a failed market calendar no longer blanks every stock. The dates the
 * evening read saved come before any of those calls: the 9:00 Market Reviewer read the whole
 * book at once, and the vendor refused 38 of 55 dates on Dec 22.
 */
const mockSaved = jest.fn();
jest.mock("@/lib/prisma", () => ({ prisma: { reportResult: { findMany: (a: unknown) => mockSaved(a) } } }));
jest.mock("@/lib/agent/triggers/earnings", () => ({ EARNINGS_LOOKAHEAD_DAYS: 14, fetchEarningsWindow: jest.fn() }));
jest.mock("@/lib/market-data/earnings-calendar", () => ({ getCalendarForSymbol: jest.fn() }));

import { fetchEarningsWindow } from "@/lib/agent/triggers/earnings";
import { getCalendarForSymbol } from "@/lib/market-data/earnings-calendar";
import { nextReports, stockTableFromFacts, type TableThesis } from "./stock-table-load";
import { THESIS_COLUMNS } from "./stock-table";
import type { StockFacts } from "./stock-facts";

const window = fetchEarningsWindow as jest.Mock;
const symbol = getCalendarForSymbol as jest.Mock;
const now = new Date("2026-12-03T15:00:00.000Z");

beforeEach(() => {
  window.mockReset();
  symbol.mockReset();
  mockSaved.mockReset();
  mockSaved.mockResolvedValue([]);
  symbol.mockImplementation(async (t: string) =>
    t === "MU" ? { next: { reportDate: "2026-12-17" }, latest: null, failed: false } : t === "NVDA" ? { next: null, latest: null, failed: true } : { next: null, latest: null, failed: false },
  );
});

describe("nextReports", () => {
  it("a date from the market's calendar, a date from the stock's own, a failed read as null, nothing scheduled left out", async () => {
    window.mockResolvedValue({ upcoming: new Map([["avgo", { reportDate: "2026-12-10" }]]) });
    const got = await nextReports(now, ["AVGO", "MU", "NVDA", "KO"]);
    expect(Object.fromEntries(got)).toEqual({ AVGO: "2026-12-10", MU: "2026-12-17", NVDA: null });
    expect(symbol.mock.calls.map((c) => c[0])).toEqual(["MU", "NVDA", "KO"]);
  });

  it("the market's calendar failing still asks each stock on its own", async () => {
    window.mockResolvedValue({ error: "rate limited", upcoming: new Map() });
    const got = await nextReports(now, ["MU", "NVDA"]);
    expect(Object.fromEntries(got)).toEqual({ MU: "2026-12-17", NVDA: null });
  });
});

describe("nextReports, the dates the evening read saved", () => {
  const calendar = { upcoming: new Map([["AVGO", { reportDate: "2026-12-10" }]]) };

  it("past the two weeks read now, the saved date, and only a stock with none saved is asked for", async () => {
    window.mockResolvedValue(calendar);
    // As the read orders them, latest first: LLY has two saved, and the nearer is its next.
    mockSaved.mockResolvedValue([{ symbol: "LLY", reportDate: "2027-04-28" }, { symbol: "LLY", reportDate: "2027-02-02" }, { symbol: "KO", reportDate: "2027-02-09" }]);
    const got = await nextReports(now, ["AVGO", "LLY", "KO", "MU"]);
    expect(Object.fromEntries(got)).toEqual({ AVGO: "2026-12-10", LLY: "2027-02-02", KO: "2027-02-09", MU: "2026-12-17" });
    expect(symbol.mock.calls.map((c) => c[0])).toEqual(["MU"]);
    expect(mockSaved.mock.calls[0][0]).toMatchObject({ where: { symbol: { in: ["LLY", "KO", "MU"] }, reportDate: { gte: "2026-12-03" }, epsActual: null }, orderBy: { reportDate: "desc" } });
  });

  it("a saved date inside those two weeks that the calendar no longer has: the stock is asked for", async () => {
    window.mockResolvedValue(calendar);
    mockSaved.mockResolvedValue([{ symbol: "MU", reportDate: "2026-12-16" }]);
    expect(Object.fromEntries(await nextReports(now, ["MU"]))).toMatchObject({ MU: "2026-12-17" });
  });

  it("the market's calendar failing: every saved date after today stands, and a report saved for today, which may have posted, is asked for", async () => {
    window.mockResolvedValue({ error: "rate limited", upcoming: new Map() });
    mockSaved.mockResolvedValue([{ symbol: "LLY", reportDate: "2026-12-04" }, { symbol: "MU", reportDate: "2026-12-03" }]);
    expect(Object.fromEntries(await nextReports(now, ["LLY", "MU", "NVDA"]))).toEqual({ LLY: "2026-12-04", MU: "2026-12-17", NVDA: null });
    expect(symbol.mock.calls.map((c) => c[0])).toEqual(["MU", "NVDA"]);
  });

  it("the saved dates unread: each stock is asked for, as before", async () => {
    window.mockResolvedValue(calendar);
    mockSaved.mockRejectedValue(new Error("db down"));
    expect(Object.fromEntries(await nextReports(now, ["MU", "KO"]))).toEqual({ AVGO: "2026-12-10", MU: "2026-12-17" });
  });
});

describe("the Next report cell", () => {
  const facts = {
    load: { livePrice: {}, indicators: new Map(), positions: new Map(), dayChange: {}, dayVolume: {}, priceAsOf: {}, proposals: new Map(), ladders: new Map(), equity: null },
    sources: new Map(),
    resolved: new Map(),
    now,
  } as unknown as StockFacts;
  const thesis = (ticker: string) => ({ id: ticker, ticker, status: "HOLDING", direction: "LONG", researchRun: null }) as unknown as TableThesis;
  const cell = THESIS_COLUMNS.find((c) => c.key === "nextReport")!.cell!;

  it("a date with its days, a failed read as not available, nothing scheduled as a dash", () => {
    const reports = new Map<string, string | null>([["MU", "2026-12-17"], ["NVDA", null]]);
    const rows = stockTableFromFacts(["MU", "NVDA", "KO"].map(thesis), facts, { nameAnalyst: false, reports }).rows;
    const by = Object.fromEntries(rows.map((r) => [r.ticker, cell(r)]));
    expect(by).toEqual({ MU: "Dec 17 · 14d", NVDA: "not available", KO: null });
  });

  // ER-266: how old each outlook is, on every line.
  it("the day the opinion was last written, the day the thesis began when no line rewrote it, and nothing with no outlook", () => {
    const rated = (ticker: string, outlook: string | null) => ({ ...thesis(ticker), outlook, createdAt: new Date("2026-11-20T15:00:00Z") }) as unknown as TableThesis;
    const opinions = new Map([["MU", { at: new Date("2026-12-01T15:00:00Z") }]]);
    const rows = stockTableFromFacts([rated("MU", "NEUTRAL"), rated("NVDA", "BULLISH"), rated("KO", null)], facts, { nameAnalyst: false, reports: null, opinions }).rows;
    expect(Object.fromEntries(rows.map((r) => [r.ticker, r.opinionWritten]))).toEqual({ MU: "2026-12-01", NVDA: "2026-11-20", KO: null });
  });
});
