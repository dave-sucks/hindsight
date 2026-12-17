/**
 * One shape each (ER-150, T-53): a thesis is written to the model by the row's builder, a stock by the stock table's
 * writer, a position by the position's writer, a trade by the trade line's writer. Each writer's own words live in its one file. This test fails when code
 * anywhere else writes one of those words, which means it writes a thesis, a stock or a trade another way: use the
 * writer instead (`rowForModel`, `stockTableLines` / `stockLines`, `proposalLine` / `proposalsText` / `proposalsTable`).
 *
 * Never widen it to let a change through. A new home for a shape's words is a second copy of the shape: fold it into the
 * writer.
 */
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";
import { openingOrderRow, positionRow, replayTool, thesisRow, REPLAY_ANALYST_ID, REPLAY_USER_ID } from "@/lib/replay";

const ROOT = join(__dirname, "..", "..");
const SCANNED = ["lib", "app", "components"];

/** Each shape's writer and the words only it writes, as they stand in its code. */
const SHAPES = [
  {
    shape: "a trade",
    home: "lib/agent/proposal-line.ts",
    // A waiting trade's history and a fill are the trade writer's too (ER-150 final review, items 2 and 4).
    words: ["`would realize ${", '"Made, lost or would realize"', "`waiting for the owner${", "times since ${day(", "filled at ${money("],
  },
  {
    shape: "a stock",
    home: "lib/agent/stock-table.ts",
    words: ['label: "Waiting for you"', 'key: "position", label: "Position"', 'label: "Since"'],
  },
  {
    // A position, open or sold, wherever an agent reads one: the stock table's Position cell, the one-stock read, a recent
    // sale, get_stocks' history, place_trade's size, the snapshot's sales (position-line.ts).
    shape: "a position",
    home: "lib/agent/position-line.ts",
    words: ["sh at ${money(p.avgCost)}", "most in one stock, which limits new buys and adds", "high since we bought ${money(high)}", "${signed0(today)} on the day", "made +${money0("],
  },
  {
    shape: "a thesis",
    home: "lib/agent/row-for-model.ts",
    words: ['key: "proposal_waiting"', 'key: "conviction_rationale"', 'key: "said"', 'key: "belief"'],
  },
] as const;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === "generated" || name === "__fixtures__" || name.startsWith(".")) return [];
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** A file's code without its comments: a comment may name a shape's words. */
const code = (path: string) =>
  readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const SOURCES = SCANNED.flatMap((d) => files(join(ROOT, d))).map((path) => ({ file: relative(ROOT, path), text: code(path) }));

describe("one shape each (ER-150)", () => {
  it("reads the code it guards", () => {
    expect(SOURCES.length).toBeGreaterThan(500);
    for (const s of SHAPES) {
      const home = SOURCES.find((f) => f.file === s.home);
      expect([s.home, !!home]).toEqual([s.home, true]);
      for (const w of s.words) expect([s.home, w, home!.text.includes(w)]).toEqual([s.home, w, true]);
    }
  });

  for (const s of SHAPES) {
    it(`writes ${s.shape} in ${s.home} alone`, () => {
      const elsewhere = SOURCES.filter((f) => f.file !== s.home).flatMap((f) => s.words.filter((w) => f.text.includes(w)).map((w) => `${f.file}: ${w}`));
      expect(elsewhere).toEqual([]);
    });
  }
});


/**
 * One list per read (ER-150): a read tool's reply carries its stocks in one list, `stocks`, one row a stock at the one
 * depth the read asked for. A second list beside it, a list of records under another name (`cards`, `theses`,
 * `quiet_theses`, `passed`, `sold_to_review`, `items`) or a new one, is a second shape of the same stocks. Through the
 * real get_stocks on stand-in stocks, at every depth and every way a read picks its stocks.
 */
const SECOND_LISTS = ["cards", "theses", "quiet_theses", "passed", "sold_to_review", "items"] as const;

/** The reply's lists of records: an array of objects, or a table of rows. */
const listsIn = (data: Record<string, unknown>): string[] =>
  Object.entries(data)
    .filter(([, v]) => (Array.isArray(v) && v.some((x) => x != null && typeof x === "object")) || (v != null && typeof v === "object" && !Array.isArray(v) && Array.isArray((v as { rows?: unknown }).rows)))
    .map(([k]) => k);

const NOW = new Date("2026-12-09T22:00:00Z");
const SOLD_AT = new Date("2026-12-09T02:00:00Z");

function seed() {
  const held = positionRow({ id: "pos_aaa", symbol: "AAA", quantity: 20, avgCost: 100, openedAt: new Date("2026-11-02T15:00:00Z") });
  const sold = positionRow({ id: "pos_sss", symbol: "SSS", status: "CLOSED", quantity: 10, avgCost: 50, closePrice: 55, realizedPnl: 50, openedAt: new Date("2026-10-01T14:00:00Z"), closedAt: SOLD_AT, closeReason: "STOP" });
  return {
    thesis: [
      thesisRow({ id: "t_aaa", ticker: "AAA", status: "HOLDING" }),
      thesisRow({ id: "t_bbb", ticker: "BBB", status: "WATCHING" }),
      thesisRow({ id: "t_ppp", ticker: "PPP", status: "PASSED", direction: null }),
      thesisRow({ id: "t_sss", ticker: "SSS", status: "RETIRED", retiredReason: "SOLD", closedAt: SOLD_AT, closeReason: "STOP", updates: [] }),
    ],
    position: [held, sold],
    order: [openingOrderRow(held, "t_aaa"), openingOrderRow(sold, "t_sss")],
  };
}

describe("one list per read (ER-150)", () => {
  it.each([
    ["the book, a line each", {}],
    ["the book at row", { detail: "row" }],
    ["the book in full", { detail: "full" }],
    ["stocks by name", { tickers: ["AAA", "BBB"] }],
    ["stocks by name, a line each", { tickers: ["AAA"], detail: "line" }],
    ["the stocks passed on and retired", { status: ["PASSED", "RETIRED"] }],
    ["the stocks sold", { status: ["SOLD"], detail: "row" }],
    ["the stocks in a situation", { situation: ["just sold"], detail: "row" }],
  ])("get_stocks, %s: its stocks in one list", async (_what, args) => {
    jest.useFakeTimers({ now: NOW, doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    try {
      const { result, crashed } = await replayTool("get-stocks", "getStocks", { seed: seed() as never, args, ctx: { userId: REPLAY_USER_ID, analystId: REPLAY_ANALYST_ID, runMode: "MORNING_PLAN" }, quotes: {} });
      expect(crashed).toBe(false);
      const data = result.data as Record<string, unknown>;
      expect(listsIn(data)).toEqual(["stocks"]);
      for (const k of SECOND_LISTS) expect([k, k in data]).toEqual([k, false]);
    } finally {
      jest.useRealTimers();
    }
  });
});
