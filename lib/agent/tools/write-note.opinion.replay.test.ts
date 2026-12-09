/**
 * A review's opinion is saved whenever the review sends one. MU's trigger run on
 * Dec 1 proposed selling all 31 shares and ended with an UNCHANGED verdict:
 * the case stood, the call moved from hold to sell. The save used to keep the
 * stored opinion on any UNCHANGED look, so MU's still said to keep holding
 * while the sale waited. The call here is that run's, verbatim.
 */
import { replayTool, thesisRow, positionRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import mu from "@/lib/agent/__fixtures__/mu-sale-look-2026-12-01.json";

const triggerRun = { runMode: "INTRADAY_TACTICAL", analystId: REPLAY_ANALYST_ID, runStock: { ticker: "MU", thesisId: mu.thesisId, triggerId: mu.triggerId } };
const seed = () => ({
  thesis: [
    thesisRow({
      id: mu.thesisId,
      ticker: "MU",
      status: "HOLDING",
      direction: "LONG",
      conviction: mu.stored.conviction,
      outlook: mu.stored.outlook,
      outlookReason: mu.stored.opinion,
    }),
  ],
  position: [positionRow({ symbol: "MU", analystId: REPLAY_ANALYST_ID, quantity: 31, avgCost: 689.05, status: "OPEN" })],
});
const note = (db: { store: Record<string, Row[]> }) => ((db.store.thesisUpdate ?? []) as Row[]).find((u) => u.rationale);

describe("write_note: a review's opinion is saved when the review sends one", () => {
  it("MU, Dec 1: an UNCHANGED look that moved the call from hold to sell saves its opinion", async () => {
    const r = await replayTool("write-note", "writeNoteTool", { seed: seed(), ctx: triggerRun, args: mu.call, quotes: { MU: mu.price } });
    expect(r.refused).toBe(false);
    expect(note(r.db)).toMatchObject({ rationale: mu.call.note, verdict: "UNCHANGED" });
    expect(r.db.store.thesis[0].outlookReason).toBe(mu.call.opinion);
    expect(r.db.store.thesis[0].outlook).toBe("NEUTRAL");
    expect(r.db.store.thesis[0].conviction).toBe("LOW");
  });

  it("a review that sends no opinion leaves the stored one", async () => {
    const { opinion: _sent, ...noOpinion } = mu.call;
    const r = await replayTool("write-note", "writeNoteTool", { seed: seed(), ctx: triggerRun, args: noOpinion, quotes: { MU: mu.price } });
    expect(note(r.db)).toMatchObject({ verdict: "UNCHANGED" });
    expect(r.db.store.thesis[0].outlookReason).toBe(mu.stored.opinion);
  });
});
