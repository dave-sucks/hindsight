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
import { addDays, eveningOf, stockAsOfText } from "./past-evening";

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
