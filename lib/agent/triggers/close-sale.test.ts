/**
 * The sale on the close (expert review F2-6): a sale at a price that waits for
 * the day's close is its own slot, beside the floor. A breakout bought at
 * $106 over a $105 pivot keeps "Sell if below $97.52" (the floor, under the
 * base) and "Sell if below $105 · only on the close" (a failed breakout):
 * neither replaces the other, the floor stays the one the Auto stop reads,
 * and the close sale goes to the agent when it fires.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { applyTriggerOps } from "./ops";
import { resolveLadder } from "./levels";
import { levelSlotOf } from "./price-levels";
import { triggerSlot } from "./condition/slot";
import { protectiveRatchetViolations } from "./ratchet";
import { sentenceOf } from "./condition";
import { autoStopOps } from "@/lib/trading/auto-stop";
import { PLAYBOOK_TEMPLATES } from "@/lib/agent/knowledge/playbook-templates";
import type { Trigger } from "./types";

const floor: Trigger = { id: "floor", action: "EXIT", predicate: { watch: "price", is: "below", value: 97.52 }, rationale: "The base's low.", source: "AGENT" };
const closeSale: Trigger = {
  id: "pivot",
  action: "EXIT",
  fireMode: "ASK_NOW",
  predicate: { watch: "price", is: "below", value: 105, settings: { close: true } },
  rationale: "A close back under the pivot is a failed breakout: sell it before the floor.",
  source: "DEFAULT",
  playbook: "PROPOSAL",
};
let n = 0;
const mintId = () => `t${++n}`;
const held = (stored: Trigger[], ops: Parameters<typeof applyTriggerOps>[0]["ops"], actor: "AGENT" | "SYSTEM" | "PRINCIPAL" = "AGENT") =>
  applyTriggerOps({ stored, ops, direction: "LONG", status: "HOLDING", actor, currentPrice: 106, stopCap: { buy: 106, pct: 10 }, mintId });

describe("the sale on the close is its own slot, beside the floor", () => {
  it("a sale at a price that waits for the close is CLOSE_SALE; an intraday one and a watch's Stop watching are the floor", () => {
    expect(levelSlotOf(floor, "LONG")).toBe("FLOOR");
    expect(levelSlotOf(closeSale, "LONG")).toBe("CLOSE_SALE");
    expect(levelSlotOf({ ...closeSale, action: "STOP_WATCHING" }, "LONG")).toBe("FLOOR");
    // A look at the same line is no sale: no slot, as before.
    expect(levelSlotOf({ ...closeSale, action: "REVIEW" }, "LONG")).toBeNull();
    expect(triggerSlot(closeSale)).not.toBe(triggerSlot(floor));
  });

  it("After the buy adds it beside the floor: both are kept, the floor as it was", () => {
    const r = held([floor], [{ op: "add", trigger: { ...closeSale, id: "" } }]);
    expect(r.results.every((x) => x.ok)).toBe(true);
    expect(r.triggers.map(sentenceOf)).toEqual(["Sell if below $97.52", "Sell if below $105 · only on the close"]);
    expect(r.triggers.find((t) => t.id === "floor")).toMatchObject(floor);
  });

  it("one per slot: a second sale on the close collides with the first", () => {
    const r = held([floor, closeSale], [{ op: "add", trigger: { ...closeSale, id: "", predicate: { watch: "price", is: "below", value: 104, settings: { close: true } } } }]);
    expect(r.triggers.filter((t) => levelSlotOf(t, "LONG") === "CLOSE_SALE")).toHaveLength(1);
    expect(r.triggers.find((t) => t.id === "floor")).toMatchObject(floor);
  });

  it("the ladder keeps both: neither overrides the other", () => {
    const ladder = resolveLadder({ thesis: [floor, closeSale], direction: "LONG" });
    expect(ladder.map((t) => t.id).sort()).toEqual(["floor", "pivot"]);
  });

  it("the Auto stop reads the floor only: the sale on the close stays Send to Agent", () => {
    const ops = autoStopOps({ triggers: [floor, closeSale], direction: "LONG", buyPrice: 106, setting: { on: true, pct: 8 } });
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ op: "replace", id: "floor", trigger: { fireMode: "DO_IT" } });
    // With no floor, the setting adds one; it never turns the close sale into an Auto-sell.
    const alone = autoStopOps({ triggers: [closeSale], direction: "LONG", buyPrice: 106, setting: { on: true, pct: 8 } });
    expect(alone).toEqual([expect.objectContaining({ op: "add", trigger: expect.objectContaining({ predicate: { watch: "price", is: "below", value: expect.any(Number) } }) })]);
  });

  it("an agent may tighten it, never take it off or lower it (the owner's switch)", () => {
    expect(held([floor, closeSale], [{ op: "edit", id: "pivot", value: 105.5, rationale: "The pivot, plus the breakout day's gap." }]).results[0]).toMatchObject({ ok: true });
    expect(held([floor, closeSale], [{ op: "remove", id: "pivot" }]).results[0].ok).toBe(false);
    expect(held([floor, closeSale], [{ op: "edit", id: "pivot", value: 103, rationale: "Lower." }]).results[0].ok).toBe(false);
  });

  it("the ratchet follows a stop moved between intraday and the close by its id", () => {
    const toClose = { ...floor, predicate: { watch: "price", is: "below", value: 97.52, settings: { close: true } } } as Trigger;
    expect(protectiveRatchetViolations({ direction: "LONG", before: [floor], after: [toClose], inherited: [] }).map((v) => v.reason)).toEqual(["LOWERED"]);
    expect(protectiveRatchetViolations({ direction: "LONG", before: [toClose], after: [floor], inherited: [] })).toEqual([]);
    // Turned into a look, it is gone as a stop.
    expect(protectiveRatchetViolations({ direction: "LONG", before: [closeSale], after: [{ ...closeSale, action: "REVIEW" }], inherited: [] }).map((v) => v.reason)).toEqual(["REMOVED"]);
  });
});

describe("the playbooks' failure lines (expert review F2-6)", () => {
  const line = (id: keyof typeof PLAYBOOK_TEMPLATES, key: string) =>
    PLAYBOOK_TEMPLATES[id].find((t) => JSON.stringify(t.predicate).includes(key) && t.writtenOn === "PROPOSAL" && JSON.stringify(t.predicate).includes('"close":true'))!;

  it("a close back under the breakout's pivot and back inside the flag are sales sent to the agent, never Auto", () => {
    for (const t of [line("BASE_BREAKOUT", "{pivot}"), line("MOMENTUM_FLAG", "{flagHigh}")]) {
      expect(t).toMatchObject({ action: "EXIT", fireMode: "ASK_NOW" });
      expect(levelSlotOf({ ...t, id: "x" } as unknown as Trigger, "LONG")).toBe("CLOSE_SALE");
    }
  });

  it("the gap day's middle stays a look", () => {
    expect(line("EPISODIC_PIVOT", "{gapDayMid}")).toMatchObject({ action: "REVIEW", fireMode: "ASK_NOW" });
  });
});
