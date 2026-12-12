/**
 * ops.test.ts — the per-trigger edit contract (DAV-242).
 *
 * Every trigger change is one op on one trigger: add, edit by id, remove by
 * id, or a plan level (target / stop) as the same op on the slot's
 * trigger. These pin what the replace-all write could never give: a second
 * floor replaces the first, an edited trigger keeps its id
 * and fired state, a refused op is returned by id while the rest lands, and
 * the sentence moves with the number.
 */

import type { Condition } from "@/lib/agent/triggers/condition";
import { acceptedOps, applyTriggerOps, checkLadder, describeTrigger, nameOf } from "./ops";
import type { Trigger } from "./types";

let seq = 0;
const mintId = () => `new-${++seq}`;

const buy: Trigger = {
  id: "buy",
  predicate: { watch: "price", is: "above", value: 183 },
  action: "ENTER",
  rationale: "Buy level — start the position when the price breaks above $183.00.",
  source: "AGENT",
};
const target: Trigger = {
  id: "target",
  predicate: { watch: "price", is: "above", value: 250 },
  action: "REVIEW",
  rationale: "Target $250.00 — decide here: take it, trim it, or raise the target.",
  source: "DEFAULT",
};
const floor: Trigger = {
  id: "floor",
  predicate: { watch: "price", is: "below", value: 150 },
  action: "EXIT",
  rationale: "Floor — sell if the price drops to $150.00. Below this the plan is wrong.",
  source: "AGENT",
};
/** The same line on a stock we only watch: its own action. */
const stopLine: Trigger = { ...floor, action: "STOP_WATCHING", rationale: "Below $150.00 the setup is wrong, so I stop watching it." };
const clock: Trigger = {
  id: "clock",
  predicate: { watch: "repeat", value: 7 },
  action: "REVIEW",
  rationale: "Look at this every 7 days, counting from the last real review.",
  source: "AGENT",
};

const watch = (ops: Parameters<typeof applyTriggerOps>[0]["ops"], stored = [buy, target, stopLine, clock]) =>
  applyTriggerOps({ stored, ops, direction: "LONG", status: "WATCHING", actor: "AGENT", mintId });

beforeEach(() => {
  seq = 0;
});

describe("applyTriggerOps — triggers stack; one per price slot; an exact duplicate edits", () => {
  it("a buy on the other side of the price stacks beside the first (Dave, Dec 9: buys at prices stack)", () => {
    const out = watch([
      {
        op: "add",
        trigger: {
          id: "",
          predicate: { watch: "price", is: "below", value: 175 },
          action: "ENTER",
          rationale: "Buy the pullback to $175 instead.",
        },
      },
    ]);
    expect(out.results).toEqual([
      { op: "add", id: "new-1", ok: true, text: "Added: Buy if below $175", saved: "Buy if below $175 · when it fires: Send to Agent: an agent looks right away — Buy the pullback to $175 instead." },
    ]);
    const buys = out.triggers.filter((t) => t.action === "ENTER");
    expect(buys).toHaveLength(2);
    expect(buys[0]).toMatchObject({ id: "buy", predicate: { watch: "price", is: "above", value: 183 } });
    expect(buys[1]).toMatchObject({
      id: "new-1",
      predicate: { watch: "price", is: "below", value: 175 },
      rationale: "Buy the pullback to $175 instead.",
    });
  });

  it("an Activity line calls only the review clock \"Review cadence\"; another repeat says its action", () => {
    const every = (action: Trigger["action"]) => ({ id: "r", predicate: { watch: "repeat", value: 30 }, action, rationale: "" }) as Trigger;
    expect(nameOf(every("REVIEW"), "LONG")).toBe("Review cadence");
    expect(nameOf(every("EXIT"), "LONG")).toBe("Sell every 30 days");
    expect(nameOf(every("STOP_WATCHING"), "LONG")).toBe("Stop watching");
  });

  it("a second review cadence stacks beside the first (Dave, Dec 9: triggers stack)", () => {
    const out = watch([
      {
        op: "add",
        trigger: {
          id: "",
          predicate: { watch: "repeat", value: 14 },
          action: "REVIEW",
          rationale: "Every two weeks too.",
        },
      },
    ]);
    expect(out.results[0]).toMatchObject({ op: "add", id: "new-1", ok: true });
    expect(out.triggers.filter((t) => (t.predicate as Condition).watch === "repeat").map((t) => t.id)).toEqual(["clock", "new-1"]);
  });

  it("two reviews and two buys on one side at two prices stack", () => {
    const at = (value: number, action: Trigger["action"]) => ({ op: "add" as const, trigger: { id: "", predicate: { watch: "price", is: "above", value }, action, rationale: `At $${value}.` } as Trigger });
    const out = watch([at(260, "REVIEW"), at(190, "ENTER")]);
    expect(out.results.map((r) => [r.op, r.ok])).toEqual([["add", true], ["add", true]]);
    expect(out.triggers.filter((t) => t.action === "REVIEW" && (t.predicate as Condition).watch === "price").map((t) => (t.predicate as Condition).value)).toEqual([250, 260]);
    expect(out.triggers.filter((t) => t.action === "ENTER").map((t) => (t.predicate as Condition).value)).toEqual([183, 190]);
  });

  it("two trims at two prices stack on a holding", () => {
    const trim = (value: number) => ({ id: "", predicate: { watch: "price", is: "above", value }, action: "TRIM", trimPct: 33, rationale: `A third at $${value}.` }) as Trigger;
    const one = applyTriggerOps({ stored: [floor], ops: [{ op: "add", trigger: trim(220) }], direction: "LONG", status: "HOLDING", actor: "AGENT", mintId: () => "a" });
    const two = applyTriggerOps({ stored: one.triggers, ops: [{ op: "add", trigger: trim(260) }], direction: "LONG", status: "HOLDING", actor: "AGENT", mintId: () => "b" });
    expect(two.results[0]).toMatchObject({ op: "add", id: "b", ok: true, text: "Added: Trim 33% if above $260" });
    expect(two.triggers.filter((t) => t.action === "TRIM").map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("an add that says exactly what a trigger already says edits that one", () => {
    const out = watch([{ op: "add", trigger: { id: "", predicate: { watch: "repeat", value: 7 }, action: "REVIEW", rationale: "Weekly, while the report nears." } }]);
    expect(out.results[0]).toMatchObject({ op: "edit", id: "clock", ok: true, text: "Review cadence: wording updated" });
    expect(out.triggers.filter((t) => (t.predicate as Condition).watch === "repeat")).toHaveLength(1);
  });

  it("a genuinely new trigger is added with a minted id", () => {
    const out = watch([
      {
        op: "add",
        trigger: {
          id: "",
          predicate: { watch: "report", is: "after", value: 0 },
          action: "REVIEW",
          rationale: "A beat re-opens the question.",
        },
      },
    ]);
    expect(out.results[0]).toEqual({ op: "add", id: "new-1", ok: true, text: "Added: Review if on the report's first trading day", saved: "Review if on the report's first trading day · when it fires: Flag for Review: the next morning review looks — A beat re-opens the question." });
    expect(out.triggers.find((t) => t.id === "new-1")?.source).toBe("AGENT");
  });
});

describe("applyTriggerOps — edits", () => {
  it("an agent's level edit without a rationale is refused, by id", () => {
    const out = watch([{ op: "edit", id: "buy", value: 190 }]);
    expect(out.results[0]).toMatchObject({ op: "edit", id: "buy", ok: false, text: "Buy $183 → $190" });
    expect(out.results[0].reason).toMatch(/Resend this edit with `reason`/);
    expect(out.triggers).toEqual([buy, target, stopLine, clock]);
  });

  it("the sentence moves with the number on a fill's level op (MU's $969 floor said $935 — DAV-231)", () => {
    const out = applyTriggerOps({
      stored: [{ ...floor, predicate: { watch: "price", is: "below", value: 935 }, rationale: "Exit below $935 — the protective line raised on 8/24." }],
      ops: [{ op: "level", slot: "FLOOR", price: 969 }],
      direction: "LONG",
      status: "HOLDING",
      actor: "SYSTEM",
      mintId,
    });
    expect(out.results[0]).toEqual({ op: "edit", id: "floor", ok: true, text: "Stop $935 → $969 (tightened)", saved: "Sell if below $969 · when it fires: Send to Agent: an agent looks right away — Exit below $969 — the protective line raised on 8/24." });
    expect(out.triggers[0].rationale).toBe("Exit below $969 — the protective line raised on 8/24.");
  });

  it("an edit keeps the id; a new number is a new trigger to fire, so its fire state starts fresh", () => {
    const fired = { ...buy, lastFiredAt: "2026-09-08T14:00:00.000Z", falseAtCloseAt: "2026-09-07T20:20:00.000Z" };
    const out = watch([{ op: "edit", id: "buy", value: 190, rationale: "Confirmation is above the repair range now." }], [fired, target, floor]);
    const next = out.triggers.find((t) => t.id === "buy")!;
    expect(next.lastFiredAt).toBeUndefined();
    expect(next.falseAtCloseAt).toBeUndefined();
    expect(next.predicate).toEqual({ watch: "price", is: "above", value: 190 });
    expect(next.rationale).toBe("Confirmation is above the repair range now.");
  });

  it("an edit that changes only how it fires keeps its fire state", () => {
    const fired = { ...buy, lastFiredAt: "2026-09-08T14:00:00.000Z" };
    const out = applyTriggerOps({ stored: [fired, target, floor], ops: [{ op: "edit", id: "buy", fireMode: "DO_IT" }], direction: "LONG", status: "WATCHING", actor: "PRINCIPAL", mintId });
    expect(out.triggers.find((t) => t.id === "buy")!.lastFiredAt).toBe("2026-09-08T14:00:00.000Z");
  });

  it("a level edit on a trigger with a different kind of number is refused", () => {
    const out = watch([{ op: "edit", id: "clock", value: 10, unit: "level", rationale: "x" }]);
    expect(out.results[0].ok).toBe(false);
    expect(out.results[0].reason).toMatch(/number isn't a price.*Send its new number in `value`/);
  });

  it("a value edit is in the trigger's own unit: on the review clock it is the days", () => {
    const out = watch([{ op: "edit", id: "clock", value: 10, rationale: "x" }]);
    expect(out.results[0].ok).toBe(true);
    expect(out.results[0].text).toBe("Review cadence 7 days → 10 days");
  });

  it("an edit that changes nothing is reported as nothing", () => {
    const out = watch([{ op: "edit", id: "buy", value: 183 }]);
    expect(out.results[0]).toMatchObject({ ok: false, reason: expect.stringMatching(/Nothing to change/) });
  });

  it("an inherited trigger cannot be edited here — add an override instead", () => {
    const out = applyTriggerOps({
      stored: [floor],
      inherited: [{ id: "acct-trail", predicate: { watch: "move", is: "below", value: 8, variable: "peak" }, action: "EXIT", rationale: "trail", level: "ACCOUNT", inherited: true }],
      ops: [{ op: "edit", id: "acct-trail", value: 6, rationale: "tighter" }],
      direction: "LONG",
      status: "HOLDING",
      actor: "AGENT",
      mintId,
    });
    expect(out.results[0]).toMatchObject({ ok: false, reason: expect.stringMatching(/the account's rule .*only the owner changes it\. To change it for this stock, add the stock's own trigger of that kind/) });
  });
});

describe("applyTriggerOps — the ratchet, per op", () => {
  const held = (ops: Parameters<typeof applyTriggerOps>[0]["ops"]) =>
    applyTriggerOps({ stored: [target, floor, clock], ops, direction: "LONG", status: "HOLDING", actor: "AGENT", mintId });

  it("a loosened held stop is refused by itself while the rest lands (SMMT, #612)", () => {
    const out = held([
      { op: "edit", id: "floor", value: 140, rationale: "Wider, under the base." },
      { op: "edit", id: "clock", value: 1, rationale: "Daily into the catalyst." },
    ]);
    expect(out.results).toEqual([
      { op: "edit", id: "floor", ok: false, text: "Stop $150 → $140 (loosened)", reason: expect.stringMatching(/stays, not .*only the owner lowers a floor on a stock we own/), to: 140 },
      { op: "edit", id: "clock", ok: true, text: "Review cadence 7 days → 1 days", saved: "Review every 1 day · when it fires: Flag for Review: the next morning review looks — Daily into the catalyst." },
    ]);
    expect(out.triggers.find((t) => t.id === "floor")!.predicate).toEqual({ watch: "price", is: "below", value: 150 });
    expect(out.triggers.find((t) => t.id === "clock")!.predicate).toEqual({ watch: "repeat", value: 1 });
  });

  it("removing a protective sell trigger on a held stock is refused", () => {
    const out = held([{ op: "remove", id: "floor" }]);
    expect(out.results[0]).toMatchObject({ op: "remove", id: "floor", ok: false });
    expect(out.triggers).toHaveLength(3);
  });

  it("the principal may lower a held stop — the ratchet is for agents", () => {
    const out = applyTriggerOps({ stored: [target, floor], ops: [{ op: "edit", id: "floor", value: 140 }], direction: "LONG", status: "HOLDING", actor: "PRINCIPAL", mintId });
    expect(out.results[0]).toMatchObject({ ok: true, text: "Stop $150 → $140 (loosened)" });
    expect(out.triggers.find((t) => t.id === "floor")).toMatchObject({ source: "PRINCIPAL", rationale: "Floor — sell if the price drops to $140.00. Below this the plan is wrong." });
  });
});

describe("applyTriggerOps — buys at prices stack; a second floor replaces the first", () => {
  it("a pullback buy under the price and a breakout buy over it both save", () => {
    const pullback: Trigger = { id: "", predicate: { watch: "price", is: "below", value: 100 }, action: "ENTER", rationale: "Buy the pullback to $100." };
    const breakout: Trigger = { id: "", predicate: { watch: "price", is: "above", value: 120 }, action: "ENTER", rationale: "Buy the breakout over $120." };
    const out = applyTriggerOps({
      stored: [],
      ops: [
        { op: "add", trigger: pullback },
        { op: "add", trigger: breakout },
      ],
      direction: "LONG",
      status: "WATCHING",
      actor: "AGENT",
      currentPrice: 110,
      mintId,
    });
    expect(out.results.map((r) => r.ok)).toEqual([true, true]);
    expect(out.triggers.filter((t) => t.action === "ENTER").map((t) => t.predicate)).toEqual([pullback.predicate, breakout.predicate]);
  });

  it("a second floor replaces the first, and its line says so", () => {
    const second: Trigger = { id: "", predicate: { watch: "price", is: "below", value: 155 }, action: "EXIT", rationale: "Under the new base low." };
    const out = applyTriggerOps({ stored: [floor], ops: [{ op: "add", trigger: second }], direction: "LONG", status: "HOLDING", actor: "AGENT", currentPrice: 170, mintId });
    expect(out.results[0]).toMatchObject({ ok: true, text: `Replaced "${describeTrigger(floor)}" with "${describeTrigger({ ...floor, predicate: second.predicate })}"` });
    expect(out.triggers.filter((t) => t.action === "EXIT").map((t) => t.predicate)).toEqual([second.predicate]);
  });
});

describe("applyTriggerOps — a removal and its replacement in one call", () => {
  // Deletions apply before writes. In the order sent, a new trigger landed
  // on the one it replaced (one per bucket made it an edit) and the removal
  // deleted both: eight saves 09-15 → 09-28. VST's is replayed through
  // update_thesis in update-thesis.replace-trigger-replay.test.ts.

  it("HPE 2026-09-15: the writer's new buy at $57.25 replaces the $58.50 one instead of being deleted with it", () => {
    // Writer run cmu30r2u20002sky7xsjj9m2u, ids from its audit row. The
    // call's three edits touched other triggers and are left out. On main
    // the save read "Entry $58.50 → $57.25 … Removed: buy above $57.25" and
    // HPE was left with no buy.
    const hpe: Trigger[] = [
      { id: "eb59bfe1", predicate: { watch: "price", is: "above", value: 58.5 }, action: "ENTER", rationale: "Buy above $58.50.", source: "AGENT" },
      // Stored as a sale until the 2026-11-16 migration made it the Stop watching line it was.
      { id: "0127a7f6", predicate: { watch: "price", is: "below", value: 54.9 }, action: "STOP_WATCHING", rationale: "Floor $54.90.", source: "AGENT" },
      { id: "d5dc23fd", predicate: { watch: "price", is: "above", value: 66.5 }, action: "REVIEW", rationale: "Target $66.50.", source: "AGENT" },
    ];
    const out = watch(
      [
        { op: "add", trigger: { id: "", predicate: { watch: "price", is: "above", value: 57.25 }, action: "ENTER", rationale: "Buy the reclaim of $57.25." } },
        { op: "remove", id: "eb59bfe1" },
        { op: "remove", id: "0127a7f6" },
        { op: "remove", id: "d5dc23fd" },
      ],
      hpe,
    );
    // Its Stop watching line stays: an agent can't take one off (the owner, 2026-11-25). The rest lands.
    expect(out.results).toEqual([
      { op: "remove", id: "eb59bfe1", ok: true, text: "Removed: Buy if above $58.50" },
      expect.objectContaining({ op: "remove", id: "0127a7f6", ok: false, reason: expect.stringContaining("A Stop watching line only tightens") }),
      { op: "remove", id: "d5dc23fd", ok: true, text: "Removed: Review if above $66.50" },
      { op: "add", id: "new-1", ok: true, text: "Added: Buy if above $57.25", saved: "Buy if above $57.25 · when it fires: Send to Agent: an agent looks right away — Buy the reclaim of $57.25." },
    ]);
    expect(out.triggers.map((t) => t.id).sort()).toEqual(["0127a7f6", "new-1"]);
    expect(out.triggers).toContainEqual(expect.objectContaining({ id: "new-1", action: "ENTER", predicate: { watch: "price", is: "above", value: 57.25 } }));
  });

  it("an edit of a trigger the same call removes lands neither; it comes back by id — say which — and the rest lands", () => {
    const out = watch([
      { op: "edit", id: "clock", value: 14, rationale: "Every two weeks until the print." },
      { op: "remove", id: "clock" },
      { op: "remove", id: "floor" },
    ]);
    expect(out.results).toEqual([
      {
        op: "edit",
        id: "clock",
        ok: false,
        text: "Edit and remove: Review every 7 days",
        reason: "Edited and removed in the same call — say which: send the edit or the removal, not both.",
      },
      expect.objectContaining({ op: "remove", id: "floor", ok: false, reason: expect.stringContaining("A Stop watching line only tightens") }),
    ]);
    expect(out.triggers.find((t) => t.id === "clock")).toEqual(expect.objectContaining({ predicate: { watch: "repeat", value: 7 } }));
  });

  it("on a stock we own the removal is refused, so the replacement edits the floor that stays — and may only tighten", () => {
    const held = (level: number) =>
      applyTriggerOps({
        stored: [target, floor, clock],
        ops: [
          { op: "add", trigger: { id: "", predicate: { watch: "price", is: "below", value: level }, action: "EXIT", rationale: `Floor — sell below $${level}.` } },
          { op: "remove", id: "floor" },
        ],
        direction: "LONG",
        status: "HOLDING",
        actor: "AGENT",
        mintId,
      });
    const looser = held(140);
    expect(looser.results.map((r) => [r.op, r.ok])).toEqual([["remove", false], ["edit", false]]);
    expect(looser.triggers.find((t) => t.id === "floor")!.predicate).toEqual({ watch: "price", is: "below", value: 150 });

    const tighter = held(155);
    expect(tighter.results.map((r) => [r.op, r.ok, r.text])).toEqual([
      ["remove", false, "Removed: Sell if below $150"],
      ["edit", true, 'Replaced "Sell if below $150" with "Sell if below $155"'],
    ]);
    expect(tighter.triggers.find((t) => t.id === "floor")!.predicate).toEqual({ watch: "price", is: "below", value: 155 });
  });
});

describe("checkLadder — the one check after all ops", () => {
  it("accepts a plan the ops leave under 2:1 (ETN 432 / 490 / 355): the ratio is not a rule", () => {
    const out = watch([{ op: "edit", id: "buy", value: 432, rationale: "Confirmation above the repair range." }], [
      buy,
      { ...target, predicate: { watch: "price", is: "above", value: 490 } },
      { ...stopLine, predicate: { watch: "price", is: "below", value: 355 } },
    ]);
    const check = checkLadder({ triggers: out.triggers, direction: "LONG", status: "WATCHING", actor: "AGENT" });
    expect(check).toEqual({ ok: true });
  });

  it("no order of a buy, floor and upside line is checked: each trigger means what it says (2026-11-16)", () => {
    const under: Trigger[] = [buy, { ...target, predicate: { watch: "price", is: "above", value: 490 } }, { ...stopLine, predicate: { watch: "price", is: "below", value: 355 } }];
    const moved = applyTriggerOps({ stored: under, ops: [{ op: "edit", id: "buy", value: 432 }], direction: "LONG", status: "WATCHING", actor: "PRINCIPAL", mintId });
    expect(checkLadder({ triggers: moved.triggers, direction: "LONG", status: "WATCHING", actor: "PRINCIPAL" }).ok).toBe(true);
    const crossed = applyTriggerOps({ stored: under, ops: [{ op: "edit", id: "floor", value: 400 }], direction: "LONG", status: "WATCHING", actor: "PRINCIPAL", mintId });
    expect(checkLadder({ triggers: crossed.triggers, direction: "LONG", status: "WATCHING", actor: "PRINCIPAL" })).toEqual({ ok: true });
  });

  it("passes a legal list, and hands back no level of its own (nothing stores one)", () => {
    const check = checkLadder({ triggers: [buy, target, stopLine], direction: "LONG", status: "WATCHING", actor: "AGENT" });
    expect(check).toEqual({ ok: true });
  });

  it("a Stop watching line with no buy is a watch, not a half plan", () => {
    const check = checkLadder({ triggers: [stopLine], direction: "LONG", status: "WATCHING", actor: "AGENT" });
    expect(check).toEqual({ ok: true });
  });

  it("a held stock is satisfied by an inherited sell trigger", () => {
    const check = checkLadder({
      triggers: [clock],
      inherited: [{ id: "acct-trail", predicate: { watch: "move", is: "below", value: 8, variable: "peak" }, action: "EXIT", rationale: "trail", level: "ACCOUNT", inherited: true }],
      direction: "LONG",
      status: "HOLDING",
      actor: "AGENT",
    });
    expect(check.ok).toBe(true);
  });
});

describe("describeTrigger", () => {
  it("says a trigger the way the pill does", () => {
    expect(describeTrigger(buy)).toBe("Buy if above $183");
    expect(describeTrigger(floor)).toBe("Sell if below $150");
    expect(describeTrigger({ ...floor, action: "STOP_WATCHING" })).toBe("Stop watching if below $150");
    expect(describeTrigger(clock)).toBe("Review every 7 days");
    expect(describeTrigger({ ...clock, predicate: { watch: "report", is: "after", value: 0 } })).toBe("Review if on the report's first trading day");
  });
});

describe("applyTriggerOps — a watch's Stop watching line only tightens (the owner, 2026-11-25)", () => {
  // Nov 19: the watch rewrite's Writer runs took the line off ETN and BWXT, and a
  // Writer lowered CGEM's from $12.77 to $8.47; the watches stayed on after
  // breaking their own lines.
  const line = (value: number, extra: Partial<Trigger> = {}): Trigger => ({ ...stopLine, predicate: { watch: "price", is: "below", value, settings: { close: true } }, ...extra });
  const onWatch = (ops: Parameters<typeof applyTriggerOps>[0]["ops"], actor: "AGENT" | "PRINCIPAL" | "SYSTEM" = "AGENT") =>
    applyTriggerOps({ stored: [buy, line(150), clock], ops, direction: "LONG", status: "WATCHING", actor, mintId });

  it("an agent can't take it off while the stock keeps a buy", () => {
    const out = onWatch([{ op: "remove", id: "floor" }]);
    expect(out.results).toEqual([expect.objectContaining({ op: "remove", id: "floor", ok: false, reason: expect.stringContaining("comes off only with the stock's buy") })]);
    expect(out.triggers.some((t) => t.action === "STOP_WATCHING")).toBe(true);
  });

  it("it comes off with the buy, in either order, as the Writer takes both off when there is no price worth waiting for", () => {
    for (const ops of [[{ op: "remove", id: "floor" }, { op: "remove", id: "buy" }], [{ op: "remove", id: "buy" }, { op: "remove", id: "floor" }]] as const) {
      const out = onWatch([...ops]);
      expect(out.results.every((r) => r.ok)).toBe(true);
      expect(out.triggers.map((t) => t.id)).toEqual(["clock"]);
    }
    // A new buy in the same call is a buy that stays.
    const swapped = onWatch([{ op: "remove", id: "floor" }, { op: "remove", id: "buy" }, { op: "add", trigger: { ...buy, id: "", rationale: "A new buy." } }]);
    expect(swapped.results.find((r) => r.id === "floor")).toEqual(expect.objectContaining({ ok: false }));
  });

  it("each line is followed by its id: a second line of the kind on an old row is guarded too", () => {
    const out = applyTriggerOps({ stored: [buy, line(150), line(140, { id: "floor-2" })], ops: [{ op: "remove", id: "floor-2" }], direction: "LONG", status: "WATCHING", actor: "AGENT", mintId });
    expect(out.results[0]).toEqual(expect.objectContaining({ id: "floor-2", ok: false }));
    expect(out.triggers.map((t) => t.id)).toContain("floor-2");
  });

  it("a two-condition line can't be loosened in one of its parts, and tightens in either (BWXT's 'down 5% on the day on 1.5× volume')", () => {
    const pair: Trigger = { ...stopLine, id: "pair", predicate: { match: "all", conditions: [{ watch: "move", is: "below", value: 5, variable: "day" }, { watch: "volume", is: "above", value: 1.5 }] } as never };
    const edit = (value: number, part: number) => applyTriggerOps({ stored: [buy, pair], ops: [{ op: "edit", id: "pair", value, part, rationale: "Moved." }], direction: "LONG", status: "WATCHING", actor: "AGENT", mintId });
    expect(edit(50, 1).results[0]).toEqual(expect.objectContaining({ ok: false, reason: expect.stringContaining("loosens it") }));
    expect(edit(8, 0).results[0]).toEqual(expect.objectContaining({ ok: false }));
    expect(edit(1.2, 1).results[0]).toEqual(expect.objectContaining({ ok: true }));
  });

  it("the owner's switch covers it: off, an agent may lower it or take it off with the buy still there (g-audit-watch-line)", () => {
    const off = (ops: Parameters<typeof applyTriggerOps>[0]["ops"]) =>
      applyTriggerOps({ stored: [buy, line(150), clock], ops, direction: "LONG", status: "WATCHING", actor: "AGENT", agentsOnlyRaiseStops: false, mintId });
    const lower = off([{ op: "edit", id: "floor", value: 120, rationale: "Room to breathe." }]);
    expect(lower.results[0]).toEqual(expect.objectContaining({ ok: true }));
    expect(lower.triggers.find((t) => t.id === "floor")!.predicate).toEqual(expect.objectContaining({ value: 120 }));
    expect(off([{ op: "remove", id: "floor" }]).results[0]).toEqual(expect.objectContaining({ ok: true }));
    // On (and absent) is today's rule.
    const on = applyTriggerOps({ stored: [buy, line(150), clock], ops: [{ op: "edit", id: "floor", value: 120, rationale: "Room." }], direction: "LONG", status: "WATCHING", actor: "AGENT", agentsOnlyRaiseStops: true, mintId });
    expect(on.results[0]).toEqual(expect.objectContaining({ ok: false }));
  });

  it("an agent can't lower it, and can raise it", () => {
    const lower = onWatch([{ op: "edit", id: "floor", value: 120, rationale: "Room to breathe." }]);
    expect(lower.results[0]).toEqual(expect.objectContaining({ ok: false, reason: expect.stringContaining("loosens it") }));
    expect(lower.triggers.find((t) => t.id === "floor")!.predicate).toEqual(expect.objectContaining({ value: 150 }));
    const higher = onWatch([{ op: "edit", id: "floor", value: 160, rationale: "The base low moved up." }]);
    expect(higher.results[0]).toEqual(expect.objectContaining({ ok: true }));
    expect(higher.triggers.find((t) => t.id === "floor")!.predicate).toEqual(expect.objectContaining({ value: 160 }));
  });

  it("moving it to another measure is a removal and an add: the removal is refused, so the old line stays beside the new one (WST, Nov 19)", () => {
    const out = onWatch([
      { op: "remove", id: "floor" },
      { op: "add", trigger: { id: "", predicate: { watch: "price", is: "below", variable: "sma200", settings: { close: true } }, action: "STOP_WATCHING", rationale: "Below the 200-day instead." } },
    ]);
    expect(out.results.map((r) => [r.op, r.ok])).toEqual([["remove", false], ["add", true]]);
    expect(out.triggers.filter((t) => t.action === "STOP_WATCHING")).toHaveLength(2);
  });

  it("a window before the event only opens earlier: 21 days before can become 30, never 10; and a line can't start waiting for the close", () => {
    const dated = (value: number): Trigger => ({ ...stopLine, id: "dated", predicate: { watch: "from_date", variable: "event", is: "before", value } });
    const run = (value: number) => applyTriggerOps({ stored: [dated(21)], ops: [{ op: "edit", id: "dated", value, rationale: "Moved." }], direction: "LONG", status: "WATCHING", actor: "AGENT", mintId });
    expect(run(10).results[0]).toEqual(expect.objectContaining({ ok: false }));
    expect(run(30).results[0]).toEqual(expect.objectContaining({ ok: true }));
    const intraday = { ...stopLine, predicate: { watch: "price", is: "below", value: 150 } } as Trigger;
    const later = applyTriggerOps({ stored: [intraday], ops: [{ op: "edit", id: "floor", close: true, rationale: "On the close." } as never], direction: "LONG", status: "WATCHING", actor: "AGENT", mintId });
    expect(later.results[0]).toEqual(expect.objectContaining({ ok: false, reason: expect.stringContaining("loosens it") }));
    expect(later.triggers.find((t) => t.id === "floor")!.predicate).toEqual({ watch: "price", is: "below", value: 150 });
  });

  it("the owner can take it off or lower it; the app's own lines are not an agent's", () => {
    expect(onWatch([{ op: "remove", id: "floor" }], "PRINCIPAL").results[0]).toEqual(expect.objectContaining({ ok: true }));
    expect(onWatch([{ op: "edit", id: "floor", value: 120, rationale: "Wider." }], "PRINCIPAL").results[0]).toEqual(expect.objectContaining({ ok: true }));
    expect(onWatch([{ op: "remove", id: "floor" }], "SYSTEM").results[0]).toEqual(expect.objectContaining({ ok: true }));
  });
});

describe("an edit keeps the side (the live price never picks it)", () => {
  it("PANW 2026-11-30: the buy keeps 'above $350.52' at $397 (edit_triggers' reply then says it is true now)", () => {
    // The buy as the Nov 25 edit added it ("Added: Buy if above $350.52"), and the morning run's edit that day.
    const buy: Trigger = { id: "29828112-37c5-449a-b966-5e40f04266e2", action: "ENTER", predicate: { watch: "price", is: "above", value: 350.52 }, rationale: "Back above the gap.", source: "AGENT" };
    const out = applyTriggerOps({
      stored: [buy],
      ops: [{ op: "edit", id: buy.id, value: 350.52, rationale: "I only want PANW on a fresh reset back to the post-earnings gap floor." }],
      direction: "LONG",
      status: "WATCHING",
      actor: "AGENT",
      currentPrice: 397,
      mintId,
    });
    expect(describeTrigger(out.triggers[0])).toMatch(/^Buy if above \$350\.52/);
    expect(out.results[0]).toMatchObject({ ok: true, text: "Buy: wording updated" });
  });

  it("an add on the other side stacks beside the buy, each keeping the side it wrote", () => {
    const buy: Trigger = { id: "b", action: "ENTER", predicate: { watch: "price", is: "above", value: 350.52 }, rationale: "Back above the gap.", source: "AGENT" };
    const out = applyTriggerOps({
      stored: [buy],
      ops: [{ op: "add", trigger: { id: "", action: "ENTER", predicate: { watch: "price", is: "below", value: 350.52 }, rationale: "A reset back to the gap." } }],
      direction: "LONG",
      status: "WATCHING",
      actor: "AGENT",
      currentPrice: 397,
      mintId,
    });
    expect(out.triggers).toHaveLength(2);
    expect(describeTrigger(out.triggers[0])).toMatch(/^Buy if above \$350\.52/);
    expect(describeTrigger(out.triggers[1])).toMatch(/^Buy if below \$350\.52/);
    expect(out.results[0]).toMatchObject({ ok: true, text: "Added: Buy if below $350.52" });
  });

  it("a floor moved above the price stays a floor (edit_triggers' reply then says it is true now)", () => {
    const flr: Trigger = { id: "f", action: "EXIT", predicate: { watch: "price", is: "below", value: 380 }, rationale: "Floor.", source: "AGENT" };
    const out = applyTriggerOps({ stored: [flr], ops: [{ op: "edit", id: "f", value: 400, rationale: "Lock in the gain." }], direction: "LONG", status: "HOLDING", actor: "AGENT", currentPrice: 397, mintId });
    expect(out.results[0]).toMatchObject({ ok: true, text: "Stop $380 → $400 (tightened)" });
    expect(out.triggers[0].predicate).toMatchObject({ is: "below", value: 400 });
  });

  it("a number moved on the same side keeps its short line", () => {
    const buy: Trigger = { id: "b", action: "ENTER", predicate: { watch: "price", is: "below", value: 350.52 }, rationale: "Back at the gap.", source: "AGENT" };
    const out = applyTriggerOps({ stored: [buy], ops: [{ op: "edit", id: "b", value: 345, rationale: "A little lower." }], direction: "LONG", status: "WATCHING", actor: "AGENT", currentPrice: 397, mintId });
    expect(out.results[0]).toMatchObject({ ok: true, text: "Buy $350.52 → $345" });
  });
});

describe("a stop after the owner says No to its sale, and the owner's \"Agents can only raise a stop\" (Dec 4)", () => {
  const fired: Trigger = { ...floor, lastFiredAt: "2026-12-01T15:00:00.000Z" };
  const edit = (value: number, extra: Partial<Parameters<typeof applyTriggerOps>[0]> = {}, stored: Trigger[] = [fired]) =>
    applyTriggerOps({ stored, ops: [{ op: "edit", id: floor.id, value, rationale: "The next stop goes under the recent low." }], direction: "LONG", status: "HOLDING", actor: "AGENT", currentPrice: 140, mintId, ...extra }).results[0];

  it("stays where it is: an agent may not lower it or take it off", () => {
    expect(edit(130)).toMatchObject({ ok: false });
    const off = applyTriggerOps({ stored: [fired], ops: [{ op: "remove", id: floor.id }], direction: "LONG", status: "HOLDING", actor: "AGENT", currentPrice: 140, mintId }).results[0];
    expect(off).toMatchObject({ ok: false });
  });

  it("an agent may raise its own, past the widest stop too: a raise protects more", () => {
    // NVDA: bought at $218.23, 8% widest ($200.77), a stop at $148 and the price at $149.50.
    const agents: Trigger = { ...floor, predicate: { watch: "price", is: "below", value: 148 }, source: "AGENT" };
    const nvda = { stopCap: { buy: 218.23, pct: 8 }, currentPrice: 149.5 };
    expect(edit(150, nvda, [agents])).toMatchObject({ ok: true });
  });

  it("an agent may raise the owner's, past the widest stop too, and it stays his: his words, the number moved, the raise said as the agent's", () => {
    // NVDA: bought at $218.23, 8% widest ($200.77), the owner's stop at $148 and the price at $149.50.
    const owners: Trigger = { ...floor, predicate: { watch: "price", is: "below", value: 148 }, rationale: "Sell if below $148. You set this.", source: "PRINCIPAL" };
    const nvda = { stopCap: { buy: 218.23, pct: 8 }, currentPrice: 149.5 };
    const out = applyTriggerOps({ stored: [owners], ops: [{ op: "edit", id: floor.id, value: 150, rationale: "Under Friday's low." }], direction: "LONG", status: "HOLDING", actor: "AGENT", mintId, ...nvda });
    expect(out.results[0]).toMatchObject({ ok: true, text: "Stop $148 → $150 (tightened)" });
    expect(out.triggers[0]).toMatchObject({ source: "PRINCIPAL", rationale: "Sell if below $150. You set this. An agent raised it from $148: Under Friday's low." });
    // A second raise keeps his number and says the newest reason.
    const again = applyTriggerOps({ stored: out.triggers, ops: [{ op: "edit", id: floor.id, value: 152, rationale: "Under today's low." }], direction: "LONG", status: "HOLDING", actor: "AGENT", mintId, ...nvda });
    expect(again.triggers[0]).toMatchObject({ source: "PRINCIPAL", rationale: "Sell if below $152. You set this. An agent raised it from $148: Under today's low." });
  });

  it("the owner's stop: lowering it is refused, and with his switch off, raising it too; each says to put it in the note", () => {
    const owners: Trigger = { ...floor, predicate: { watch: "price", is: "below", value: 148 }, source: "PRINCIPAL" };
    const nvda = { stopCap: { buy: 218.23, pct: 8 }, currentPrice: 149.5 };
    const down = edit(140, nvda, [owners]);
    expect(down).toMatchObject({ ok: false });
    expect(down.reason).toContain("only the owner lowers a floor on a stock we own. It is 1.0% under the price.");
    expect(down.reason).toContain("give the price you'd suggest in your note");
    const off = edit(150, { ...nvda, agentsOnlyRaiseStops: false }, [owners]);
    expect(off).toMatchObject({ ok: false });
    expect(off.reason).toContain(`and his "Agents can only tighten a stop" is off: only the owner moves it.`);
  });

  it("off, an agent may lower it inside the analyst's widest stop, measured from the buy", () => {
    const off = { agentsOnlyRaiseStops: false, stopCap: { buy: 160, pct: 10 }, currentPrice: 158 };
    expect(edit(145, off)).toMatchObject({ ok: true });
    expect(edit(140, off)).toMatchObject({ ok: false, reason: expect.stringContaining("no lower than $144.00") });
  });

  it("off, with the price already under the lowest stop allowed, says no stop fits, in numbers", () => {
    const agents: Trigger = { ...floor, predicate: { watch: "price", is: "below", value: 148 }, source: "AGENT" };
    const r = edit(140, { agentsOnlyRaiseStops: false, stopCap: { buy: 218.23, pct: 8 }, currentPrice: 149.5 }, [agents]);
    expect(r).toMatchObject({ ok: false });
    expect(r.reason).toContain("No stop under today's $149.50 fits: 8% under our $218.23 buy is $200.77. Propose the sale, or the owner sets the stop.");
  });
});

describe("an edit that changes a trigger's condition (g-edit-condition)", () => {
  const withVolume = { match: "all" as const, conditions: [{ watch: "price" as const, is: "above" as const, value: 183 }, { watch: "volume" as const, value: 1.5 }] };
  const held = (ops: Parameters<typeof applyTriggerOps>[0]["ops"], stored: Trigger[] = [floor]) =>
    applyTriggerOps({ stored, ops, direction: "LONG", status: "HOLDING", actor: "AGENT", currentPrice: 170, mintId });

  it("adds volume to a buy: the same id, a fresh fire, and the line says what it now reads", () => {
    const fired = { ...buy, lastFiredAt: "2026-12-01T15:00:00.000Z" };
    const out = watch([{ op: "edit", id: "buy", predicate: withVolume as never, rationale: "Only a breakout on volume is the real one." }], [fired, target, stopLine, clock]);
    expect(out.results[0]).toMatchObject({ op: "edit", id: "buy", ok: true });
    const edited = out.triggers.find((t) => t.id === "buy")!;
    expect(edited.predicate).toEqual(withVolume);
    expect(edited.lastFiredAt).toBeUndefined();
    expect(edited.rationale).toBe("Only a breakout on volume is the real one.");
    expect(out.results[0].text).toBe(`${describeTrigger(buy)} → ${describeTrigger(edited)}`);
    expect(out.results[0].saved?.startsWith(describeTrigger(edited))).toBe(true);
  });

  it("needs its reason, and its number inside the condition", () => {
    expect(watch([{ op: "edit", id: "buy", predicate: withVolume as never }]).results[0]).toMatchObject({ ok: false, reason: expect.stringContaining("needs its reason") });
    expect(watch([{ op: "edit", id: "buy", value: 190, predicate: withVolume as never, rationale: "x" }]).results[0]).toMatchObject({ ok: false, reason: expect.stringContaining("inside the new condition") });
  });

  it("goes through every refusal: the floor only goes up, and a kind of trigger the stock already has", () => {
    // A floor moved down by a new condition is still a lowered floor.
    expect(held([{ op: "edit", id: "floor", predicate: { watch: "price", is: "below", value: 140 } as never, rationale: "Under the base." }]).results[0]).toMatchObject({ ok: false });
    // Up is fine.
    expect(held([{ op: "edit", id: "floor", predicate: { watch: "price", is: "below", value: 155 } as never, rationale: "Under the new base." }]).results[0]).toMatchObject({ ok: true });
    // A review turned into a second floor clashes with the one the stock has.
    const look: Trigger = { id: "look", predicate: { watch: "price", is: "below", value: 160 }, action: "REVIEW", rationale: "A look at $160.", source: "AGENT" };
    const r = held([{ op: "edit", id: "look", action: "EXIT", predicate: { watch: "price", is: "below", value: 158 } as never, rationale: "Sell under $158." }], [floor, look]).results[0];
    expect(r).toMatchObject({ ok: false, reason: expect.stringContaining('already has "Sell if below $150"') });
  });

  it("on a watch, a sale-side condition is refused as on an add", () => {
    const r = watch([{ op: "edit", id: "buy", action: "EXIT", predicate: { watch: "price", is: "below", value: 170 } as never, rationale: "x" }]).results[0];
    expect(r.ok).toBe(false);
  });
});

describe("applyTriggerOps — the owner's yes in his chat lets through what his ratchet keeps for him (owners-yes.ts)", () => {
  const line = { ...stopLine, predicate: { watch: "price", is: "below", value: 150, settings: { close: true } } } as Trigger;
  const onWatch = (ops: Parameters<typeof applyTriggerOps>[0]["ops"], ownersYes?: boolean) =>
    applyTriggerOps({ stored: [buy, line, clock], ops, direction: "LONG", status: "WATCHING", actor: "AGENT", ownersYes, mintId });
  const held = (ops: Parameters<typeof applyTriggerOps>[0]["ops"], ownersYes?: boolean) =>
    applyTriggerOps({ stored: [target, floor, clock], ops, direction: "LONG", status: "HOLDING", actor: "AGENT", ownersYes, mintId });

  it("a watch's Stop watching line comes off with the buy still there, marked as his yes, and its Activity line says so", () => {
    const out = onWatch([{ op: "remove", id: "floor" }], true);
    expect(out.results).toEqual([expect.objectContaining({ op: "remove", id: "floor", ok: true, ownersYes: true })]);
    expect(out.triggers.map((t) => t.id)).toEqual(["buy", "clock"]);
    expect(acceptedOps(out.results)).toEqual([{ op: "remove", id: "floor", text: "Removed: Stop watching if below $150 · only on the close, with your yes in the chat" }]);
  });

  it("a held floor lowers on his yes; without it the same op is refused as before", () => {
    const op = { op: "edit" as const, id: "floor", value: 140, rationale: "Wider, under the base." };
    const yes = held([op], true);
    expect(yes.results[0]).toEqual(expect.objectContaining({ ok: true, ownersYes: true, text: "Stop $150 → $140 (loosened)" }));
    expect(yes.triggers.find((t) => t.id === "floor")!.predicate).toEqual({ watch: "price", is: "below", value: 140 });
    // Still the agent's edit: his yes changes no stamp.
    expect(yes.triggers.find((t) => t.id === "floor")!.source).toBe("AGENT");
    expect(held([op]).results[0]).toEqual(expect.objectContaining({ ok: false, reason: expect.stringMatching(/only the owner lowers a floor/) }));
  });

  it("an op the ratchet never held is not marked, and its Activity line is as before", () => {
    const out = onWatch([{ op: "edit", id: "clock", value: 3, rationale: "Into the report." }], true);
    expect(out.results[0]).toEqual(expect.objectContaining({ ok: true }));
    expect(out.results[0].ownersYes).toBeUndefined();
    expect(acceptedOps(out.results)[0].text).not.toContain("your yes");
  });

  it("his yes lifts nothing impossible: an id the stock doesn't carry, or a sale on a watch, is refused as before", () => {
    expect(onWatch([{ op: "remove", id: "nope" }], true).results[0]).toEqual(expect.objectContaining({ ok: false }));
    const sale = onWatch([{ op: "add", trigger: { id: "", action: "EXIT", predicate: { watch: "price", is: "below", value: 140 }, rationale: "Out." } }], true);
    expect(sale.results[0]).toEqual(expect.objectContaining({ ok: false }));
    expect(sale.results[0].ownersYes).toBeUndefined();
  });
});
