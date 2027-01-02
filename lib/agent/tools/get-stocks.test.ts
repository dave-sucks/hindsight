jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/agent/gate-rejections", () => ({ recordGateRejection: jest.fn(), resolveGateRejections: jest.fn(), detectGateRejection: jest.fn() }));

import { BOOLEAN_FIELDS, NUMERIC_FIELDS, type ScreenStock } from "@/lib/discovery/stock-screen";
import type { StockTable } from "@/lib/agent/stock-table";
import { marketCells, type MarketFacts } from "@/lib/agent/stock-table-load";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { columnLines, getStocksOver, readFilters, type StocksSource } from "./get-stocks";

// PANW: Systems Software; MU and NVDA: Semiconductors; NEWCO not classified yet.
const stock = (ticker: string, values: ScreenStock["values"], marketCap: number | null = 5e9, gicsSubIndustry: string | null = "45301020"): ScreenStock => ({
  ticker, asOf: "2026-12-07", close: 100, marketCap, sector: gicsSubIndustry ? "Information Technology" : null, gicsSubIndustry, values,
});

const table: ScreenStock[] = [
  stock("PANW", { volumeRatio: 1.05, strengthRank: 96, sma200Rising: true, trend: "UPTREND", daysSinceHigh: 10, baseDays: 24, baseDepthPct: 12.3 }, 5e9, "45103020"),
  stock("MU", { volumeRatio: 0.84, strengthRank: 90, sma200Rising: true, trend: "BROKEN" }),
  stock("NVDA", { volumeRatio: 2.5, strengthRank: 28, sma200Rising: false, trend: "DOWNTREND" }, 3e12),
];

type Item = { kind: string; text?: string; columns?: string[]; rows?: Array<{ ticker?: string }> };
type Reply = { ok: boolean; summary: string; data: { text: string; table?: StockTable; items: Item[] } };

/** A stand-in snapshot: 21 closes at 80, the 50-day at 96, the 52-week high at 114.29, normal volume 1M. */
const SNAP = {
  asOf: "2026-12-07",
  sma: { 20: 80, 50: 96, 150: null, 200: null },
  high20: 100, low20: 80, high52w: 114.29, low52w: 60,
  volumeAvg20: 1_000_000,
  closes: Array.from({ length: 21 }, () => 80),
  rsVsSpy: { "1M": 3, "3M": 5, "6M": null },
  gaps: [], atr14: 2,
} as unknown as IndicatorSnapshot;

/** Each stock's market facts as its one source gives them: the close at $100 (after the bell), the snapshot, the listing's cap. */
const factsOf = (rows: ScreenStock[]) => async (tickers: string[]) =>
  new Map(
    tickers.map((t) => {
      const r = rows.find((x) => x.ticker === t);
      const facts: MarketFacts = { price: r?.close ?? 50, priceAt: "2026-12-07T21:00:00.000Z", dayPct: 1, dayVolume: null, snap: SNAP, marketCap: r?.marketCap ?? null, industry: r ? "Semiconductors & Semiconductor Equipment" : null };
      return [t, facts] as const;
    }),
  );

/** The tool over a stand-in source: the table, MU held by Case Analyst, after the bell; no movers unless given. */
const over = (rows: ScreenStock[], more: Partial<StocksSource> = {}) => (args: Record<string, unknown>) =>
  (
    getStocksOver({
      table: async (tickers) => (tickers ? rows.filter((r) => tickers.includes(r.ticker)) : rows),
      today: () => "2026-12-08",
      now: () => new Date("2026-12-08T01:00:00Z"),
      ours: async () => new Map([["MU", { status: "held", analyst: "Case Analyst" }]]),
      market: factsOf(rows),
      full: async (tickers) => ({ text: tickers.map((t) => `# $${t} (full)`).join("\n\n"), stocks: [] }),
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
  it("answers a screen with one stock table: the market columns from their one writer, ours on each with its analyst, and a column for what it sorted on", async () => {
    const r = await screen({ filters: [{ column: "volume", min: 0.5 }, { column: "sma200_rising", is: true }] });
    expect(r.ok).toBe(true);
    expect(r.summary).toBe("2 of 3 in the Dec 7 close's table match (volume ≥ 0.5; sma200_rising true).");
    expect(rowsOf(r).map((x) => [x.ticker, x.status, x.analyst])).toEqual([["PANW", "", null], ["MU", "held", "Case Analyst"]]);
    // The market cells are the one writer's (marketCells), off the facts it was given.
    expect(rowsOf(r)[1]).toMatchObject({ price: 100, vs21dPct: 25, offHighPct: expect.closeTo(-12.5, 1), vsSpy1M: 3, marketCap: 5e9 });
    // Volume is a market column; how long since its high and the sort's strength_rank are added to the row.
    expect(r.data.table!.extraColumns!.map((c) => c.key)).toEqual(["days_since_high", "strength_rank"]);
    expect(r.data.items[0].kind).toBe("table");
    expect(r.data.items[0].rows!.map((x) => x.ticker)).toEqual(["PANW", "MU"]);
    expect(r.data.text).toContain("vs 21-day | vs 50-day | vs 200-day | Off 52w high | Last leg, 3-month | Off 20-day high | Daily range | Base");
    expect(r.data.text).not.toContain("vs 20-day");
  });

  it("says on every screened row how long since the high, a dash with none, and the base once, in its own column; a plain read by name doesn't", async () => {
    const r = await screen({ trends: ["UPTREND", "BROKEN"], filters: [{ column: "strength_rank", min: 80 }] });
    expect(rowsOf(r).map((x) => [x.ticker, ...x.extra!])).toEqual([["PANW", "10", "96"], ["MU", "—", "90"]]);
    expect(r.data.text).toContain("| days_since_high | strength_rank");
    const inBase = await screen({ filters: [{ column: "base_days", min: 20 }] });
    expect(inBase.data.table!.extraColumns!.map((c) => c.key)).toEqual(["days_since_high", "strength_rank"]);
    // Named stocks narrowed by a screen's filter are a screen too; one with no screen row is dashes, so its cells keep their columns.
    const named = await screen({ tickers: ["PANW", "ZZZZ"], sort_by: "volume" });
    expect(rowsOf(named).map((x) => [x.ticker, ...x.extra!])).toEqual([["PANW", "10"], ["ZZZZ", "—"]]);
    expect(rowsOf(await screen({ tickers: ["PANW"], trends: ["UPTREND"] }))[0].extra).toEqual(["10"]);
    expect((await screen({ tickers: ["PANW"] })).data.table!.extraColumns).toBeUndefined();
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

  it("reads named stocks a row each, and in full at depth full after their rows; full with no names is refused", async () => {
    const line = await screen({ tickers: ["mu", "$NVDA", "ZZZZ"] });
    // ZZZZ has no screen row and nothing was filtered: it is still its row, from its market facts.
    expect(rowsOf(line).map((s) => s.ticker)).toEqual(["NVDA", "MU", "ZZZZ"]);
    const filtered = await screen({ tickers: ["MU", "ZZZZ"], filters: [{ column: "volume", min: 0.9 }] });
    expect(filtered.data.text).toContain("Named, and not matching: MU.");
    expect(filtered.data.text).toContain("No row in the screen table: ZZZZ (not listed, or too new for a chart).");
    const full = await screen({ tickers: ["MU"], detail: "full" });
    expect(full.data.text.endsWith("\n\n# $MU (full)")).toBe(true);
    expect(full.data.text).toMatch(/^Prices as of /);
    expect(rowsOf(full).map((s) => s.ticker)).toEqual(["MU"]);
    expect((await screen({ detail: "full" })).summary).toBe("Nothing read. A screen at full reads stocks by name: give tickers.");
  });

  it("at full, one of our stocks named by id gets its market whole as one named by ticker does, up to 10; a list gets none", async () => {
    const asked: string[][] = [];
    const book = (tickers: string[]) =>
      over(table, {
        our: (async () => ({ summary: "", data: { stocks: { rows: tickers.map((ticker) => ({ ticker })) } }, sources: [] })) as never,
        full: async (named) => (asked.push(named), { text: named.map((t) => `# $${t} (full)`).join("\n\n"), stocks: [] }),
      });
    const marketOf = (r: Reply) => (r.data as unknown as { market?: string }).market;
    const mu = book(["MU"]);
    expect(marketOf(await mu({ ids: ["t_mu"], detail: "full" }))).toBe("# $MU (full)");
    expect(marketOf(await mu({ tickers: ["MU"], detail: "full" }))).toBe("# $MU (full)");
    expect(asked).toEqual([["MU"], ["MU"]]);

    const many = Array.from({ length: 12 }, (_, i) => `T${i}`);
    await book(many)({ ids: many.map((t) => `t_${t}`), detail: "full" });
    expect(asked.pop()).toEqual(many.slice(0, 10));

    // Below full, and a list at full (the book, or a part of it), no stock was named for its market.
    asked.length = 0;
    for (const args of [{ ids: ["t_mu"], detail: "row" }, { detail: "full" }, { ids: [], detail: "full" }, { analyst: "Case Analyst", detail: "full" }, { status: ["HOLDING"], detail: "full" }, { playbook: "Breakout", detail: "full" }, { situation: ["Review"], detail: "full" }])
      expect(marketOf(await mu(args))).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it("says why a named stock ended once, under the rows and before it in full; a filter that drops the stock drops it too", async () => {
    const ended = over(table, { ours: async (_, named) => new Map(named.map((t) => [t, { status: "passed", analyst: "Case Analyst", why: "2026-12-01: It is being bought." }])) });
    const why = "Why PANW is passed (Case Analyst), 2026-12-01: It is being bought.";
    const full = await ended({ tickers: ["PANW"], detail: "full" });
    expect(full.data.text.split(why)).toHaveLength(2);
    expect(full.data.text.indexOf("PANW | passed")).toBeLessThan(full.data.text.indexOf(why));
    expect(full.data.text.indexOf(why)).toBeLessThan(full.data.text.indexOf("# $PANW (full)"));
    expect(full.summary).toBe("1 stock.");
    expect((await ended({ tickers: ["MU", "PANW"], filters: [{ column: "volume", min: 1 }] })).data.text.match(/^Why \w+/gm)).toEqual(["Why PANW"]);
  });

  it("shows every stock named, however many, and calls one not matching only when a filter left it out; at full the rows and the full text are the same stocks", async () => {
    const many = Array.from({ length: 30 }, (_, i) => stock(`T${String(i).padStart(2, "0")}`, { strengthRank: i }, 1e9 * (30 - i)));
    const named = over(many);
    const line = await named({ tickers: many.map((s) => s.ticker) });
    expect(rowsOf(line)).toHaveLength(30);
    expect(line.data.text).not.toContain("not matching");
    // 12 named in full, the smallest first: the first 10 asked are the rows and the full text, in the rows' order; the other 2 are said.
    const asked = many.map((s) => s.ticker).reverse().slice(0, 12);
    const full = await named({ tickers: asked, detail: "full" });
    const shown = rowsOf(full).map((s) => s.ticker as string);
    expect([...shown].sort()).toEqual(asked.slice(0, 10).sort());
    expect(full.data.text).toContain(shown.map((t) => `# $${t} (full)`).join("\n\n"));
    expect(full.data.text).toContain(`Not read in full: ${asked.slice(10).join(", ")} (up to 10 a call).`);
  });

  it("draws every fact but the count on the page, and says a stock left out as asked once", async () => {
    const r = await screen({ tickers: ["MU", "PANW"], exclude: ["MU"] });
    expect(rowsOf(r).map((s) => s.ticker)).toEqual(["PANW"]);
    expect(r.data.items.filter((i) => i.kind === "generic").map((i) => i.text)).toEqual(["Left out as asked (exclude): MU."]);
    expect(r.data.text).not.toContain("not matching");
  });

  it("reads a whole-market filter on the day's move from the close's table and says which close; a named stock is filtered on the move its row shows", async () => {
    const closes = [stock("MU", { changePct: 6 }), stock("PANW", { changePct: 0.2 }, 5e9, "45103020")];
    const inSession = over(closes, { now: () => new Date("2026-12-08T16:00:00Z") });
    const r = await inSession({ filters: [{ column: "move_today", min: 5 }] });
    expect(rowsOf(r).map((s) => s.ticker)).toEqual(["MU"]);
    expect(r.summary).toBe("1 of 2 in the Dec 7 close's table match (move_today ≥ 5).");
    // Named: each stock's live move (1% in the stand-in), the one its row shows, never the close's.
    const named = await inSession({ tickers: ["MU", "PANW"], filters: [{ column: "move_today", min: 0.5 }] });
    expect(rowsOf(named).map((s) => s.ticker).sort()).toEqual(["MU", "PANW"]);
  });
});

describe("the market columns' one writer", () => {
  it("writes every move as the price now against its level: the 21-day from the last 21 closes, the 50-day and the high from the snapshot, the days to the report", () => {
    const facts: MarketFacts = { price: 100, priceAt: null, dayPct: 1, dayVolume: null, snap: SNAP, marketCap: 5e9, industry: "Software", report: "2026-12-17" };
    expect(marketCells(facts, new Date("2026-12-08T15:00:00Z"))).toMatchObject({ price: 100, vs21dPct: 25, vs50dPct: expect.closeTo(4.17, 1), offHighPct: expect.closeTo(-12.5, 1), vsSpy1M: 3, nextReport: "2026-12-17", reportDays: 9, marketCap: 5e9 });
    // A calendar that couldn't be read says so; nothing scheduled is no date.
    expect(marketCells({ ...facts, report: null }, new Date("2026-12-08T15:00:00Z"))).toMatchObject({ nextReport: null, reportNotRead: true });
    expect(marketCells({ ...facts, report: undefined }, new Date("2026-12-08T15:00:00Z")).reportNotRead).toBeUndefined();
    // Fewer than 21 closes: no 21-day.
    expect(marketCells({ ...facts, snap: { ...SNAP, closes: SNAP.closes.slice(1) } }, new Date()).vs21dPct).toBeNull();
  });
});
