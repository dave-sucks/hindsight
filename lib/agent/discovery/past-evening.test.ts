/**
 * The past-evening test's reads (expert review 5.9-11): the table rebuilt as
 * of a past close sees no later day, and one stock's stand-in says only what
 * was known that evening.
 */
const DAYS: Array<{ ticker: string; date: string; open: number; high: number; low: number; close: number; volume: number }> = [];
jest.mock("@/lib/prisma", () => ({
  prisma: {
    dailyPrice: {
      findMany: jest.fn(async ({ where }: { where: { ticker: { in: string[] }; date?: { lte: string } } }) =>
        DAYS.filter((d) => where.ticker.in.includes(d.ticker) && (!where.date || d.date <= where.date.lte)).sort((a, b) => a.ticker.localeCompare(b.ticker) || a.date.localeCompare(b.date)),
      ),
    },
    reportResult: { findMany: jest.fn(async () => []) },
    companyPeriod: {
      findMany: jest.fn(async ({ where }: { where: { ticker: { in: string[] }; end?: { lte: string } } }) =>
        PERIODS.filter((p) => where.ticker.in.includes(p.ticker) && (!where.end || p.end <= where.end.lte)),
      ),
    },
  },
}));
const quarterRow = (ticker: string, frame: string, end: string) => ({
  ticker, cik: 1, frame, start: null, end, revenue: 100, netIncome: null, eps: null, grossProfit: null, operatingIncome: null, operatingCashFlow: null, capex: null, equity: null, fetchedAt: new Date(),
});
const PERIODS = [quarterRow("UP", "CY2026Q2", "2026-06-30"), quarterRow("UP", "CY2027Q1", "2027-03-31")];

import { screenRowsAsOf } from "@/lib/market-data/screen-table";
import { __resetCikCache, __setPageGap, __setRetryDelay } from "@/lib/market-data/sec-filings";
import type { FilingReadResult } from "@/lib/market-data/filing-text";
import { getSecFilings, secFilingsOver } from "@/lib/agent/tools/get-sec-filings";
import type { ToolContext } from "@/lib/agent/tool-context";
import type { ToolSet } from "ai";
import { z } from "zod";
import { addDays, eveningOf, pastEveningTools, secFilingsAsOf, stockAsOfText } from "./past-evening";

function fill(ticker: string, n: number, f: (i: number) => number, skipLast = false) {
  const d = new Date("2025-11-03T12:00:00Z");
  for (let i = 0; i < n; i++) {
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
    const c = f(i);
    if (!(skipLast && i === n - 1)) DAYS.push({ ticker, date: d.toISOString().slice(0, 10), open: c, high: c * 1.01, low: c * 0.99, close: c, volume: 1_000_000 });
    d.setUTCDate(d.getUTCDate() + 1);
  }
}

fill("SPY", 280, (i) => 500 + i);
fill("UP", 280, (i) => 50 + i * 0.5);
fill("FLAT", 280, () => 50);
fill("GONE", 275, () => 50, true);

describe("screenRowsAsOf", () => {
  const spyDays = DAYS.filter((d) => d.ticker === "SPY");
  const date = spyDays[274].date;

  it("reads no day after the evening, ranks the table, and leaves out a stock that didn't trade that day", async () => {
    const rows = await screenRowsAsOf(date, ["UP", "FLAT", "GONE"]);
    expect(rows.map((r) => r.ticker).sort()).toEqual(["FLAT", "UP"]);
    const up = rows.find((r) => r.ticker === "UP")!;
    expect(up.asOf).toBe(date);
    expect(up.close).toBe(50 + 274 * 0.5);
    expect(up.strengthRank).toBeGreaterThan(rows.find((r) => r.ticker === "FLAT")!.strengthRank!);
    // A quarter ended after the evening isn't read.
    expect(up.lastQuarterEnd).toBe("2026-06-30");
  });

  it("refuses a day with no stored S&P close", async () => {
    await expect(screenRowsAsOf("2025-11-08", ["UP"])).rejects.toThrow("No stored S&P close on 2025-11-08");
  });
});

describe("one stock as of that evening", () => {
  const row = { ticker: "ZS", asOf: "2026-11-26", close: 300, marketCap: 45e9, sector: "Information Technology", values: { reportReaction: 24, epsSurprisePct: 12.5, baseDays: null } };
  const reports = [
    { symbol: "ZS", reportDate: "2026-11-25", hour: "amc", epsActual: 0.9, epsEstimate: 0.8, revenueActual: 700, revenueEstimate: 680 },
    { symbol: "ZS", reportDate: "2027-02-25", hour: "amc", epsActual: 1.1, epsEstimate: 0.95, revenueActual: 760, revenueEstimate: 740 },
  ];

  it("gives its numbers and its reports through that day, never a later one", () => {
    const text = stockAsOfText("ZS", row, [], reports, "2026-11-26");
    expect(text).toContain("$ZS as of the 2026-11-26 close: $300, market cap $45.0B, Information Technology.");
    expect(text).toContain("reportReaction 24, epsSurprisePct 12.5.");
    expect(text).toContain("2026-11-25 amc: EPS 0.9 vs 0.8 est (12.5%)");
    expect(text).not.toContain("2027-02-25");
  });

  it("says when the stock has no row that evening", () => {
    expect(stockAsOfText("ZZZ", undefined, [], [], "2026-11-26")).toBe("$ZZZ has no row in the table on the evening of 2026-11-26: it didn't trade that day or isn't listed.");
  });

  it("runs at its schedule line's hour, 6:30 PM in New York", () => {
    expect(eveningOf("2026-11-26").toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" })).toBe("6:30 PM");
    expect(addDays("2026-11-26", -14)).toBe("2026-11-12");
  });
});

describe("the SEC as of that evening", () => {
  const date = "2026-11-10";
  const ctx = { runId: "past-evening", userId: "u", accountId: "a", groupId: (p: string) => p } as unknown as ToolContext;
  // EDGAR's search for NVDA's 8-Ks, as it would answer: the release filed
  // the day before, and one filed ten days after the evening (a leak the
  // window alone must not be trusted to stop).
  const hit = (adsh: string, items: string[], file_date: string) => ({
    _id: `${adsh}:nvda-8k.htm`,
    _source: { ciks: ["0001045810"], form: "8-K", root_forms: ["8-K"], items, adsh, file_date },
  });
  const search = { hits: { total: { value: 2 }, hits: [hit("0001045810-26-000101", ["2.02", "9.01"], "2026-11-20"), hit("0001045810-26-000099", ["2.02", "9.01"], "2026-11-09")] } };
  const companies = { fields: ["cik", "name", "ticker", "exchange"], data: [[1045810, "NVIDIA CORP", "NVDA", "Nasdaq"]] };
  const urls: string[] = [];
  const realFetch = global.fetch;
  afterAll(() => {
    global.fetch = realFetch;
  });

  beforeEach(() => {
    __resetCikCache();
    __setRetryDelay(0);
    __setPageGap(0);
    urls.length = 0;
    global.fetch = jest.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes("company_tickers_exchange.json")) return new Response(JSON.stringify(companies), { status: 200 });
      urls.push(decodeURIComponent(u));
      return new Response(JSON.stringify(search), { status: 200 });
    }) as unknown as typeof fetch;
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const call = (source = secFilingsAsOf(date), args: Record<string, unknown>): Promise<any> => (secFilingsOver(source)(ctx) as any).execute(args);

  it("searches a window that ends that evening and leaves out a filing dated after it", async () => {
    const out = await call(undefined, { symbols: ["NVDA"], forms: ["8-K"], days: 30 });
    expect(urls[0]).toContain("startdt=2026-10-11&enddt=2026-11-10");
    expect(out.ok).toBe(true);
    expect(out.data.filings.map((f: { date: string }) => f.date)).toEqual(["2026-11-09"]);
    expect(out.summary).toBe("1 8-K filing on $NVDA in the last 30 days.");
    expect(JSON.stringify(out)).not.toContain("2026-11-20");
  });

  it("reads a filing filed by that evening, and refuses one filed after it", async () => {
    const filed = (filedDate: string | null) => async () =>
      ({ ok: true, filing: { company: "NVIDIA CORP", form: "8-K", items: ["2.02"], filedDate }, document: { isPressRelease: true, type: "EX-99.1", name: "ex99.htm", url: "https://www.sec.gov/x" }, sections: [], text: "Record revenue.", shown: 15, total: 15, cut: false, others: [] }) as unknown as FilingReadResult;
    const source = (filedDate: string | null) => secFilingsAsOf(date, { search: async () => { throw new Error("no search"); }, read: filed(filedDate) });

    const known = await call(source("2026-11-09"), { read: "0001045810-26-000099", part: "press_release" });
    expect(known.data.text).toBe("Record revenue.");

    const later = await call(source("2026-11-20"), { read: "0001045810-26-000101" });
    expect(later.summary).toBe("Filing not read — It was filed 2026-11-20, after the evening of 2026-11-10, so it wasn't known yet. Nothing was read, so nothing can be said about what it contains.");
    expect(JSON.stringify(later)).not.toContain("Record revenue.");

    const undated = await call(source(null), { read: "0001045810-26-000101" });
    expect(undated.data.error).toContain("EDGAR gives no filing date for it");
  });

  it("is the real tool in the run, with its description and inputs, and only for a run that has it", () => {
    const real = getSecFilings(ctx) as unknown as { description: string; inputSchema: z.ZodType };
    const withIt = pastEveningTools(ctx, date, [], { get_sec_filings: real, screen_stocks: {} } as unknown as ToolSet);
    // Its own search always: the model's own can't be held to a past day (ER-132).
    expect(Object.keys(withIt).sort()).toEqual(["get_sec_filings", "screen_stocks", "web_search"]);
    expect((withIt.get_sec_filings as unknown as typeof real).description).toBe(real.description);
    expect(z.toJSONSchema((withIt.get_sec_filings as unknown as typeof real).inputSchema)).toEqual(z.toJSONSchema(real.inputSchema));
    expect(Object.keys(pastEveningTools(ctx, date, [], { screen_stocks: {} } as unknown as ToolSet))).toEqual(["screen_stocks", "web_search"]);
  });
});
