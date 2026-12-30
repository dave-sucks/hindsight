/**
 * get-stocks.passed.replay.test.ts — a thesis passed on or retired, read by
 * every agent the same way (docs/plans/TOOLS.md §2, T-31): a line of the one
 * stock table (positions design, PR 7c), its Status how and why it ended, its
 * Since the move since that day's close against the S&P. The Portfolio Manager and the look back read it
 * through the one schema, on the account; until PR 2 their read had no
 * status. Stand-in stocks and prices.
 *
 * Through the real get_stocks execute and its real model-output hook.
 */
import { replayTool, thesisRow, thesisUpdateRow, REPLAY_USER_ID } from "@/lib/replay";

const NOW = new Date("2026-12-09T22:00:00Z");
const day = (date: string, close: number, ticker: string) => ({ id: `${ticker}_${date}`, ticker, date, open: close, close, high: close, low: close, volume: 1_000_000 });

function seed() {
  return {
    thesis: [
      // A pass is written as production writes it: no closedAt, and an updatedAt a later edit moved (record-thesis.ts).
      thesisRow({ id: "t_axgn", ticker: "AXGN", status: "PASSED", direction: null, closedAt: null, updatedAt: new Date("2026-12-08T15:00:00Z") }),
      thesisRow({ id: "t_bbb", ticker: "BBB", status: "RETIRED", retiredReason: "SOLD", closedAt: new Date("2026-11-20T16:00:00Z"), closeReason: "Sold at the floor." }),
      // An older pass, its updatedAt newer than the sale's close: still after the sale.
      thesisRow({ id: "t_ddd", ticker: "DDD", status: "PASSED", direction: null, closedAt: null, updatedAt: new Date("2026-12-07T15:00:00Z") }),
      thesisRow({ id: "t_live", ticker: "CCC", status: "WATCHING" }),
    ],
    // The date of a pass or a drop is its status change's Activity line (stock-table-load.ts, endedOn).
    thesisUpdate: [
      thesisUpdateRow({ id: "u_axgn", thesisId: "t_axgn", type: "STATUS_CHANGE", timestamp: new Date("2026-12-01T16:00:00Z"), rationale: "Too extended after the run. A pullback would change it.", fieldChanges: { status: { from: "WATCHING", to: "PASSED" } } }),
      thesisUpdateRow({ id: "u_bbb", thesisId: "t_bbb", type: "STATUS_CHANGE", timestamp: new Date("2026-11-20T16:00:00Z"), rationale: "Sold at the floor.", fieldChanges: { status: { from: "HOLDING", to: "RETIRED" }, retiredReason: { to: "SOLD" } } }),
      thesisUpdateRow({ id: "u_ddd", thesisId: "t_ddd", type: "STATUS_CHANGE", timestamp: new Date("2026-11-10T16:00:00Z"), rationale: "No edge.", fieldChanges: { status: { from: "WATCHING", to: "PASSED" } } }),
    ],
    dailyPrice: [
      day("2026-11-19", 50, "BBB"), day("2026-12-09", 40, "BBB"),
      day("2026-11-09", 10, "DDD"), day("2026-12-09", 11, "DDD"),
      day("2026-11-30", 20, "AXGN"), day("2026-12-09", 25, "AXGN"),
      day("2026-11-09", 600, "SPY"), day("2026-11-19", 600, "SPY"), day("2026-11-30", 600, "SPY"), day("2026-12-09", 612, "SPY"),
    ],
  };
}

async function read(args: Record<string, unknown>, ctx: Record<string, unknown>) {
  jest.useFakeTimers({ now: NOW, doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  try {
    const { result, crashed, loaded } = await replayTool("get-stocks", "getStocks", { seed: seed() as never, args, ctx: { userId: REPLAY_USER_ID, analystId: undefined, ...ctx }, quotes: {} });
    if (crashed) throw new Error(`get_stocks crashed: ${JSON.stringify(result).slice(0, 1500)}`);
    // From the module this case loaded: one loaded out here would keep this case's database for every case after it.
    const { thesesForModel } = loaded as typeof import("@/lib/agent/tools/get-stocks");
    // What the model's text is written from (thesesText): the read at its depth.
    return { summary: (result as { summary?: string }).summary, data: thesesForModel(result.data as Record<string, unknown>, args as never) };
  } finally {
    jest.useRealTimers();
  }
}

describe.each([
  ["the Portfolio Manager", { runMode: "PORTFOLIO_MANAGER", subject: "account" }],
  ["the look back", { runMode: "LOOK_BACK", subject: "account" }],
  ["a morning run", { runMode: "MORNING_PLAN" }],
])("%s reads the theses passed on or retired", (_who, ctx) => {
  const lines = (data: Record<string, unknown>) => ((data.stocks as string[] | undefined) ?? []).filter((l) => /^[A-Z]+ \| /.test(l));
  const cell = (line: string | undefined, i: number) => line?.split(" | ")[i];

  it("as lines of the one table: Status says how it ended, Since the day, then the move since that day's close and the S&P", async () => {
    const { summary, data } = await read({ status: ["PASSED", "RETIRED"] }, ctx);
    const got = lines(data);
    expect(got.map((l) => cell(l, 0)).sort()).toEqual(["AXGN", "BBB", "DDD"]);
    expect((data.stocks as string[])[1]).toBe("Theses (3)");
    const of = (t: string) => got.find((l) => l.startsWith(`${t} | `));
    expect(cell(of("AXGN"), 1)).toBe("passed");
    expect(cell(of("BBB"), 1)).toBe("sold");
    expect(cell(of("DDD"), 1)).toBe("passed");
    // The day it ended, that day's last close (or the one before it), and the S&P over the same days; no price now (no quote here), so no move.
    expect(of("AXGN")).toMatch(/ \| Dec 1 \| (?:[+−-][\d.]+%|—) \| \+2\.0% \| /);
    expect(of("BBB")).toMatch(/ \| Nov 20 \| (?:[+−-][\d.]+%|—) \| \+2\.0% \| /);
    expect(of("DDD")).toMatch(/ \| Nov 10 \| (?:[+−-][\d.]+%|—) \| \+2\.0% \| /);
    expect(summary).toMatch(/^3 stocks: 0 held, 0 watching, 2 passed, 1 retired/);
    // A live stock is not among them: the read asked only for the ended ones. No line in another format.
    expect(JSON.stringify(data)).not.toContain("CCC");
    expect(data.passed).toBeUndefined();
  });

  it("reads a thesis named by its id at whatever status it has, with no status asked", async () => {
    const { summary, data } = await read({ ids: ["t_bbb"] }, ctx);
    expect(summary).toBe("1 stock: 0 held, 0 watching, 1 retired.");
    expect(JSON.stringify(data)).toContain("BBB");
  });

  it("asks for one way a stock ended: SOLD is the retired ones that were sold, and nothing else", async () => {
    const { data } = await read({ status: ["SOLD"] }, ctx);
    expect(lines(data).map((l) => cell(l, 0))).toEqual(["BBB"]);
    expect(cell(lines(data)[0], 1)).toBe("sold");
  });

  it("follows limit, newest ended first, and says how many more: the newest pass is kept, not cut behind the sales", async () => {
    const { data } = await read({ status: ["PASSED", "RETIRED"], limit: 1 }, ctx);
    expect(lines(data).map((l) => cell(l, 0))).toEqual(["AXGN"]);
    expect(String(data.left_out)).toMatch(/^2 more stocks match this read/);
  });

  it("keeps the live stocks' room apart: the limit cuts the quiet watches and the ended ones each, never one for the other", async () => {
    const { data } = await read({ status: ["WATCHING", "PASSED", "RETIRED"], limit: 1 }, ctx);
    expect(lines(data).map((l) => cell(l, 0))).toEqual(["CCC", "AXGN"]);
    expect(String(data.left_out)).toMatch(/^2 more stocks match this read/);
  });

  it("since filters on the same date", async () => {
    const { data } = await read({ status: ["PASSED"], since: "2026-11-15" }, ctx);
    expect(lines(data).map((l) => cell(l, 0))).toEqual(["AXGN"]);
  });
});
