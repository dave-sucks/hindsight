/** The watching playbooks (expert review 1.16, piece 4): each trigger saves on a stock as written, and no analyst rule is lost to one. */
import { WATCHING_IDS, WATCHING_TEMPLATES } from "./watching-playbooks";
import { playbookWatchTriggers } from "./playbooks";
import { signatureSetup } from "./seat-rules";
import { triggerInputSchema } from "@/lib/agent/triggers/schema";
import { lineStates } from "@/lib/agent/triggers/distance";

describe("the watching playbooks", () => {
  it.each(WATCHING_IDS.map((id) => [id]))("%s: every trigger is written on a watch with no chart, and saves as a stock's trigger", (id) => {
    const templates = WATCHING_TEMPLATES[id];
    const { triggers, notWritten } = playbookWatchTriggers(templates, null);
    expect(notWritten).toEqual([]);
    expect(triggers).toHaveLength(templates.length);
    for (const t of triggers) expect([id, t.predicate, triggerInputSchema.safeParse(t).success]).toEqual([id, t.predicate, true]);
  });

  it("an analyst's standing rules come from its first trade playbook, never a watching one", () => {
    expect(signatureSetup(["REPORT_WATCH", "PEAD", "EPISODIC_PIVOT"])).toBe("PEAD");
    expect(signatureSetup(["LEADER_WATCH"])).toBeNull();
  });

  it("the event watch's dip draws its line 10% under the 20-day high", () => {
    const ctx = { latestQuote: { price: 94, changePct: 1.5 }, indicators: { high20: 105, high52w: 120, sma: { 20: 100, 50: 98, 150: 95, 200: 90 }, closes: [100] }, street: null, position: null, thesis: { direction: "LONG" } };
    const states = lineStates(WATCHING_TEMPLATES.EVENT_WATCH[2].predicate as never, ctx as never);
    expect(states.map((s) => Number(s.low.toFixed(2)))).toContain(94.5);
  });
});
