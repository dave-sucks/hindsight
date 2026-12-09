/**
 * A trigger the owner set is his setting. MU, Dec 4, 10:35 PM ET: the Holding refresh's edit_triggers reworded the
 * owner's "Sell if below $710" (rationale "Sell if below $710. You set this.") to "Floor at $710 — below here the report
 * comes from behind a larger loss than the case justifies." The edit went through and stamped the trigger as the
 * agent's (source AGENT), so the stock no longer showed it as his.
 *
 * The rule, one for every trigger he set (the owner's Dec 4 call, #1219, his "Agents can only tighten a stop"): an agent
 * may only tighten his stop, while that switch is on, and the stop stays his, his words with the number moved and the
 * raise said as the agent's. Any other change (its words, its mode, a replace, a removal, a lower price) is refused
 * with "say it in your note". The owner's chat, acting on his word, still may.
 */
import { applyTriggerOps } from "./ops";
import type { Trigger } from "./types";
import { floorsLine } from "@/lib/agent/analyst-brief";

const FLOOR = "ba421f37-1a10-4fbd-aba8-cafc161c2c6e";
const HIS = "Sell if below $710. You set this.";

// MU's own triggers as the 10:35 PM refresh found them (the report and filing ids stand in for the real ones).
const mu = (): Trigger[] => [
  { id: "mu-report", action: "REVIEW", source: "AGENT", predicate: { watch: "report", is: "after", value: 1 }, rationale: "The Dec. 17 report is the first hard read." },
  { id: FLOOR, action: "EXIT", source: "PRINCIPAL", fireMode: "ASK_NOW", predicate: { watch: "price", is: "below", value: 710 }, rationale: HIS, lastFiredAt: "2026-12-04T15:10:08.563Z" },
  { id: "445048fe-f79b-45e1-8aac-30abba7b6deb", action: "REVIEW", source: "AGENT", predicate: { watch: "repeat", value: 14 }, rationale: "Every two weeks until the report." },
  { id: "774f6e42-a31a-408d-ba84-69dc96e15434", action: "REVIEW", source: "AGENT", predicate: { watch: "move", is: "above", value: 7, variable: "entry" }, rationale: "Up 7% from entry: revisit size after the report." },
  { id: "mu-502", action: "REVIEW", source: "AGENT", predicate: { watch: "filing", variable: "item:5.02" }, rationale: "An executive departure." },
];

// Its call, as sent (the thread of run cmx9v1dfe000063y7pfk6mrn8).
const sent = [
  { op: "edit" as const, id: FLOOR, rationale: "Floor at $710 — below here the report comes from behind a larger loss than the case justifies." },
  { op: "remove" as const, id: "774f6e42-a31a-408d-ba84-69dc96e15434" },
  { op: "remove" as const, id: "445048fe-f79b-45e1-8aac-30abba7b6deb" },
];

type Ops = Parameters<typeof applyTriggerOps>[0]["ops"];
const run = (actor: "AGENT" | "PRINCIPAL" | "SYSTEM", ops: Ops, extra: { ownersWord?: boolean; agentsOnlyRaiseStops?: boolean } = {}) =>
  applyTriggerOps({ stored: mu(), ops, direction: "LONG", status: "HOLDING", actor, currentPrice: 727.08, mintId: () => "new-id", ...extra });
const floorOf = (out: ReturnType<typeof run>) => out.triggers.find((t) => t.id === FLOOR)!;

describe("MU's $710 stop, which the owner set", () => {
  it("the refresh's wording edit is refused with 'say it in your note'; its own two removals go through; the stop stays his, in his words", () => {
    const out = run("AGENT", sent);
    const floorResult = out.results.find((r) => r.id === FLOOR)!;
    expect(floorResult).toMatchObject({ op: "edit", ok: false });
    expect(floorResult.reason).toBe(
      '"Sell if below $710" is a trigger the owner set: an agent may only tighten it, by moving its price higher with your reason, and it stays his. Its words, its mode, replacing it or removing it are the owner\'s. If you think it should change, say so in your note on the stock, with what you\'d change it to and why; the owner decides.',
    );
    expect(out.results.filter((r) => r.op === "remove").every((r) => r.ok)).toBe(true);
    expect(floorOf(out)).toMatchObject({ source: "PRINCIPAL", rationale: HIS, lastFiredAt: "2026-12-04T15:10:08.563Z" });
  });

  it("every other way an agent could change it is refused: lower (the floor rule, with its numbers), reword, its mode, replace, remove, an add or a floor below it", () => {
    const refused = (ops: Ops) => run("AGENT", ops).results.every((r) => !r.ok && /the owner set|only the owner lowers a floor/.test(r.reason ?? ""));
    expect(refused([{ op: "edit", id: FLOOR, value: 690, rationale: "Room under the report." }])).toBe(true);
    expect(refused([{ op: "edit", id: FLOOR, value: 720, fireMode: "NEXT_MORNING", rationale: "Up under the last low." }])).toBe(true);
    expect(refused([{ op: "replace", id: FLOOR, trigger: { id: FLOOR, action: "EXIT", predicate: { watch: "price", is: "below", value: 720 }, rationale: "Up under the last low." } }])).toBe(true);
    expect(refused([{ op: "remove", id: FLOOR }])).toBe(true);
    expect(refused([{ op: "add", trigger: { id: "", action: "EXIT", predicate: { watch: "price", is: "below", value: 700 }, rationale: "A floor at $700." } }])).toBe(true);
    expect(refused([{ op: "level", slot: "FLOOR", price: 700, rationale: "A floor at $700." }])).toBe(true);
  });

  it("an agent may raise it, by any way that only moves its price up; it stays his, his words moved and the raise said as the agent's", () => {
    const raised = "Sell if below $720. You set this. An agent raised it from $710: Up under the last low.";
    // A second floor added replaces the first, and its line says so (Dave, Dec 9).
    for (const [ops, text] of [
      [[{ op: "edit", id: FLOOR, value: 720, rationale: "Up under the last low." }], "Stop $710 → $720 (tightened)"],
      [[{ op: "add", trigger: { id: "", action: "EXIT", predicate: { watch: "price", is: "below", value: 720 }, rationale: "Up under the last low." } }], 'Replaced "Sell if below $710" with "Sell if below $720"'],
      [[{ op: "level", slot: "FLOOR", price: 720, rationale: "Up under the last low." }], "Stop $710 → $720 (tightened)"],
    ] as Array<[Ops, string]>) {
      const out = run("AGENT", ops);
      expect(out.results[0]).toMatchObject({ ok: true, text });
      expect(floorOf(out)).toMatchObject({ id: FLOOR, source: "PRINCIPAL", rationale: raised });
    }
  });

  it("with his \"Agents can only tighten a stop\" off, a raise is his too", () => {
    const out = run("AGENT", [{ op: "edit", id: FLOOR, value: 720, rationale: "Up under the last low." }], { agentsOnlyRaiseStops: false });
    expect(out.results[0]).toMatchObject({ ok: false });
    expect(out.results[0].reason).toContain(`and his "Agents can only tighten a stop" is off: only the owner moves it.`);
    expect(floorOf(out)).toMatchObject({ source: "PRINCIPAL", rationale: HIS });
  });

  it("the analyst's Floors line says what the save does, with the setting on and off (expert review F1-21)", () => {
    const own = () => mu().map((t) => (t.id === FLOOR ? { ...t, source: "AGENT" as const } : t));
    const onOwn = (value: number, agentsOnlyRaiseStops: boolean) =>
      applyTriggerOps({ stored: own(), ops: [{ op: "edit", id: FLOOR, value, rationale: "Under the last low." }], direction: "LONG", status: "HOLDING", actor: "AGENT", currentPrice: 727.08, mintId: () => "new-id", agentsOnlyRaiseStops }).results[0];
    const onHis = (value: number, agentsOnlyRaiseStops: boolean) => run("AGENT", [{ op: "edit", id: FLOOR, value, rationale: "Under the last low." }], { agentsOnlyRaiseStops });

    // On: "you can raise one, the owner's included (it stays theirs). Lowering or removing a floor … is the owner's."
    expect(floorsLine(true)).toBe("Floors: you can raise one, the owner's included (it stays theirs). Lowering or removing a floor, or a watch's Stop watching line, is the owner's.");
    expect(onOwn(720, true)).toMatchObject({ ok: true });
    expect(onOwn(700, true)).toMatchObject({ ok: false });
    expect(applyTriggerOps({ stored: own(), ops: [{ op: "remove", id: FLOOR }], direction: "LONG", status: "HOLDING", actor: "AGENT", currentPrice: 727.08, mintId: () => "new-id", agentsOnlyRaiseStops: true }).results[0]).toMatchObject({ ok: false });
    const raisedHis = onHis(720, true);
    expect(raisedHis.results[0]).toMatchObject({ ok: true });
    expect(floorOf(raisedHis)).toMatchObject({ source: "PRINCIPAL" });
    expect(onHis(700, true).results[0]).toMatchObject({ ok: false });
    // …"or a watch's Stop watching line": the same setting, on a stock we only watch.
    const watch = (): Trigger[] => [
      { id: "buy", action: "ENTER", source: "AGENT", predicate: { watch: "price", is: "above", value: 760 }, rationale: "Through the pivot." },
      { id: "line", action: "STOP_WATCHING", source: "AGENT", predicate: { watch: "price", is: "below", value: 700 }, rationale: "Below $700 the base has failed." },
    ];
    const onLine = (op: "edit" | "remove", agentsOnlyRaiseStops: boolean) =>
      applyTriggerOps({ stored: watch(), ops: [op === "edit" ? { op, id: "line", value: 650, rationale: "More room." } : { op, id: "line" }], direction: "LONG", status: "WATCHING", actor: "AGENT", currentPrice: 727.08, mintId: () => "new-id", agentsOnlyRaiseStops }).results[0];
    expect(onLine("edit", true)).toMatchObject({ ok: false });
    expect(onLine("remove", true)).toMatchObject({ ok: false });
    expect(onLine("edit", false)).toMatchObject({ ok: true });
    expect(onLine("remove", false)).toMatchObject({ ok: true });

    // Off: "you can raise or lower your own; one the owner set is theirs to move."
    expect(floorsLine(false)).toBe("Floors: you can raise or lower your own; one the owner set is theirs to move.");
    expect(onOwn(720, false)).toMatchObject({ ok: true });
    expect(onOwn(700, false)).toMatchObject({ ok: true });
    expect(onHis(720, false).results[0]).toMatchObject({ ok: false });
    expect(onHis(700, false).results[0]).toMatchObject({ ok: false });
  });

  it("the owner changes it himself; his chat acting on his word may; a fill (code) is not an agent", () => {
    expect(run("PRINCIPAL", [{ op: "edit", id: FLOOR, value: 690, rationale: "Lower it to $690." }]).results[0]).toMatchObject({ ok: true });
    // The chat is held to his "Agents can only tighten a stop" like any agent: it raises it on his word.
    expect(run("AGENT", [{ op: "edit", id: FLOOR, value: 720, rationale: "Raise it to $720, as you asked." }], { ownersWord: true }).results[0]).toMatchObject({ ok: true });
    expect(run("SYSTEM", [{ op: "edit", id: FLOOR, value: 715 }]).results[0]).toMatchObject({ ok: true });
  });

  it("an agent's own stop is still its to reword: the rule is about whose trigger it is, not what kind", () => {
    const own = mu().map((t) => (t.id === FLOOR ? { ...t, source: "AGENT" as const } : t));
    const out = applyTriggerOps({ stored: own, ops: [sent[0]], direction: "LONG", status: "HOLDING", actor: "AGENT", currentPrice: 727.08, mintId: () => "x" });
    expect(out.results[0]).toMatchObject({ ok: true });
  });

  it("his other triggers are his too: an agent changes none of them", () => {
    const stored = mu().map((t) => (t.id === "mu-report" ? { ...t, source: "PRINCIPAL" as const } : t));
    const out = applyTriggerOps({ stored, ops: [{ op: "remove", id: "mu-report" }], direction: "LONG", status: "HOLDING", actor: "AGENT", currentPrice: 727.08, mintId: () => "x" });
    expect(out.results[0]).toMatchObject({ ok: false });
    expect(out.results[0].reason).toContain("is a trigger the owner set: only the owner changes or removes it.");
  });
});
