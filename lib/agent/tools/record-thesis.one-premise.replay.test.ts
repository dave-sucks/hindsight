/**
 * One thesis per premise (Dave, Dec 8): a pass on a stock that already has a pass is that pass looked at again,
 * a line on it, not a second Passed row. Through the real tool.
 */
import { replayTool, thesisRow, REPLAY_ANALYST_ID } from "@/lib/replay";

const LOAD_MS = 30_000;
const REASON = "Still no edge: the report missed on margins again and the stock is back under its 200-day average.";

describe("record_thesis: a pass on a stock we already passed on", () => {
  it("writes a line on the old pass, keeps it Passed, and adds no thesis", async () => {
    const { result, db } = await replayTool("record-thesis", "recordThesis", {
      seed: { thesis: [thesisRow({ id: "pass_old", ticker: "ACME", status: "PASSED", direction: null, triggers: [] })] },
      ctx: { runMode: "THESIS_WRITER", runId: "run-again", analystId: REPLAY_ANALYST_ID },
      args: {
        ticker: "ACME", direction: "PASS", reasoning_summary: REASON, parent_thesis_id: "pass_old", source_kind: "RESEARCH",
        conviction: "MEDIUM", conviction_rationale: "The same reasons as the first pass, confirmed by the new report.",
        core_belief: "Acme sells industrial tools into a slowing market; margins keep shrinking and nothing in the report says that turns.",
        kpis: ["Gross margin back above 40%", "Orders growing again year on year"],
      },
      quotes: { ACME: 41.1 },
    });
    expect((result as { data?: { thesis_id?: string; status?: string } }).data).toMatchObject({ thesis_id: "pass_old", status: "PASSED" });
    const theses = (db.store.thesis ?? []) as Array<{ id: string; status: string }>;
    expect(theses.map((t) => [t.id, t.status])).toEqual([["pass_old", "PASSED"]]);
    const lines = ((db.store.thesisUpdate ?? []) as Array<{ thesisId: string; type: string; rationale?: string }>).filter((u) => u.thesisId === "pass_old");
    expect(lines).toEqual([expect.objectContaining({ type: "REVIEWED", rationale: expect.stringContaining("Still no edge") })]);
  }, LOAD_MS);
});
