jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/agent/gate-rejections", () => ({ recordGateRejection: jest.fn(), resolveGateRejections: jest.fn(), detectGateRejection: jest.fn() }));

import { BOOLEAN_FIELDS, NUMERIC_FIELDS, type ScreenStock } from "@/lib/discovery/stock-screen";
import type { StockTable } from "@/lib/agent/stock-table";
import { columnLines, getStocksOver, readFilters, stockRowFromScreen, type StocksSource } from "./get-stocks";

// PANW: Systems Software; MU and NVDA: Semiconductors; NEWCO not classified yet.
const stock = (ticker: string, values: ScreenStock["values"], marketCap: number | null = 5e9, gicsSubIndustry: string | null = "45301020"): ScreenStock => ({
  ticker, asOf: "2026-12-07", close: 100, marketCap, sector: gicsSubIndustry ? "Information Technology" : null, gicsSubIndustry, values,
});

const table: ScreenStock[] = [
  stock("PANW", { volumeRatio: 1.05, strengthRank: 96, sma200Rising: true, trend: "UPTREND" }, 5e9, "45103020"),
  stock("MU", { volumeRatio: 0.84, strengthRank: 90, sma200Rising: true, trend: "BROKEN" }),
  stock("NVDA", { volumeRatio: 2.5, strengthRank: 28, sma200Rising: false, trend: "DOWNTREND" }, 3e12),
];

type Item = { kind: string; text?: string; columns?: string[]; rows?: Array<{ ticker?: string }> };
type Reply = { ok: boolean; summary: string; data: { text: string; table?: StockTable; items: Item[] } };

/** The tool over a stand-in source: the table, MU held, no closes; no live price unless given. */
const over = (rows: ScreenStock[], more: Partial<StocksSource> = {}) => (args: Record<string, unknown>) =>
  (
    getStocksOver({
      table: async () => rows,
      today: () => "2026-12-08",
      ours: async () => new Map([["MU", "held"]]),
      closes: async () => new Map(),
      full: async (tickers) => tickers.map((t) => `# $${t} (full)`).join("\n\n"),
      ...more,
    })({ runId: "r", userId: "u", accountId: "a", groupId: () => "g" } as never) as unknown as { execute: (a: unknown, o: unknown) => Promise<Reply> }
  ).execute(args, { toolCallId: "t", messages: [] });
const screen = over(table);
const rowsOf = (r: Reply) => r.data.table?.rows ?? [];

describe("get_stocks' filter list", () => {
  it("names every column of the catalog in the description", () => {
    const lines = columnLines();
    for (const key of [...NUMERIC_FIELDS.map((f) => f.key), ...BOOLEAN_FIELDS.map((b) => b.key), "market_cap"])
      expect(lines.match(new RegExp(`\\b${key}\\b`, "g"))?.length ?? 0).toBeGreaterThanOrEqual(1);
    // Neighbours that mean the same share one line: "vs_sma10, vs_sma21, … (% vs that average)".
    expect(lines).toContain("vs_sma10, vs_sma21, vs_sma50, vs_sma150, vs_sma200 (% vs that average, + above)");
  });

  it("reads ranges, yes/no checks and market cap; two on one column both hold", () => {
    const read = readFilters([
      { column: "volume", min: 1 },
      { column: "volume", min: 2, max: 5 },
      { column: "sma200_rising", is: true },
      { column: "market_cap", min: 1e9 },
    ]);
    expect(read).toEqual({ ranges: { volume: { min: 2, max: 5 } }, booleans: { sma200_rising: true }, marketCap: { min: 1e9, max: undefined }, problems: [] });
  });

  it("names what it can't read, with the fix", () => {
    expect(readFilters([{ column: "pe_ratio", min: 1 }]).problems).toEqual(["pe_ratio is not a column: name one from the list."]);
    expect(readFilters([{ column: "volume" }]).problems).toEqual(["volume is a number: give it min, max or both, not is."]);
    expect(readFilters([{ column: "sma50_rising", min: 1 }]).problems).toEqual(["sma50_rising is yes/no: give it is (true or false), not min or max."]);
    expect(readFilters([{ column: "sma50_rising", is: true }, { column: "sma50_rising", is: false }]).problems).toEqual(["sma50_rising is asked both true and false: give it once."]);
    expect(readFilters([{ column: "rsi", min: 70 }, { column: "rsi", max: 30 }]).problems).toEqual(["rsi has min 70 above max 30: nothing can match."]);
  });
});

describe("get_stocks", () => {
  it("answers a screen with one stock table: the market columns, ours on each, and a column for what it sorted on", async () => {
    const r = await screen({ filters: [{ column: "volume", min: 0.5 }, { column: "sma200_rising", is: true }] });
    expect(r.ok).toBe(true);
    expect(r.summary).toBe("2 of 3 match (volume ≥ 0.5; sma200_rising true).");
    expect(rowsOf(r).map((x) => [x.ticker, x.status, x.volume])).toEqual([["PANW", "", 1.05], ["MU", "held", 0.84]]);
    // Volume is a market column; the sort's strength_rank is added to the row.
    expect(r.data.table!.extraColumns).toEqual([{ key: "strength_rank", label: "Strength rank" }]);
    // The run page draws the same rows in its one table: the stock first, the column by its name, the names last.
    expect(r.data.items[0].kind).toBe("table");
    expect(r.data.items[0].columns![0]).toBe("Ours");
    expect(r.data.items[0].columns!.slice(-2)).toEqual(["Strength rank", "Industry"]);
    expect(r.data.items[0].rows!.map((x) => x.ticker)).toEqual(["PANW", "MU"]);
    expect(r.data.text.split("\n").slice(0, 4)).toEqual([
      "2 of 3 match (volume ≥ 0.5; sma200_rising true).",
      "As of the Dec 7 close.",
      "Stocks (2)",
      "Stock | Ours | Industry | Price | Day | Volume | 5-day | vs S&P, 1-month | vs S&P, 3-month | vs 20-day | vs 50-day | Off 52w high | Mkt cap | Next report | strength_rank",
    ]);
    expect(r.data.text).toContain("\nMU | held | Semiconductors & Semiconductor Equipment | $100.00");
  });

  it("sorts by market cap and by a column, and refuses a sort it doesn't have", async () => {
    expect(rowsOf(await screen({ sort_by: "market_cap" }))[0].ticker).toBe("NVDA");
    expect(rowsOf(await screen({ sort_by: "volume", sort: "asc" }))[0].ticker).toBe("MU");
    const r = await screen({ sort_by: "pe_ratio" });
    expect(r.data.items).toEqual([{ kind: "generic", text: r.summary }]);
    expect(r.summary).toBe("Nothing read. sort_by pe_ratio is not a number column: name one from the list, or market_cap.");
  });

  it("filters the trend word", async () => {
    expect(rowsOf(await screen({ trends: ["UPTREND", "BROKEN"] })).map((s) => s.ticker)).toEqual(["PANW", "MU"]);
  });

  it("filters by GICS industry group and industry by name, and counts the stocks with none yet", async () => {
    const withNew = over([...table, stock("NEWCO", { volumeRatio: 3, strengthRank: 50, sma200Rising: true, trend: "UPTREND" }, 1e9, null)]);
    const r = await withNew({ industry_groups: ["semiconductors and semiconductor equipment"] });
    expect(rowsOf(r).map((s) => [s.ticker, s.industry])).toEqual([["MU", "Semiconductors & Semiconductor Equipment"], ["NVDA", "Semiconductors & Semiconductor Equipment"]]);
    expect(r.data.text).toContain("Not classified yet, so no sector, group or industry to check: 1 more that matched every other filter.");
    expect(rowsOf(await withNew({ industries: ["Software"] })).map((s) => s.ticker)).toEqual(["PANW"]);
  });

  it("refuses a name that isn't a GICS group or industry, with the list", async () => {
    const r = await screen({ industries: ["AI Infrastructure"] });
    expect(r.summary).toContain("AI Infrastructure is not a GICS industry.");
    expect(r.summary).toContain("Information Technology: Software & Services (IT Services; Software)");
  });

  it("says what it left out: a match on the exclude list by name, and ours when asked", async () => {
    const r = await screen({ exclude: ["MU", "NVDA"], filters: [{ column: "sma200_rising", is: true }] });
    expect(rowsOf(r).map((s) => s.ticker)).toEqual(["PANW"]);
    expect(r.data.text).toContain("Left out as asked (exclude): MU.");
    expect(rowsOf(await screen({ ours: "leave_out" })).map((s) => s.ticker)).toEqual(["PANW", "NVDA"]);
  });

  it("reads named stocks a row each, and in full at depth full; full with no names is refused", async () => {
    const line = await screen({ tickers: ["mu", "$NVDA", "ZZZZ"] });
    expect(rowsOf(line).map((s) => s.ticker)).toEqual(["NVDA", "MU"]);
    expect(line.data.text).toContain("No row in the screen table: ZZZZ (not listed, or too new for a chart).");
    const full = await screen({ tickers: ["MU"], depth: "full" });
    expect(full.data.text).toBe("# $MU (full)");
    expect(rowsOf(full).map((s) => s.ticker)).toEqual(["MU"]);
    expect((await screen({ depth: "full" })).summary).toBe("Nothing read. depth full reads stocks by name: give tickers.");
  });

  it("in the session, Price and Day are the live quote's, and a filter on the day's move reads today's movers", async () => {
    const live = over(table, {
      live: {
        now: () => new Date("2026-12-08T16:00:00Z"),
        movers: async () => ({ moves: new Map([["MU", { price: 108, dayPct: 8 }]]), error: null }),
        quotes: async () => new Map([["MU", { price: 107.5, dayPct: 7.5, at: "2026-12-08T16:00:00.000Z" }]]),
      },
    });
    const r = await live({ filters: [{ column: "move_today", min: 5 }] });
    expect(rowsOf(r).map((s) => [s.ticker, s.price, s.dayPct])).toEqual([["MU", 107.5, 7.5]]);
    expect(r.data.table!.closeOf).toBe("2026-12-07");
    expect(r.data.text).toContain("the other numbers as of the Dec 7 close.");
  });
});

describe("stockRowFromScreen", () => {
  it("writes a screen row in the stock row's units: the price against the high, the 20-day from the closes, the days to the report", () => {
    const closes = Array.from({ length: 20 }, () => 80);
    const row = stockRowFromScreen(stock("MU", { pctFromHigh52: 12.5, vsSma50: 4, strength1M: 3, nextReportDate: "2026-12-17" }), { ours: "watching", today: "2026-12-08", closes20: closes });
    expect(row).toMatchObject({ ticker: "MU", status: "watching", offHighPct: -12.5, vs50dPct: 4, vsSpy1M: 3, vs20dPct: 25, nextReport: "2026-12-17", reportDays: 9, marketCap: 5e9 });
    expect(stockRowFromScreen(stock("MU", {}), { ours: null, today: "2026-12-08", closes20: closes.slice(1) }).vs20dPct).toBeNull();
  });
});
