/**
 * A review's opinion is saved whenever the review sends one, as edits to the stored opinion.
 *
 * MU's trigger run on Dec 1 proposed selling all 31 shares and ended with an UNCHANGED verdict: the case stood, the
 * call moved from hold to sell. The save used to keep the stored opinion on any UNCHANGED look, so MU's still said to
 * keep holding while the sale waited. The run's words are that run's, verbatim; here they are sent the way write_note
 * takes them now, each quoting the stored paragraph it replaces (ER-189: a run that sent the opinion whole after
 * reading one paragraph cut CSCO's, MU's and NVDA's by 55 to 65% on Dec 16).
 */
import { replayTool, thesisRow, positionRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import mu from "@/lib/agent/__fixtures__/mu-sale-look-2026-12-01.json";

const triggerRun = { runMode: "INTRADAY_TACTICAL", analystId: REPLAY_ANALYST_ID, runStock: { ticker: "MU", thesisId: mu.thesisId, triggerId: mu.triggerId } };
const seed = (opinion: string = mu.stored.opinion) => ({
  thesis: [
    thesisRow({
      id: mu.thesisId,
      ticker: "MU",
      status: "HOLDING",
      direction: "LONG",
      conviction: mu.stored.conviction,
      outlook: mu.stored.outlook,
      outlookReason: opinion,
    }),
  ],
  position: [positionRow({ symbol: "MU", analystId: REPLAY_ANALYST_ID, quantity: 31, avgCost: 689.05, status: "OPEN" })],
});
const note = (db: { store: Record<string, Row[]> }) => ((db.store.thesisUpdate ?? []) as Row[]).find((u) => u.rationale);

const [storedOpening, storedFacts, storedHold] = mu.stored.opinion.split("\n\n");
const [newOpening, , newWeak, newCall] = mu.call.opinion.split("\n\n");
/** The run's opening and its new call, each over the stored paragraph it replaces; the company's facts stay as stored. */
const MU_EDITS = [
  { old_text: storedOpening, new_text: newOpening },
  { old_text: storedHold, new_text: `${newWeak}\n\n${newCall}` },
];
const muCall = (opinion: unknown) => ({ ...mu.call, opinion });
const run = (opinion: unknown, stored?: string) => replayTool("write-note", "writeNoteTool", { seed: seed(stored), ctx: triggerRun, args: muCall(opinion), quotes: { MU: mu.price } });

describe("write_note: a review's opinion is edited, not replaced", () => {
  it("MU, Dec 1: the opening and the call are rewritten, and the company's facts in between stay", async () => {
    const r = await run(MU_EDITS);
    expect(r.refused).toBe(false);
    expect(note(r.db)).toMatchObject({ rationale: mu.call.note, verdict: "UNCHANGED" });
    expect(r.db.store.thesis[0].outlookReason).toBe([newOpening, storedFacts, newWeak, newCall].join("\n\n"));
    expect(r.db.store.thesis[0].outlook).toBe("NEUTRAL");
    expect(r.db.store.thesis[0].conviction).toBe("LOW");
  });

  it("the reply gives the opinion as saved", async () => {
    const r = await run(MU_EDITS);
    const saved = r.db.store.thesis[0].outlookReason;
    expect((r.result.data as Record<string, unknown>).opinion).toBe(saved);
    expect((r.modelSaw as { data: Record<string, unknown> }).data.opinion).toBe(saved);
  });

  it("a review that sends no opinion leaves the stored one, and its reply gives none", async () => {
    const { opinion: _sent, ...noOpinion } = mu.call;
    void _sent;
    const r = await replayTool("write-note", "writeNoteTool", { seed: seed(), ctx: triggerRun, args: noOpinion, quotes: { MU: mu.price } });
    expect(note(r.db)).toMatchObject({ verdict: "UNCHANGED" });
    expect(r.db.store.thesis[0].outlookReason).toBe(mu.stored.opinion);
    expect(r.result.data as Record<string, unknown>).not.toHaveProperty("opinion");
  });

  it("several edits apply in order, each to the text the one before it left", async () => {
    const r = await run([
      { old_text: storedOpening, new_text: "Neutral at $703: I proposed the sale." },
      { old_text: "I proposed the sale.", new_text: "I proposed selling the 31 shares." },
    ]);
    expect(r.refused).toBe(false);
    expect(r.db.store.thesis[0].outlookReason).toBe(["Neutral at $703: I proposed selling the 31 shares.", storedFacts, storedHold].join("\n\n"));
  });

  it("a quote not in the stored opinion is refused with the stored opinion's paragraphs, and nothing is written", async () => {
    // What a run that read only the opening would send for the last paragraph it never saw.
    const r = await run([{ old_text: storedOpening, new_text: newOpening }, { old_text: "I would keep holding the 31 shares through the report.", new_text: newCall }]);
    expect(r.refused).toBe(true);
    expect(r.refusal?.error).toBe("opinion_not_quoted");
    expect(r.result.summary).toBe(
      `Nothing written on $MU. Edit 2 of the opinion quotes text that is not in the stored opinion, as the edits before it leave it. Each old_text is copied exactly from the opinion and found there once. The stored opinion, to quote from:\n\n${[storedOpening, storedFacts, storedHold].join("\n\n")}`,
    );
    expect(note(r.db)).toBeUndefined();
    expect(r.db.store.thesis[0].outlookReason).toBe(mu.stored.opinion);
  });

  it("a quote found twice is refused: quote more of the sentence around it", async () => {
    const r = await run([{ old_text: "HBM", new_text: "high-bandwidth memory" }]);
    expect(r.refused).toBe(true);
    expect(r.result.summary).toMatch(/^Nothing written on \$MU\. The opinion's edit quotes text found 3 times in the stored opinion: quote more of the sentence around it\. Each old_text/);
    expect(note(r.db)).toBeUndefined();
    expect(r.db.store.thesis[0].outlookReason).toBe(mu.stored.opinion);
  });
});
