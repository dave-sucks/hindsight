jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/agent/gate-rejections", () => ({ recordGateRejection: jest.fn(), resolveGateRejections: jest.fn(), detectGateRejection: jest.fn() }));

import { ABSENT, BOOLEAN_FIELDS, NUMERIC_FIELDS, type ScreenStock } from "@/lib/discovery/stock-screen";
import { columnLines, readFilters, screenStocksOver } from "./screen-stocks";

// PANW: Systems Software; MU and NVDA: Semiconductors; NEWCO not classified yet.
const stock = (ticker: string, values: ScreenStock["values"], marketCap: number | null = 5e9, gicsSubIndustry: string | null = "45301020"): ScreenStock => ({
  ticker, asOf: "2026-12-07", close: 100, marketCap, sector: gicsSubIndustry ? "Information Technology" : null, gicsSubIndustry, values,
});

const table: ScreenStock[] = [
  stock("PANW", { volumeRatio: 1.05, strengthRank: 96, sma200Rising: true, trend: "UPTREND" }, 5e9, "45103020"),
  stock("MU", { volumeRatio: 0.84, strengthRank: 90, sma200Rising: true, trend: "BROKEN" }),
  stock("NVDA", { volumeRatio: 2.5, strengthRank: 28, sma200Rising: false, trend: "DOWNTREND" }, 3e12),
];

type Reply = {
  ok: boolean;
  summary: string;
  data: { matched: number; items: Array<{ kind: string; text?: string; columns?: string[]; rows?: Array<{ ticker: string; cells: string[] }> }>; stocks: { ticker: string; industry: string | null; matched: Record<string, unknown> }[] };
};
const screen = (args: Record<string, unknown>) =>
  (screenStocksOver({ table: async () => table, today: () => "2026-12-08" })({ runId: "r", userId: "u", groupId: () => "g" } as never) as unknown as {
    execute: (a: unknown, o: unknown) => Promise<Reply>;
  }).execute(args, { toolCallId: "t", messages: [] });

describe("screen_stocks' filter list", () => {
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

  it("screens with the list and shows the numbers behind each match", async () => {
    const r = await screen({ filters: [{ column: "volume", min: 0.5 }, { column: "sma200_rising", is: true }] });
    expect(r.ok).toBe(true);
    expect(r.data.matched).toBe(2);
    expect(r.data.stocks.map((s) => s.ticker)).toEqual(["PANW", "MU"]);
    expect(r.data.stocks[0].matched).toEqual({ volume: 1.05, strength_rank: 96 });
    expect(r.summary).toContain("volume ≥ 0.5; sma200_rising true");
  });

  it("sorts by market cap and by a column, and refuses a sort it doesn't have", async () => {
    expect((await screen({ sort_by: "market_cap" })).data.stocks[0].ticker).toBe("NVDA");
    expect((await screen({ sort_by: "volume", sort: "asc" })).data.stocks[0].ticker).toBe("MU");
    const r = await screen({ sort_by: "pe_ratio" });
    expect(r.data.matched).toBe(0);
    expect(r.summary).toBe("Nothing screened. sort_by pe_ratio is not a number column: name one from the list, or market_cap.");
  });

  it("filters the trend word", async () => {
    expect((await screen({ trends: ["UPTREND", "BROKEN"] })).data.stocks.map((s) => s.ticker)).toEqual(["PANW", "MU"]);
  });

  it("filters by GICS industry group and industry by name, shows each stock's industry, and counts the stocks with none yet", async () => {
    const withNew = [...table, stock("NEWCO", { volumeRatio: 3, strengthRank: 50, sma200Rising: true, trend: "UPTREND" }, 1e9, null)];
    const over = (args: Record<string, unknown>) =>
      (screenStocksOver({ table: async () => withNew, today: () => "2026-12-08" })({ runId: "r", userId: "u", groupId: () => "g" } as never) as unknown as {
        execute: (a: unknown, o: unknown) => Promise<Reply>;
      }).execute(args, { toolCallId: "t", messages: [] });
    const r = await over({ industry_groups: ["semiconductors and semiconductor equipment"] });
    expect(r.data.stocks.map((s) => [s.ticker, s.industry])).toEqual([["MU", "Semiconductors & Semiconductor Equipment"], ["NVDA", "Semiconductors & Semiconductor Equipment"]]);
    expect(r.summary).toContain("1 more matched every other filter but have no industry yet");
    const shown = r.data.items.find((i) => i.kind === "table")!;
    expect(shown.columns!.slice(-2)).toEqual(["Sector", "Industry"]);
    expect((await over({ industries: ["Software"] })).data.stocks.map((s) => s.ticker)).toEqual(["PANW"]);
  });

  it("refuses a name that isn't a GICS group or industry, with the list", async () => {
    const r = await screen({ industries: ["AI Infrastructure"] });
    expect(r.data.matched).toBe(0);
    expect(r.summary).toContain("AI Infrastructure is not a GICS industry.");
    expect(r.summary).toContain("Information Technology: Software & Services (IT Services; Software)");
  });

  it("says what it hid: a match on the exclude list by name", async () => {
    const r = await screen({ exclude: ["MU", "NVDA"], filters: [{ column: "sma200_rising", is: true }] });
    expect(r.data.stocks.map((s) => s.ticker)).toEqual(["PANW"]);
    expect(r.summary).toContain("Hidden though they matched, as you asked (exclude): MU.");
  });
});

describe("screen_stocks on the run page and to the model", () => {
  type Built = { execute: (a: unknown, o: unknown) => Promise<Reply>; toModelOutput: (o: { output: Reply; input: unknown }) => { type: string; value: Reply } };
  const built = screenStocksOver({ table: async () => table, today: () => "2026-12-08" })({ runId: "r", userId: "u", groupId: () => "g" } as never) as unknown as Built;
  const args = { filters: [{ column: "volume", min: 0.5 }] };

  it("draws each column by its label, the numbers before the sector and industry", async () => {
    const r = await built.execute(args, { toolCallId: "t", messages: [] });
    const page = r.data.items.find((i) => i.kind === "table")!;
    expect(page.columns).toEqual(["Close", "Mkt cap", "Volume", "Strength rank", "Sector", "Industry"]);
    // What the screen can't see is the model's to read, not a paragraph on the page.
    expect(r.data.items.some((i) => i.text === ABSENT)).toBe(false);
  });

  it("hands the model the reply it always read: the rows under their filter keys, the page's table left out", async () => {
    const r = await built.execute(args, { toolCallId: "t", messages: [] });
    const sent = built.toModelOutput({ output: r, input: args }).value as Reply & { data: Record<string, unknown> };
    expect(Object.keys(sent.data)).toEqual(["items", "asOf", "total", "matched", "stocks", "absent"]);
    expect(sent.data.items.find((i) => i.kind === "table")!.columns).toEqual(["Close", "Mkt cap", "Sector", "Industry", "volume", "strength_rank"]);
    expect(sent.data.items.at(-1)).toEqual({ kind: "generic", text: ABSENT });
  });
});
