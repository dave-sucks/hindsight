/**
 * A look rewrites the opinion only when its call changed. CEG's morning look
 * on Nov 30 was UNCHANGED with the outlook as it was, and its note replaced a
 * 3,188-character opinion with 1,714. The call here is that run's, verbatim:
 * the note and its verdict save, and the stored opinion stays.
 */
import { replayTool, thesisRow, positionRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import { OPINION_KEPT } from "@/lib/agent/thesis-review";
import ceg from "@/lib/agent/__fixtures__/ceg-unchanged-look-2026-11-30.json";

const morning = { runMode: "MORNING_PLAN", analystId: REPLAY_ANALYST_ID };
const seed = () => ({
  thesis: [
    thesisRow({
      id: ceg.call.thesis_id,
      ticker: "CEG",
      status: "HOLDING",
      direction: "LONG",
      setupId: "COMPOUNDER_ACCUMULATION",
      conviction: ceg.stored.conviction,
      outlook: ceg.stored.outlook,
      outlookReason: ceg.stored.opinion,
    }),
  ],
  position: [positionRow({ symbol: "CEG", analystId: REPLAY_ANALYST_ID, quantity: 51, avgCost: 282, status: "OPEN" })],
});
const note = (db: { store: Record<string, Row[]> }) => ((db.store.thesisUpdate ?? []) as Row[]).find((u) => u.rationale);

describe("write_note: a look's opinion goes in only when its call changed", () => {
  it("CEG, Nov 30: UNCHANGED with the outlook as it was saves the note and keeps the stored opinion", async () => {
    const r = await replayTool("write-note", "writeNoteTool", { seed: seed(), ctx: morning, args: ceg.call, quotes: { CEG: ceg.price } });
    expect(r.refused).toBe(false);
    expect(note(r.db)).toMatchObject({ rationale: ceg.call.note, verdict: "UNCHANGED" });
    expect(r.db.store.thesis[0].outlookReason).toBe(ceg.stored.opinion);
    expect(String(r.result.summary)).toContain(OPINION_KEPT);
  });

  it("the same note with a new outlook rewrites it", async () => {
    const r = await replayTool("write-note", "writeNoteTool", { seed: seed(), ctx: morning, args: { ...ceg.call, outlook: "NEUTRAL" }, quotes: { CEG: ceg.price } });
    expect(r.db.store.thesis[0].outlookReason).toBe(ceg.call.opinion);
    expect(String(r.result.summary)).not.toContain(OPINION_KEPT);
  });

  it("the same note with a STRONGER verdict rewrites it", async () => {
    const r = await replayTool("write-note", "writeNoteTool", {
      seed: seed(),
      ctx: morning,
      args: { ...ceg.call, verdict: "STRONGER", verdict_line: "The gas-asset sale for the Calpine deal closed." },
      quotes: { CEG: ceg.price },
    });
    expect(r.db.store.thesis[0].outlookReason).toBe(ceg.call.opinion);
  });
});
