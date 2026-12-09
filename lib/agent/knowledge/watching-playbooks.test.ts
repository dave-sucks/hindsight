/** The watching playbooks (expert review 1.16, piece 4): each trigger saves on a stock as written. */
import { WATCHING_TEMPLATES } from "./watching-playbooks";
import { playbookWatchTriggers } from "./playbooks";
import { signatureSetup } from "./seat-rules";
import { triggerInputSchema } from "@/lib/agent/triggers/schema";
import { lineStates } from "@/lib/agent/triggers/distance";

describe("the watching playbooks", () => {
  it.each((Object.keys(WATCHING_TEMPLATES) as Array<keyof typeof WATCHING_TEMPLATES>).map((id) => [id] as const))("%s: every trigger is written on a watch with no chart, and saves as a stock's trigger", (id) => {
    const templates = WATCHING_TEMPLATES[id];
    const { triggers, notWritten } = playbookWatchTriggers(templates, null);
    expect(notWritten).toEqual([]);
    expect(triggers).toHaveLength(templates.length);
    for (const t of triggers) expect([id, t.predicate, triggerInputSchema.safeParse(t).success]).toEqual([id, t.predicate, true]);
  });

  it("an analyst's signature is the first playbook on its list, which the owner orders (Dave, Dec 9)", () => {
    expect(signatureSetup(["PEAD", "REPORT_WATCH", "EPISODIC_PIVOT"])).toBe("PEAD");
    expect(signatureSetup(["REPORT_WATCH", "PEAD"])).toBe("REPORT_WATCH");
    expect(signatureSetup(["NOT_A_PLAYBOOK", "LEADER_WATCH"])).toBe("LEADER_WATCH");
  });

  it("the event watch's dip draws its line 10% under the 20-day high", () => {
    const ctx = { latestQuote: { price: 94, changePct: 1.5 }, indicators: { high20: 105, high52w: 120, sma: { 20: 100, 50: 98, 150: 95, 200: 90 }, closes: [100] }, street: null, position: null, thesis: { direction: "LONG" } };
    const states = lineStates(WATCHING_TEMPLATES.EVENT_WATCH[2].predicate as never, ctx as never);
    expect(states.map((s) => Number(s.low.toFixed(2)))).toContain(94.5);
  });
});
