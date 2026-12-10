/**
 * get-theses.passed.replay.test.ts — a stock passed on or dropped, read by
 * every agent the same way (docs/plans/TOOLS.md §2, T-31): one line, the day
 * and why, that day's close, the move since and the S&P since
 * (lib/agent/passed-line.ts). The Portfolio Manager and the look back read it
 * through the one schema, on the account; until PR 2 their read had no
 * status. Stand-in stocks and prices.
 *
 * Through the real get_theses execute and its real model-output hook.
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
    // The date of a pass or a drop is its status change's Activity line (passed-line.ts, endedOn), live and replay.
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
    const { result, crashed } = await replayTool("get-theses", "getTheses", { seed: seed() as never, args, ctx: { userId: REPLAY_USER_ID, analystId: undefined, ...ctx }, quotes: {} });
    if (crashed) throw new Error(`get_theses crashed: ${JSON.stringify(result).slice(0, 1500)}`);
    console.log("DBG", JSON.stringify(result).slice(0, 400));
    const { getTheses } = await import("@/lib/agent/tools/get-theses");
    const tool = getTheses({ runId: "r", userId: REPLAY_USER_ID, ...ctx } as never) as unknown as {
      toModelOutput: (o: { toolCallId: string; input: unknown; output: unknown }) => { value: { summary?: string; data: Record<string, unknown> } };
    };
    return tool.toModelOutput({ toolCallId: "c1", input: args, output: result }).value;
  } finally {
    jest.useRealTimers();
  }
}

describe.each([
  ["the Portfolio Manager", { runMode: "PORTFOLIO_MANAGER", subject: "account" }],
  ["the look back", { runMode: "LOOK_BACK", subject: "account" }],
  ["a morning run", { runMode: "MORNING_PLAN" }],
])("%s reads the stocks passed on or dropped", (_who, ctx) => {
  it("as one line each, newest first: the day and why, that day's close, the move since and the S&P since", async () => {
    const { data } = await read({ status: ["PASSED", "RETIRED"] }, ctx);
    const passed = data.passed as string[];
    expect(passed[0]).toMatch(/^3 stocks passed on or dropped, newest first/);
    expect(passed.slice(1)).toEqual([
      'AXGN · passed Dec 1 at $20.00, Nov 30\'s close · Replay Analyst · "Too extended after the run." · $25.00 at Dec 9\'s close, +25.0% since; S&P +2.0% · id t_axgn',
      'BBB · sold Nov 20 at $50.00, Nov 19\'s close · Replay Analyst · "Sold at the floor." · $40.00 at Dec 9\'s close, −20.0% since; S&P +2.0% · id t_bbb',
      'DDD · passed Nov 10 at $10.00, Nov 9\'s close · Replay Analyst · "No edge." · $11.00 at Dec 9\'s close, +10.0% since; S&P +2.0% · id t_ddd',
    ]);
    // With no analyst of the run's own, each line names its analyst. A live stock is not among them: the read asked only for the ended ones.
    expect(JSON.stringify(data)).not.toContain("CCC");
  });

  it("follows limit, and says how many more: the newest pass is kept, not cut behind the sales", async () => {
    const { data } = await read({ status: ["PASSED", "RETIRED"], limit: 1 }, ctx);
    const passed = data.passed as string[];
    expect(passed).toHaveLength(2);
    expect(passed[0]).toContain("2 more: narrow with since, tickers or analyst.");
    expect(passed[1]).toMatch(/^AXGN · passed Dec 1/);
  });

  it("since filters on the same date", async () => {
    const { data } = await read({ status: ["PASSED"], since: "2026-11-15" }, ctx);
    expect((data.passed as string[]).slice(1).map((l) => l.split(" · ")[0])).toEqual(["AXGN"]);
  });
});
