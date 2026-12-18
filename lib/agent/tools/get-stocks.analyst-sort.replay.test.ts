/**
 * get_stocks with an analyst, a status and a sort on a market column: the filters of our stocks narrow a screen too.
 *
 * Production, 2026-12-18, Tech Leaders' 10:00 morning run (cmxt4c0w0000u08l27foeaurr) called get_stocks with
 *   { limit: 25, detail: "line", status: ["WATCHING"], analyst: "cmwmilkk6000008l70nuo6iq8", sort_by: "move_today" }
 * and was answered "5665 of 5665 in the Dec 16 close's table match", the whole market's penny stocks, none of them
 * its two watches: move_today is a screen column, so the call was read as a screen of the market and the analyst and
 * status were never looked at. Through the real tool and its model-output hook, over the replay's stand-in database.
 */
import { replayTool, thesisRow, positionRow, agentConfigRow } from "@/lib/replay";

const TECH_LEADERS = "cmwmilkk6000008l70nuo6iq8";
const OTHER = "cmother000000000000000000";

const screenRow = (ticker: string, changePct: number) => ({ ticker, asOf: "2026-12-16", computedAt: new Date("2026-12-16T22:30:00Z"), close: 20, changePct, strengthRank: 50 });

/** The run's own call, as the thread recorded it. */
const THE_CALL = { limit: 25, detail: "line", status: ["WATCHING"], analyst: TECH_LEADERS, sort_by: "move_today" };

async function read(args: Record<string, unknown>) {
  const { result, modelSaw } = await replayTool("get-stocks", "getStocks", {
    seed: {
      thesis: [
        thesisRow({ id: "t_appn", ticker: "APPN", status: "WATCHING", analystId: TECH_LEADERS }),
        thesisRow({ id: "t_anet", ticker: "ANET", status: "WATCHING", analystId: TECH_LEADERS }),
        thesisRow({ id: "t_nvda", ticker: "NVDA", status: "HOLDING", analystId: TECH_LEADERS }),
        thesisRow({ id: "t_mu", ticker: "MU", status: "WATCHING", analystId: OTHER }),
      ],
      position: [positionRow({ id: "p_nvda", symbol: "NVDA", analystId: TECH_LEADERS })],
      agentConfig: [agentConfigRow({ id: TECH_LEADERS, name: "Tech Leaders" }), agentConfigRow({ id: OTHER, name: "Other Analyst" })],
      screenRow: [screenRow("APPN", 2), screenRow("ANET", 5), screenRow("NVDA", 9), screenRow("MU", 7), screenRow("AMOD", 80), screenRow("CSAI", 60), screenRow("SKIL", 40)],
    },
    ctx: { runMode: "MORNING_PLAN", analystId: TECH_LEADERS },
    args,
  });
  const table = (result.ok ? (result.data as { table?: { rows: Array<{ ticker: string }> } }).table : undefined) ?? { rows: [] };
  return { result, text: typeof modelSaw === "string" ? modelSaw : JSON.stringify(modelSaw), tickers: table.rows.map((r) => r.ticker) };
}

describe("get_stocks — our stocks' filters on a screen", () => {
  it("the run's exact call reads the analyst's watches, sorted by the day's move, not the market", async () => {
    const { result, text, tickers } = await read(THE_CALL);
    expect(result.ok).toBe(true);
    expect(tickers).toEqual(["ANET", "APPN"]);
    expect(text).not.toMatch(/AMOD|CSAI|SKIL|of 5665/);
  });

  it("holds with a market filter beside them: the filter narrows the analyst's watches, the market stays out", async () => {
    const { tickers } = await read({ ...THE_CALL, filters: [{ column: "move_today", min: 3 }] });
    expect(tickers).toEqual(["ANET"]);
  });

  it("the sort changes the order, never the stocks: the day's move ascending", async () => {
    expect((await read({ ...THE_CALL, sort: "asc" })).tickers).toEqual(["APPN", "ANET"]);
  });

  it("a read of ours that finds none is its own answer, with the fix", async () => {
    const { result } = await read({ ...THE_CALL, analyst: "Nobody" });
    expect(result.summary).toMatch(/^No analyst of ours is named Nobody/);
  });
});
