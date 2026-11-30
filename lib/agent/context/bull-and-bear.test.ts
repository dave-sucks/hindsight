/**
 * The Writer and the Holding refresh read a stock's saved bull and bear cases
 * on a refresh, each line with its source, so a refresh keeps the lines that
 * still hold. Before, the row they read left both lists off, and each refresh
 * wrote them again from nothing (the audit of Nov 30).
 */
import { bullAndBearText } from "./bull-and-bear";
import { WRITER } from "@/lib/agent/engine/agents/writer";
import { HOLDING_REFRESH } from "@/lib/agent/engine/agents/holding-refresh";
import { composeAgentRequest } from "@/lib/agent/engine/engine";

// CEG's saved lists, Nov 30 2026, cut to one line each.
const CEG = {
  bullCase: { bullets: [{ text: "Q3 2026 adjusted EPS of $5.06 beat consensus by 30%, up 66% from the year-ago quarter. [WEB:https://www.constellationenergy.com/news/2026/11/constellation-reports-third-quarter-2026-results.html]" }] },
  bearCase: { bullets: [{ text: "Next-quarter EPS estimates fell to $2.77 from $2.99 in a month. [STRUCTURED:Earnings History]" }] },
};

describe("bull_and_bear: the saved lists, for a refresh", () => {
  it("prints both lists with each line's source kept, so a line sent back unchanged keeps its citation", () => {
    const text = bullAndBearText(CEG)!;
    expect(text.split("\n")[0]).toBe("## The bull and bear cases, as saved");
    expect(text).toContain("- Q3 2026 adjusted EPS of $5.06 beat consensus by 30%, up 66% from the year-ago quarter. [WEB:https://www.constellationenergy.com/");
    expect(text).toContain("Bear case:\n- Next-quarter EPS estimates fell to $2.77 from $2.99 in a month. [STRUCTURED:Earnings History]");
  });

  it("is left out when the stock has neither list, and says so when it has only one", () => {
    expect(bullAndBearText(null)).toBeNull();
    expect(bullAndBearText({ bullCase: null, bearCase: { bullets: [] } })).toBeNull();
    expect(bullAndBearText({ bullCase: CEG.bullCase })).toContain("Bear case:\n- none saved");
  });

  it("both Writer agents read it, right after the stock's row, and it reaches the first message", () => {
    for (const record of [WRITER, HOLDING_REFRESH]) {
      expect(record.context.indexOf("bull_and_bear")).toBe(record.context.indexOf("the_stock") + 1);
      const built = composeAgentRequest(record, { now: new Date("2026-11-30T15:00:00Z"), environment: "PAPER", message: "## Why you were dispatched\nA refresh." }, {
        pieces: null,
        context: { the_analyst: "## Analyst: Case", playbooks: null, the_stock: "## The stock\nCEG", bull_and_bear: bullAndBearText(CEG), playbook_record: null, stock_data: null },
      });
      expect(built.message).toContain("## The bull and bear cases, as saved");
    }
  });
});
