/**
 * The Next report cell on the Portfolio Manager's table (g-pm-report-dates-flicker): each stock
 * off the market's two-week calendar is asked for on its own, about forty at once, and a read
 * the vendor's rate limit refused read as a dash, which says "nothing scheduled". On Dec 3 the
 * same stocks' dates came and went between two runs an hour apart. A failed read now says
 * "not available", and a failed market calendar no longer blanks every stock.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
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
});
