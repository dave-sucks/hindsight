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
import { computeLadderHealth } from "@/lib/agent/ladder-health";
import { holdingLineOps, onStockBySlot, playbookSwitchLine, pricedTemplate } from "@/lib/agent/knowledge/playbooks";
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
    // Turned into a review, it is gone as a stop.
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

  it("the gap day's middle stays a review", () => {
    expect(line("EPISODIC_PIVOT", "{gapDayMid}")).toMatchObject({ action: "REVIEW", fireMode: "ASK_NOW" });
  });
});

// Dec 9 (the two expert reviews, the owner's yes): a sale on the close is the sale on the close whoever wrote it.
describe("the sale on the close is the same line from any hand; it sits beside the floor", () => {
  it("the owner's or an agent's sale on the close is the sale on the close, and Stop when buying puts the floor beside his", () => {
    const his: Trigger = { ...floor, id: "his", source: "PRINCIPAL", predicate: { watch: "price", is: "below", value: 100, settings: { close: true } } };
    expect(levelSlotOf(his, "LONG")).toBe("CLOSE_SALE");
    expect(levelSlotOf({ ...his, source: "AGENT" }, "LONG")).toBe("CLOSE_SALE");
    const ops = autoStopOps({ triggers: [his], direction: "LONG", buyPrice: 106, setting: { on: true, pct: 8 } });
    expect(ops).toEqual([expect.objectContaining({ op: "add", trigger: expect.objectContaining({ predicate: { watch: "price", is: "below", value: expect.any(Number) } }) })]);
  });

  it("an agent's sale on the close goes beside the intraday floor, never in its place", () => {
    const own = { id: "", action: "EXIT", predicate: { watch: "price", is: "below", value: 104, settings: { close: true } }, rationale: "A close under the pivot." } as Trigger;
    const r = held([floor], [{ op: "add", trigger: own }]);
    expect(r.results[0]).toMatchObject({ ok: true, text: "Added: Sell if below $104 · only on the close" });
    expect(r.triggers.map(sentenceOf)).toEqual(["Sell if below $97.52", "Sell if below $104 · only on the close"]);
    // The owner's too.
    const his = held([floor], [{ op: "add", trigger: own }], "PRINCIPAL");
    expect(his.triggers.find((t) => t.id === "floor")).toMatchObject(floor);
    expect(his.triggers).toHaveLength(2);
  });

  it("the ladder's floor is the floor, not the sale on the close above it", () => {
    const health = computeLadderHealth({ direction: "LONG", avgCost: 106, currentPrice: 107, triggers: [floor, closeSale], now: new Date("2026-12-07T15:00:00Z") });
    expect(health?.floor?.triggerId).toBe("floor");
    expect(health?.floor?.price).toBe(97.52);
  });

  it("an edit that makes the sale on the close sell during the day, beside the floor, is refused with the floor named", () => {
    const r = held([floor, closeSale], [{ op: "edit", id: "pivot", close: false }]);
    expect(r.results[0]).toMatchObject({ ok: false, reason: expect.stringContaining('already has "Sell if below $97.52"') });
    expect(r.triggers.find((t) => t.id === "pivot")).toEqual(closeSale);
  });

  it("the owner sets the floor to wait for the close: beside a sale on the close it is refused with that one named; alone, it becomes the sale on the close", () => {
    const r = held([floor, closeSale], [{ op: "edit", id: "floor", close: true }], "PRINCIPAL");
    expect(r.results[0]).toMatchObject({ ok: false, reason: expect.stringContaining('already has "Sell if below $105 · only on the close"') });
    const alone = held([floor], [{ op: "edit", id: "floor", close: true }], "PRINCIPAL");
    expect(alone.results[0].ok).toBe(true);
    const after = alone.triggers.find((t) => t.id === "floor")!;
    expect(levelSlotOf(after, "LONG")).toBe("CLOSE_SALE");
    expect(sentenceOf(after)).toBe("Sell if below $97.52 · only on the close");
  });

  it("the playbook's floor, priced, carries no playbook mark", () => {
    const sellLine = PLAYBOOK_TEMPLATES.BASE_BREAKOUT.find((t) => t.action === "EXIT" && JSON.stringify(t.predicate).includes("{sellPrice}"))!;
    const priced = pricedTemplate(sellLine, { chart: null, buy: 106, sale: 97.52 });
    expect("trigger" in priced && priced.trigger.playbook).toBeFalsy();
  });
});

describe("CSCO's pivot look counts as the breakout's line (the second read of #1320)", () => {
  // CSCO on Dec 4: bought over a $105.42 pivot; its look at a close under the pivot was written before the line became a sale.
  const look: Trigger = { id: "look", action: "REVIEW", fireMode: "ASK_NOW", source: "DEFAULT", playbook: "PROPOSAL", predicate: { watch: "price", is: "below", value: 105.42, settings: { close: true } }, rationale: "A close back under the pivot." };
  const cscoFloor: Trigger = { id: "floor", action: "EXIT", fireMode: "DO_IT", source: "AGENT", predicate: { watch: "price", is: "below", value: 101.98 }, rationale: "Under the base." };
  const chart = { price: 107, base: { pivot: 105.42, low: 99 }, gaps: [], reportDay: null, range: { high20: 108, low20: 99, high52w: 108, low52w: 60 }, swings: { lastHigh: null, lastLow: null } };
  const pivotLine = PLAYBOOK_TEMPLATES.BASE_BREAKOUT.find((t) => JSON.stringify(t.predicate).includes("{pivot}") && t.writtenOn === "PROPOSAL")!;

  it("After the buy and a switch don't write the sale beside it", () => {
    const { ops, notWritten } = holdingLineOps(PLAYBOOK_TEMPLATES.BASE_BREAKOUT, [cscoFloor, look], { chart: chart as never, buy: 106, sale: 101.98 });
    expect(ops.some((o) => o.op === "add" && o.trigger.action === "EXIT")).toBe(false);
    expect(notWritten.map((n) => n.text)).toContain("Kept Review if below $105.42 · only on the close; the playbook's Sell if below $105.42 · only on the close not written");
  });

  it("the playbook block marks it on the stock", () => {
    expect(onStockBySlot([cscoFloor, look])(pivotLine)).toBe("Review if below $105.42 · only on the close");
  });

  // The third read of #1320: the owner's look on the close is his, never the breakout's line.
  it("the owner's own review on the close is no stand-in: the sale is written and the block says it's not on the stock", () => {
    const his: Trigger = { ...look, id: "his", source: "PRINCIPAL", predicate: { watch: "price", is: "below", value: 70.2, settings: { close: true } } };
    expect(onStockBySlot([cscoFloor, his])(pivotLine)).toBeNull();
    const { ops } = holdingLineOps(PLAYBOOK_TEMPLATES.BASE_BREAKOUT, [cscoFloor, his], { chart: chart as never, buy: 106, sale: 101.98 });
    expect(ops.some((o) => o.op === "add" && sentenceOf(o.trigger) === "Sell if below $105.42 · only on the close")).toBe(true);
  });

  it("a look at a price above is no match for a trim's line", () => {
    const owners: Trigger = { id: "owners", action: "REVIEW", source: "PRINCIPAL", playbook: "FILL", predicate: { watch: "price", is: "above", value: 95 }, rationale: "Mine." };
    const trim = PLAYBOOK_TEMPLATES.BASE_BREAKOUT.find((t) => t.action === "TRIM")!;
    expect(onStockBySlot([owners])(trim)).toBeNull();
  });
});

describe("a playbook switch that can't take a sale off says which stayed (the second read of #1320)", () => {
  it("names the sale and that the owner removes it", () => {
    expect(playbookSwitchLine({ from: "BASE_BREAKOUT", to: "MA_PULLBACK", off: 1, on: 3, floor: "Sell if below $97.52", stayed: ["Sell if below $105 · only on the close"] })).toContain(
      'Still on it from the old playbook, and only the owner can remove it: "Sell if below $105 · only on the close".',
    );
  });
});

// The second read of #1320 (Fable): the ratchet pairs a stop with itself by id only across intraday and the close.
describe("an agent can't swap a stop for another rule under the same id", () => {
  const rewrites: Array<[string, Trigger, object]> = [
    ["the floor → down 40% from the high", floor, { watch: "move", is: "below", value: 40, variable: "peak" }],
    ["the floor → down 8% from yesterday's close", floor, { watch: "move", is: "below", value: 8, variable: "prev_close" }],
    ["the floor → down 5% from what we paid", floor, { watch: "move", is: "below", value: 5, variable: "entry" }],
    ["the sale on the close → down 40% from the high", closeSale, { watch: "move", is: "below", value: 40, variable: "peak" }],
  ];
  it.each(rewrites)("%s is refused as a removal", (_name, target, predicate) => {
    const r = held([floor, closeSale], [{ op: "edit", id: target.id, predicate: predicate as never, rationale: "Another rule." }]);
    expect(r.results[0].ok).toBe(false);
    expect(r.triggers.find((t) => t.id === target.id)).toEqual(target);
  });

  it("two steps can't take the sale on the close off: moving it intraday beside the floor is refused, and removing it is", () => {
    const step1 = held([floor, closeSale], [{ op: "edit", id: "pivot", close: false }]);
    expect(step1.results[0].ok).toBe(false);
    const step2 = held(step1.triggers, [{ op: "remove", id: "pivot" }]);
    expect(step2.results[0].ok).toBe(false);
    // Stored first or second, the floor stays too.
    expect(held([closeSale, floor], [{ op: "edit", id: "pivot", close: false }]).results[0].ok).toBe(false);
    expect(held([closeSale, floor], [{ op: "remove", id: "floor" }]).results[0].ok).toBe(false);
  });
});

describe("code sets a floor or a target by its price; the sale on the close is written as a trigger (the third read of #1320)", () => {
  it("the level op doesn't offer CLOSE_SALE", () => {
    // @ts-expect-error CLOSE_SALE is no slot a level op sets
    const op: Parameters<typeof applyTriggerOps>[0]["ops"][number] = { op: "level", slot: "CLOSE_SALE", price: 100 };
    void op;
  });
});
