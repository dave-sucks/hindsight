/**
 * get_stocks with an analyst named and our stocks left out: the search is the rest of the market.
 *
 * Production, 2026-12-18, the 6:30 PM earnings-winners run (cmxtmfahb000007l5idak81dz) asked for the reports traded
 * that day in PEAD Specialist's universe, leaving our stocks out, and named the analyst. It was answered "0 of 0 in
 * the Dec 18 close's table match": the analyst narrowed the search to its own stocks, and those were then left out.
 * Through the real tool, over the replay's stand-in database.
 */
import { replayTool, thesisRow, positionRow, agentConfigRow } from "@/lib/replay";

const PEAD = "cmnhxpjio000004jvox6kl6c7";
const OTHER = "cmother000000000000000000";

/** A stock's evening row, its report traded that day; `report` changes what the report was. */
const reported = (ticker: string, report: Record<string, unknown> = {}) => ({
  ticker, asOf: "2026-12-18", computedAt: new Date("2026-12-18T22:30:00Z"), close: 20, changePct: 6, strengthRank: 50,
  reportSessionsAgo: 0, epsSurprisePct: 12, revenueSurprisePct: 3, reportDayMovePct: 8, reportDayVsSpPct: 7, reportDayVolumeRatio: 4, reportReaction: 28,
  ...report,
});

/** The run's own call, as the thread recorded it. */
const THE_CALL = {
  analyst: PEAD, detail: "line", sort: "desc", ours: "leave_out", analyst_universe: true, sort_by: "report_reaction", limit: 25,
  filters: [
    { column: "sessions_since_report", max: 0 },
    { column: "eps_surprise", min: 5 },
    { column: "revenue_surprise", min: 0.01 },
    { column: "report_day_move", min: 0.01 },
    { column: "report_day_vs_sp", min: 0.01 },
    { column: "report_day_volume", min: 2 },
  ],
};

async function read(args: Record<string, unknown>) {
  const { result } = await replayTool("get-stocks", "getStocks", {
    seed: {
      thesis: [
        thesisRow({ id: "t_held", ticker: "HELD", status: "HOLDING", analystId: PEAD }),
        thesisRow({ id: "t_wtch", ticker: "WTCH", status: "WATCHING", analystId: PEAD }),
        thesisRow({ id: "t_othr", ticker: "OTHR", status: "WATCHING", analystId: OTHER }),
        thesisRow({ id: "t_pass", ticker: "PASS", status: "PASSED", analystId: PEAD }),
      ],
      position: [positionRow({ id: "p_held", symbol: "HELD", analystId: PEAD })],
      agentConfig: [agentConfigRow({ id: PEAD, name: "PEAD Specialist" }), agentConfigRow({ id: OTHER, name: "Other Analyst" })],
      screenRow: [
        reported("HELD"), reported("WTCH"), reported("OTHR"),
        reported("PASS", { reportReaction: 10 }), reported("BEAT", { reportReaction: 90 }), reported("GOOD", { reportReaction: 40 }),
        reported("MISS", { epsSurprisePct: -4 }), reported("PAST", { reportSessionsAgo: 3 }),
      ],
    },
    ctx: { runMode: "DISCOVERY", analystId: PEAD },
    args,
  });
  const table = (result.ok ? (result.data as { table?: { rows: Array<{ ticker: string }> } }).table : undefined) ?? { rows: [] };
  return { summary: result.summary, tickers: table.rows.map((r) => r.ticker) };
}

describe("get_stocks — an analyst named, our stocks left out", () => {
  it("the run's exact call searches the market: the reports that passed, without the stocks we hold or watch", async () => {
    const { summary, tickers } = await read(THE_CALL);
    expect(tickers).toEqual(["BEAT", "GOOD", "PASS"]);
    expect(summary).not.toMatch(/of 0 /);
  });

  it("reads the same with the analyst left off", async () => {
    const { analyst: _analyst, ...unnamed } = THE_CALL;
    expect(await read(unnamed)).toEqual(await read(THE_CALL));
  });

  it("the same call with our stocks kept is the analyst's own", async () => {
    const { ours: _ours, ...kept } = THE_CALL;
    expect((await read(kept)).tickers).toEqual(["HELD", "WTCH"]);
  });
});
