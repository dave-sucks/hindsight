/**
 * get_stocks on a named stock we passed on or dropped: its market row says so, and why is under it.
 *
 * Production, 2026-12-28: Tech Leaders' discovery named BRZE, passed on Dec 15 because Salesforce is buying it, read
 * "passed" with no reason, and sent it to the Writer again as a very tight base. 11 of 109 runs since Dec 18 named a
 * stock that had ended and read no reason; in half of them another analyst had written it.
 * Through the real tool, over the replay's stand-in database.
 */
import { replayTool, thesisRow, thesisUpdateRow, agentConfigRow } from "@/lib/replay";

const LEADERS = "an_leaders";
const PEAD = "an_pead";
const by = (id: string, name: string, tradingEnvironment = "LIVE") => ({ agentConfigId: id, agentConfig: { name, setupIds: [], tradingEnvironment } });
const day = (d: string) => new Date(`${d}T17:00:00Z`);
const ending = (id: string, thesisId: string, on: string, to: string, rationale: string) =>
  thesisUpdateRow({ id, thesisId, type: "STATUS_CHANGE", timestamp: day(on), rationale, fieldChanges: { status: { from: "WATCHING", to } } });

async function read(args: Record<string, unknown>, ctx: Record<string, unknown> = {}) {
  const { result, crashed } = await replayTool("get-stocks", "getStocks", {
    seed: {
      agentConfig: [agentConfigRow({ id: LEADERS, name: "Tech Leaders" }), agentConfigRow({ id: PEAD, name: "PEAD Specialist" })],
      thesis: [
        // Passed on, then looked at again: the newest look is why.
        thesisRow({ id: "t_brze", ticker: "BRZE", status: "PASSED", direction: null, researchRun: by(LEADERS, "Tech Leaders"), updatedAt: day("2026-12-28"), updates: [{ type: "REVIEWED", timestamp: day("2026-12-28"), rationale: "Still parked at Salesforce's $47.50." }] }),
        // Dropped by another analyst; a look from before it was dropped is not why.
        thesisRow({ id: "t_zscl", ticker: "ZSCL", status: "RETIRED", retiredReason: "DROPPED", researchRun: by(PEAD, "PEAD Specialist"), updatedAt: day("2026-11-24"), updates: [{ type: "REVIEWED", timestamp: day("2026-11-20"), rationale: "On track." }] }),
        // Dropped by its own trigger: no line says why, its close does.
        thesisRow({ id: "t_navn", ticker: "NAVN", status: "RETIRED", retiredReason: "DROPPED", closedAt: day("2026-12-10"), closeReason: "Stop watching if below $32.17.", researchRun: by(PEAD, "PEAD Specialist"), updatedAt: day("2026-12-10") }),
        // Passed on by one analyst and held by another: we have it.
        thesisRow({ id: "t_held", ticker: "HELD", status: "HOLDING", researchRun: by(PEAD, "PEAD Specialist"), updatedAt: day("2026-12-01") }),
        thesisRow({ id: "t_held_pass", ticker: "HELD", status: "PASSED", direction: null, researchRun: by(LEADERS, "Tech Leaders"), updatedAt: day("2026-12-20") }),
        // Passed on by a Paper analyst only.
        thesisRow({ id: "t_paper", ticker: "DOYU", status: "PASSED", direction: null, closeReason: "The deal is priced in.", closedAt: day("2026-12-19"), researchRun: by("an_paper", "Mergers", "PAPER"), updatedAt: day("2026-12-19") }),
        thesisRow({ id: "t_mine", ticker: "MINE", status: "WATCHING", researchRun: by(LEADERS, "Tech Leaders"), updatedAt: day("2026-12-20") }),
      ],
      thesisUpdate: [
        ending("u_brze", "t_brze", "2026-12-15", "PASSED", "Salesforce is buying it at $47.50."),
        ending("u_zscl", "t_zscl", "2026-11-24", "RETIRED", "CrowdStrike agreed to buy it."),
        ending("u_held", "t_held_pass", "2026-12-20", "PASSED", "Too extended."),
      ],
      screenRow: ["BRZE", "ZSCL", "NAVN", "HELD", "MINE", "DOYU"].map((ticker) => ({ ticker, asOf: "2026-12-28", computedAt: day("2026-12-28"), close: 40, changePct: 1, strengthRank: 90 })),
    } as never,
    ctx: { runMode: "DISCOVERY", analystId: LEADERS, runEnvironment: "LIVE", ...ctx },
    args,
  });
  if (crashed) throw new Error(`get_stocks crashed: ${JSON.stringify(result).slice(0, 800)}`);
  const data = (result as { data: { text?: string; market?: string; items?: Array<{ kind: string; text?: string }> } }).data;
  const text = data.text ?? data.market ?? "";
  return { summary: result.summary ?? "", text, whys: text.split("\n").filter((l) => l.startsWith("Why ")), items: (data.items ?? []).flatMap((i) => (i.kind === "generic" ? [i.text] : [])) };
}

const BRZE = "Why BRZE is passed (Tech Leaders), 2026-12-28: Still parked at Salesforce's $47.50.";

describe("get_stocks — a named stock we passed on or dropped", () => {
  it("says why under its row, on the page too; the newest look at it since is the reason", async () => {
    for (const detail of [undefined, "line"]) {
      const r = await read({ tickers: ["BRZE"], ...(detail ? { detail } : {}) });
      expect(r.whys).toEqual([BRZE]);
      expect(r.text).toMatch(/^BRZE \| passed \| /m);
      expect(r.items).toEqual([BRZE]);
      expect(r.summary).toBe("1 stock.");
    }
  });

  it("whichever analyst wrote it, and with the close's reason when no line says; none on a stock we hold or watch", async () => {
    const r = await read({ tickers: ["MINE", "HELD", "ZSCL", "NAVN"] });
    expect(r.whys.sort()).toEqual([
      "Why NAVN is retired (PEAD Specialist), 2026-12-10: Stop watching if below $32.17.",
      "Why ZSCL is retired (PEAD Specialist), 2026-11-24: CrowdStrike agreed to buy it.",
    ]);
    expect(r.text).toMatch(/^HELD \| held \| /m);
  });

  it("a Paper analyst's pass is not told to a Live run; the chat, and an app over MCP, reads both books", async () => {
    expect((await read({ tickers: ["DOYU"] })).whys).toEqual([]);
    expect((await read({ tickers: ["DOYU"] }, { runMode: "PRINCIPAL_CHAT", analystId: undefined })).whys).toEqual(["Why DOYU is passed (Mergers), 2026-12-19: The deal is priced in."]);
  });

  it("only on the stocks a call names: a screen of the ones we passed on is its rows", async () => {
    const r = await read({ status: ["PASSED"], filters: [{ column: "strength_rank", min: 50 }] });
    expect(r.text).toMatch(/^BRZE \| passed \| /m);
    expect(r.whys).toEqual([]);
  });
});
