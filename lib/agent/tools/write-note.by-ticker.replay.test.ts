/**
 * A run's note names its stock by ticker, and code finds the thesis (tracker note-tool-takes-ticker).
 *
 * ACN, Dec 7, 2026: the Secular Compounder's morning run read Accenture's 8-K and sent its note to
 * cmx0f6s2g000008jtc9vv6q23, an id that exists nowhere: the morning book gives ids only for stocks in a
 * situation, and ACN was a quiet watch. The save said only "Thesis … not found." The note and verdict here
 * are that call's, verbatim; the ids are production's (the Compounder's watch, and the PEAD Specialist's old pass).
 */
import { replayTool, thesisRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";

const WATCH = "cmwk87rgp000008l6k0b14ek5";
const OLD_PASS = "cmqeh8nqu000s04icykxk3npv";
const PEAD = "cmnhxpjio000004jvox6kl6c7";
const NOTE =
  "Accenture’s new 8-K is a governance issue, not a business one, and I’m keeping the watch unchanged. The filing says John Walsh was terminated as CEO-Americas for cause after an outside review found an undisclosed personal relationship that violated company policy, and it also says the change is unrelated to business operations, client engagements, or financial performance; Manish Sharma, a former CEO-Americas, steps back in immediately. I would only change this call if the Dec. 17 report shows demand or margin pressure beyond the normal consulting slowdown, because today’s filing does not touch the reason we watch it.";

const morning = { runMode: "MORNING_PLAN", analystId: REPLAY_ANALYST_ID };
const acn = (over: Record<string, unknown> = {}) => thesisRow({ id: WATCH, ticker: "ACN", status: "WATCHING", direction: "LONG", conviction: "MEDIUM", outlook: "BULLISH", ...over });
const oldPass = thesisRow({ id: OLD_PASS, ticker: "ACN", status: "PASSED", direction: "PASS", analystId: PEAD });
const noted = (db: { store: Record<string, Row[]> }) => ((db.store.thesisUpdate ?? []) as Row[]).filter((u) => u.rationale);

describe("write_note in a run: the stock by its ticker", () => {
  it("ACN, Dec 7: the note lands on the analyst's own watch, not the old pass", async () => {
    const r = await replayTool("write-note", "writeNoteTool", { seed: { thesis: [oldPass, acn()] }, ctx: morning, args: { ticker: "ACN", note: NOTE, verdict: "UNCHANGED" } });
    expect(r.refused).toBe(false);
    expect(noted(r.db)).toHaveLength(1);
    expect(noted(r.db)[0]).toMatchObject({ thesisId: WATCH, rationale: NOTE, verdict: "UNCHANGED" });
  });

  it("a lower-case ticker is the same stock", async () => {
    const r = await replayTool("write-note", "writeNoteTool", { seed: { thesis: [acn()] }, ctx: morning, args: { ticker: "acn", note: NOTE, verdict: "UNCHANGED" } });
    expect(noted(r.db)[0]).toMatchObject({ thesisId: WATCH });
  });

  it("a stock with no thesis is refused with what to do instead, and nothing is written", async () => {
    const r = await replayTool("write-note", "writeNoteTool", { seed: { thesis: [oldPass] }, ctx: morning, args: { ticker: "ACN", note: NOTE, verdict: "UNCHANGED" } });
    expect(r.result.summary).toBe(
      "Nothing written. ACN has no thesis we hold or watch, so there is nothing to note on. To start one, send it to research (dispatch_thesis_research); to pass, pass_on_stock.",
    );
    expect(noted(r.db)).toEqual([]);
  });

  it("another analyst's stock is refused by name, and nothing is written", async () => {
    const theirs = acn({ analystId: PEAD });
    (theirs.researchRun as { agentConfig: { name: string } }).agentConfig.name = "PEAD Specialist";
    const r = await replayTool("write-note", "writeNoteTool", { seed: { thesis: [theirs] }, ctx: morning, args: { ticker: "ACN", note: NOTE, verdict: "UNCHANGED" } });
    expect(r.result.summary).toBe("Nothing written. ACN is PEAD Specialist's stock, not this analyst's, so the note isn't written. Its analyst's runs note it; to hand it over, say so in your closing lines.");
    expect(noted(r.db)).toEqual([]);
  });

  it("a run with no analyst of its own (the Portfolio Manager) notes the account's one open thesis on the stock", async () => {
    const r = await replayTool("write-note", "writeNoteTool", { seed: { thesis: [oldPass, acn()] }, ctx: { runMode: "PORTFOLIO_MANAGER", analystId: null }, args: { ticker: "ACN", note: NOTE } });
    expect(noted(r.db)[0]).toMatchObject({ thesisId: WATCH });
  });

  describe("CRWD held by two analysts, noted by the Portfolio Manager (Fable's read of #1348)", () => {
    const pm = { runMode: "PORTFOLIO_MANAGER", analystId: null };
    const crwd = (id: string, analystId: string, name: string) => {
      const t = thesisRow({ id, ticker: "CRWD", status: "HOLDING", direction: "LONG", analystId });
      (t.researchRun as { agentConfig: { name: string } }).agentConfig.name = name;
      return t;
    };
    const both = () => [crwd("t-crwd-tech", "a-tech", "Tech Leaders"), crwd("t-crwd-pead", PEAD, "PEAD Specialist")];
    const pmNote = (args: Record<string, unknown>) => replayTool("write-note", "writeNoteTool", { seed: { thesis: both() }, ctx: pm, args: { ticker: "CRWD", note: "Two analysts own CrowdStrike; together it is 9% of the book.", ...args } });

    it("with no analyst named, it is refused naming both", async () => {
      const r = await pmNote({});
      expect(r.result.summary).toBe("Nothing written. CRWD is on 2 analysts' books (PEAD Specialist and Tech Leaders), so the note isn't written. Name whose (analyst).");
      expect(noted(r.db)).toEqual([]);
    });

    it("naming one, in any case, writes it on that analyst's thesis", async () => {
      const r = await pmNote({ analyst: "pead specialist" });
      expect(noted(r.db).map((u) => u.thesisId)).toEqual(["t-crwd-pead"]);
    });

    it("naming an analyst who doesn't have it is refused with the two who do", async () => {
      const r = await pmNote({ analyst: "Secular Compounder" });
      expect(r.result.summary).toBe("Nothing written. Secular Compounder has no open thesis on CRWD; PEAD Specialist and Tech Leaders have. Name one of them (analyst).");
    });
  });

  it("a thesis on another account is never found, even under the same owner", async () => {
    const r = await replayTool("write-note", "writeNoteTool", { seed: { thesis: [acn({ accountId: "another-account" })] }, ctx: morning, args: { ticker: "ACN", note: NOTE, verdict: "UNCHANGED" } });
    expect(String(r.result.summary)).toContain("ACN has no thesis we hold or watch");
    expect(noted(r.db)).toEqual([]);
  });
});
