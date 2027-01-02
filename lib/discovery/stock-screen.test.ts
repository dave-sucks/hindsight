import { FIGURE_KEYS, formatValue, NUMERIC_FIELDS, quarterCell, runStockScreen, type ScreenArgs, type ScreenStock } from "./stock-screen";
import { ScreenRowScalarFieldEnum } from "@/lib/generated/prisma/internal/prismaNamespace";

// PANW: Systems Software (45103020); MU and NVDA: Semiconductors (45301020); NEWCO not classified yet.
const stock = (ticker: string, values: ScreenStock["values"], marketCap: number | null = 5e9, sector: string | null = "Information Technology", gicsSubIndustry: string | null = "45301020"): ScreenStock => ({
  ticker, asOf: "2026-12-07", close: 100, marketCap, sector, gicsSubIndustry, values,
});

const table: ScreenStock[] = [
  stock("PANW", { volumeRatio: 1.05, strength3M: 40.9, strengthRank: 96, sma200Rising: true, trend: "UPTREND", nextReportDate: "2027-02-15" }, 5e9, "Information Technology", "45103020"),
  stock("MU", { volumeRatio: 0.84, strength3M: -26.4, strengthRank: 90, sma200Rising: true, trend: "BROKEN", nextReportDate: "2026-12-17" }),
  stock("NVDA", { volumeRatio: 2.5, strength3M: -36.2, strengthRank: 28, sma200Rising: false, trend: "DOWNTREND", nextReportDate: "2027-02-23" }, 3e12),
  stock("NEWCO", { volumeRatio: 3, strength3M: null, strengthRank: null, sma200Rising: null, trend: null }, null, null, null),
];

const args = (a: Partial<ScreenArgs>): ScreenArgs => ({ ranges: {}, booleans: {}, limit: 25, today: "2026-12-08", ...a });

describe("runStockScreen", () => {
  it("applies ranges with AND, and a missing number never matches", () => {
    const a = runStockScreen(table, args({ ranges: { volume: { min: 2 } } }));
    expect(a.shown.map((s) => s.ticker)).toEqual(["NVDA", "NEWCO"]);
    expect(runStockScreen(table, args({ ranges: { volume: { min: 2 }, strength_3m: { min: -40 } } })).matched).toBe(1);
  });

  it("sorts by strength rank by default, highest first, stocks without one last", () => {
    expect(runStockScreen(table, args({})).shown.map((s) => s.ticker)).toEqual(["PANW", "MU", "NVDA", "NEWCO"]);
  });

  it("sorts by any column, either way, and by market cap", () => {
    expect(runStockScreen(table, args({ sort: { by: "volume", direction: "asc" } })).shown[0].ticker).toBe("MU");
    expect(runStockScreen(table, args({ sort: { by: "market_cap", direction: "desc" } })).shown[0].ticker).toBe("NVDA");
  });

  it("counts every match and cuts to the limit", () => {
    const a = runStockScreen(table, args({ limit: 2 }));
    expect(a.matched).toBe(4);
    expect(a.shown).toHaveLength(2);
    expect(a.total).toBe(4);
  });

  it("filters booleans, the trend word, market cap and the next report", () => {
    expect(runStockScreen(table, args({ booleans: { sma200_rising: true } })).matched).toBe(2);
    expect(runStockScreen(table, args({ trend: ["UPTREND", "BROKEN"] })).matched).toBe(2);
    expect(runStockScreen(table, args({ marketCap: { min: 1e12 } })).shown.map((s) => s.ticker)).toEqual(["NVDA"]);
    expect(runStockScreen(table, args({ reportsWithinDays: 10 })).shown.map((s) => s.ticker)).toEqual(["MU"]);
  });

  it("counts the stocks a sector filter left out only for having no sector yet", () => {
    const a = runStockScreen(table, args({ sectors: ["Information Technology"] }));
    expect(a.matched).toBe(3);
    expect(a.unclassified).toBe(1);
  });

  it("filters by GICS industry group or industry, by code; a stock not classified yet is counted, not matched", () => {
    // 4530: Semiconductors & Semiconductor Equipment (the group); 451030: Software (the industry).
    expect(runStockScreen(table, args({ industries: ["4530"] })).shown.map((s) => s.ticker)).toEqual(["MU", "NVDA"]);
    expect(runStockScreen(table, args({ industries: ["451030"] })).shown.map((s) => s.ticker)).toEqual(["PANW"]);
    const both = runStockScreen(table, args({ industries: ["4530", "451030"], ranges: { volume: { min: 1 } } }));
    expect(both.shown.map((s) => s.ticker)).toEqual(["PANW", "NVDA"]);
    // NEWCO matched the volume filter and has no industry yet.
    expect(both.unclassified).toBe(1);
    // A stock that fails another filter isn't counted as having no industry.
    expect(runStockScreen(table, args({ industries: ["4530"], ranges: { volume: { min: 5 } } })).unclassified).toBe(0);
  });

  it("keeps to the analyst's universe, held and watched stocks inside it, and counts the matches it hid", () => {
    const a = runStockScreen(table, args({ fence: { marketCapMax: 1e10, exclusionList: ["MU"], watchlistTickers: ["NVDA"] } }));
    expect(a.shown.map((s) => s.ticker).sort()).toEqual(["NEWCO", "NVDA", "PANW"]);
    expect(a.hidden).toEqual({ excluded: [], outsideUniverse: 1 });
  });

  it("shows each stock with the filtered columns and the sort column", () => {
    expect(runStockScreen(table, args({ ranges: { volume: { min: 1 } } })).columns.map((c) => c.key)).toEqual(["volume", "strength_rank"]);
  });

  it("leaves out excluded tickers, and names those that matched", () => {
    const a = runStockScreen(table, args({ exclude: ["panw", "nvda"], booleans: { sma200_rising: true } }));
    expect(a.matched).toBe(1);
    // NVDA failed the filter, so it wasn't hidden.
    expect(a.hidden).toEqual({ excluded: ["PANW"], outsideUniverse: 0 });
  });
});

describe("formatValue", () => {
  it("writes each unit", () => {
    expect(formatValue(2.345, "×")).toBe("2.3×");
    expect(formatValue(-6.18, "%")).toBe("-6.2%");
    expect(formatValue(26_243_822_687, "$")).toBe("$26.2B");
    expect(formatValue(null, "%")).toBe("—");
  });
});

describe("the company's figures", () => {
  const figures: ScreenStock[] = [
    stock("ELF", { revenueGrowthQ: 51.4, grossMargin: 74.4, lastQuarterEnd: "2026-09-30" }),
    stock("WAL", { revenueGrowthQ: null, epsGrowthQ: 7.5, lastQuarterEnd: "2026-09-30" }),
  ];

  it("filters and sorts on growth, and a company that filed no revenue never matches", () => {
    const a = runStockScreen(figures, args({ ranges: { revenue_growth: { min: 20 } }, sort: { by: "gross_margin", direction: "desc" } }));
    expect(a.shown.map((s) => s.ticker)).toEqual(["ELF"]);
    expect(a.columns.map((c) => c.key)).toEqual(["revenue_growth", "gross_margin"]);
  });

  it("filters and sorts on the two change columns, and a company missing one never matches", () => {
    const changes = [
      stock("ELF", { growthChange: 15.9, operatingMarginChange: 7.8 }),
      stock("UP", { growthChange: 4, operatingMarginChange: 1.2 }),
      stock("DOWN", { growthChange: -3, operatingMarginChange: 2 }),
      stock("NONE", { growthChange: 9, operatingMarginChange: null }),
    ];
    const a = runStockScreen(changes, args({ ranges: { growth_change: { min: 0.1 }, operating_margin_change: { min: 0.1 } }, sort: { by: "growth_change", direction: "desc" } }));
    expect(a.shown.map((s) => s.ticker)).toEqual(["ELF", "UP"]);
    expect(a.columns.map((c) => c.key)).toEqual(["growth_change", "operating_margin_change"]);
    expect(formatValue(15.9, a.columns[0].unit)).toBe("+15.9");
  });

  it("the Quarter cell marks a last report that is of a later quarter than the figures", () => {
    // JBL on Dec 30, 2026: figures through Aug 31, and the Dec 16 report of the quarter ended Nov 30.
    expect(quarterCell("2026-08-31", "2026-12-16")).toBe("2026-08-31 (newer quarter not in these figures)");
    // The Sep 24 report was of the Aug 31 quarter itself.
    expect(quarterCell("2026-08-31", "2026-09-24")).toBe("2026-08-31");
    expect(quarterCell("2026-09-30", null)).toBe("2026-09-30");
    expect(quarterCell(null, "2026-12-16")).toBe("—");
  });

  it("a company with a newer quarter not in its figures still matches a figure filter, on the quarter they are of", () => {
    const jbl = stock("JBL", { revenueGrowthQ: 18.5, lastQuarterEnd: "2026-08-31", lastReportDate: "2026-12-16" });
    expect(runStockScreen([jbl], args({ ranges: { revenue_growth: { min: 10 } } })).shown.map((s) => s.ticker)).toEqual(["JBL"]);
  });

  it("every filter is a column of the table, and every figure filter is one", () => {
    const columns = new Set(Object.keys(ScreenRowScalarFieldEnum));
    for (const f of NUMERIC_FIELDS) expect(columns.has(f.column)).toBe(true);
    for (const k of FIGURE_KEYS) expect(NUMERIC_FIELDS.some((f) => f.key === k)).toBe(true);
  });
});
