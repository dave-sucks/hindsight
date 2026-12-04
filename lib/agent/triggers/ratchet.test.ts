import {
  protectiveRatchetViolations,
  describeRatchetViolation,
  declinedStops,
} from "./ratchet";
import type { Trigger } from "./types";

/** Minimal rung builder — only the fields the ratchet reads. */
function rung(
  over: Partial<Trigger> & Pick<Trigger, "predicate" | "action">,
): Trigger {
  return {
    id: over.id ?? `id-${Math.random().toString(36).slice(2)}`,
    rationale: over.rationale ?? "because",
    ...over,
  } as Trigger;
}

const floor = (level: number, over: Partial<Trigger> = {}) =>
  rung({ predicate: { watch: "price", is: "below", value: level }, action: "EXIT", ...over });

const trail = (pct: number, over: Partial<Trigger> = {}) =>
  rung({ predicate: { watch: "move", is: "below", value: pct, variable: "peak" }, action: "EXIT", ...over });

const drawdownExit = (pct: number) =>
  rung({
    predicate: { watch: "move", is: "below", value: pct, variable: "entry" },
    action: "EXIT",
  });

describe("protectiveRatchetViolations — the MU 2026-08-18 shape", () => {
  it("flags lowering a hard floor (948 → 814)", () => {
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [floor(948, { fireMode: "DO_IT" })],
      after: [floor(814, { fireMode: "DO_IT" })],
      inherited: [],
    });
    expect(v).toHaveLength(1);
    expect(v[0].reason).toBe("LOWERED");
  });

  it("flags slowing a floor from Auto-sell to Send to Agent at the same level", () => {
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [floor(948, { fireMode: "DO_IT" })],
      after: [floor(948, { fireMode: "ASK_NOW" })],
      inherited: [],
    });
    expect(v).toHaveLength(1);
    expect(v[0].reason).toBe("FIREMODE_DEMOTED");
  });

  it("flags slowing a floor from Send to Agent to Flag for Review, and says so in words", () => {
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [floor(948, { fireMode: "ASK_NOW" })],
      after: [floor(948, { fireMode: "NEXT_MORNING" })],
      inherited: [],
    });
    expect(v.map((x) => x.reason)).toEqual(["FIREMODE_DEMOTED"]);
    expect(describeRatchetViolation(v[0])).toBe(
      '"Sell if below $948" stays Send to Agent, not Flag for Review: only the owner makes a floor on a stock we own act later when it fires. If you\'d set it elsewhere, keep it and give the price you\'d suggest in your note; if it\'s time to sell, propose the sale.',
    );
  });

  it("allows speeding a floor up (Flag for Review → Send to Agent → Auto-sell)", () => {
    const at = (fireMode: Trigger["fireMode"]) => [floor(948, { fireMode })];
    expect(protectiveRatchetViolations({ direction: "LONG", before: at("NEXT_MORNING"), after: at("ASK_NOW"), inherited: [] })).toEqual([]);
    expect(protectiveRatchetViolations({ direction: "LONG", before: at("ASK_NOW"), after: at("DO_IT"), inherited: [] })).toEqual([]);
  });

  it("reports LOWERED (not also DEMOTED) when both happen at once — one line per rung", () => {
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [floor(948, { fireMode: "DO_IT" })],
      after: [floor(814, { fireMode: "ASK_NOW" })],
      inherited: [],
    });
    expect(v).toHaveLength(1);
    expect(v[0].reason).toBe("LOWERED");
  });

  it("allows raising the floor (the legal direction)", () => {
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [floor(860)],
      after: [floor(948, { fireMode: "DO_IT" })],
      inherited: [],
    });
    expect(v).toHaveLength(0);
  });
});

describe("protectiveRatchetViolations — delete and cascade shapes", () => {
  it("flags deleting the only floor", () => {
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [floor(948)],
      after: [],
      inherited: [],
    });
    expect(v).toHaveLength(1);
    expect(v[0].reason).toBe("REMOVED");
  });

  it("flags deleting a thesis override so a weaker inherited floor shows through", () => {
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [floor(948)],
      after: [],
      inherited: [floor(860)],
    });
    expect(v).toHaveLength(1);
    expect(v[0].reason).toBe("LOWERED");
  });

  it("is satisfied by inherited coverage when the thesis never stored the rung", () => {
    // Agent resent the inherited trail verbatim → dropRedundantInherited
    // dropped it → after=[] — the account rung still covers the bucket.
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [],
      after: [],
      inherited: [trail(8, { fireMode: "DO_IT" })],
    });
    expect(v).toHaveLength(0);
  });

  it("flags a thesis override that weakens an inherited rung", () => {
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [],
      after: [trail(12)],
      inherited: [trail(8)],
    });
    expect(v).toHaveLength(1);
    expect(v[0].reason).toBe("LOWERED");
  });

  it("flags a thesis override that slows an inherited Auto-sell", () => {
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [],
      after: [trail(8, { fireMode: "ASK_NOW" })],
      inherited: [trail(8, { fireMode: "DO_IT" })],
    });
    expect(v).toHaveLength(1);
    expect(v[0].reason).toBe("FIREMODE_DEMOTED");
  });
});

describe("protectiveRatchetViolations — percentage bands widen = weaker", () => {
  it("flags widening a trailing give-back (8% → 12%)", () => {
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [trail(8)],
      after: [trail(12)],
      inherited: [],
    });
    expect(v).toHaveLength(1);
    expect(v[0].reason).toBe("LOWERED");
  });

  it("allows tightening a trailing give-back (8% → 6%)", () => {
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [trail(8)],
      after: [trail(6)],
      inherited: [],
    });
    expect(v).toHaveLength(0);
  });

  it("flags widening a down-from-entry exit (12% → 20%)", () => {
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [drawdownExit(12)],
      after: [drawdownExit(20)],
      inherited: [],
    });
    expect(v).toHaveLength(1);
  });
});

describe("protectiveRatchetViolations — what is deliberately NOT gated", () => {
  it("ignores profit targets (price above exit on LONG is TARGET, not STOP)", () => {
    const target = (level: number) =>
      rung({ predicate: { watch: "price", is: "above", value: level }, action: "EXIT" });
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [target(1100)],
      after: [target(1000)],
      inherited: [],
    });
    expect(v).toHaveLength(0);
  });

  it("ignores REVIEW rungs (pruning upside reviews is not a protection change)", () => {
    const review = rung({
      predicate: { watch: "move", is: "above", value: 20, variable: "entry" },
      action: "REVIEW",
    });
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [review, floor(948)],
      after: [floor(948)],
      inherited: [],
    });
    expect(v).toHaveLength(0);
  });

  it("ignores judgment rungs (earnings/signals) — no deterministic level to ratchet", () => {
    const miss = rung({
      predicate: { watch: "surprise", is: "miss", value: 0 },
      action: "EXIT",
    });
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [miss],
      after: [],
      inherited: [],
    });
    expect(v).toHaveLength(0);
  });

  it("allows adding a new protective rung in a bucket that had none", () => {
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [floor(948)],
      after: [floor(948), trail(8)],
      inherited: [],
    });
    expect(v).toHaveLength(0);
  });
});

describe("protectiveRatchetViolations — SHORT positions", () => {
  it("flags raising a SHORT stop (price above is the protective side)", () => {
    const cover = (level: number) =>
      rung({ predicate: { watch: "price", is: "above", value: level }, action: "EXIT" });
    const v = protectiveRatchetViolations({
      direction: "SHORT",
      before: [cover(50)],
      after: [cover(60)],
      inherited: [],
    });
    expect(v).toHaveLength(1);
    expect(v[0].reason).toBe("LOWERED");
  });

  it("ignores price below on SHORT (that is the profit target)", () => {
    const v = protectiveRatchetViolations({
      direction: "SHORT",
      before: [floor(40)],
      after: [floor(35)],
      inherited: [],
    });
    expect(v).toHaveLength(0);
  });
});

describe("protectiveRatchetViolations — malformed legacy rungs", () => {
  it("skips rungs it cannot classify instead of crashing", () => {
    const malformed = [
      { id: "x", action: "EXIT" }, // no predicate — legacy corruption shape
      null,
      { id: "y", predicate: {}, action: "EXIT" },
    ] as unknown as Trigger[];
    const v = protectiveRatchetViolations({
      direction: "LONG",
      before: [...malformed, floor(948)],
      after: [floor(948)],
      inherited: [],
    });
    expect(v).toHaveLength(0);
  });
});

describe("describeRatchetViolation", () => {
  it("names the rung in product language", () => {
    const [v] = protectiveRatchetViolations({
      direction: "LONG",
      before: [floor(948)],
      after: [floor(814)],
      inherited: [],
    });
    const line = describeRatchetViolation(v);
    expect(line).toContain("$948");
    expect(line).toContain("$814");
  });
});

describe("a stop whose sale the owner declined or let expire (expert review 1.11-7)", () => {
  const FIRED = "2026-12-01T15:00:00.000Z";
  const stop = (level: number, over: Partial<Trigger> = {}) => floor(level, { id: "stop-1", fireMode: "ASK_NOW", lastFiredAt: FIRED, ...over });
  const sale = (status: string, createdAt = "2026-12-01T15:01:00.000Z", triggerIds: string[] = ["stop-1"]) => ({ status, createdAt, triggerIds });

  it("no longer guards once its sale is declined or let expire", () => {
    expect([...declinedStops([stop(100)], [sale("REJECTED")], "LONG")]).toEqual(["stop-1"]);
    expect([...declinedStops([stop(100)], [sale("EXPIRED")], "LONG")]).toEqual(["stop-1"]);
    // A sale an agent proposed after the fire, with no trigger ids, answers it too.
    expect([...declinedStops([stop(100)], [sale("REJECTED", "2026-12-01T16:00:00.000Z", [])], "LONG")]).toEqual(["stop-1"]);
  });

  it("still guards while a sale waits, before it fired, once a close re-armed it, or after a sale from before the fire", () => {
    expect(declinedStops([stop(100)], [sale("REJECTED"), sale("AWAITING_APPROVAL", "2026-11-20T15:00:00.000Z", [])], "LONG").size).toBe(0);
    expect(declinedStops([stop(100, { lastFiredAt: undefined })], [sale("REJECTED")], "LONG").size).toBe(0);
    expect(declinedStops([stop(100, { falseAtCloseAt: "2026-12-01T21:20:00.000Z" })], [sale("REJECTED")], "LONG").size).toBe(0);
    expect(declinedStops([stop(100)], [sale("REJECTED", "2026-11-30T15:00:00.000Z")], "LONG").size).toBe(0);
    // Another trigger's sale is not this stop's.
    expect(declinedStops([stop(100)], [sale("REJECTED", undefined, ["other"])], "LONG").size).toBe(0);
  });

  it("may be moved to a stop under today's price, not at or above it, and not taken off", () => {
    const declined = new Set(["stop-1"]);
    const base = { direction: "LONG", inherited: [], declined, price: 90 };
    expect(protectiveRatchetViolations({ ...base, before: [stop(100)], after: [stop(85, { lastFiredAt: undefined })] })).toEqual([]);
    const above = protectiveRatchetViolations({ ...base, before: [stop(100)], after: [stop(95, { lastFiredAt: undefined })] });
    expect(above.map((v) => [v.reason, v.declined])).toEqual([["LOWERED", true]]);
    expect(describeRatchetViolation(above[0], { price: 90 })).toContain("is not under today's price ($90.00)");
    const off = protectiveRatchetViolations({ ...base, before: [stop(100)], after: [] });
    expect(off.map((v) => [v.reason, v.declined])).toEqual([["REMOVED", true]]);
    expect(describeRatchetViolation(off[0], { price: 90 })).toContain("a holding keeps a stop");
    // Slowing it is still the owner's alone.
    expect(protectiveRatchetViolations({ ...base, before: [stop(100)], after: [stop(85, { fireMode: "NEXT_MORNING" })] }).map((v) => v.reason)).toEqual(["FIREMODE_DEMOTED"]);
  });

  it("a working stop still only moves up", () => {
    const v = protectiveRatchetViolations({ direction: "LONG", inherited: [], before: [stop(100)], after: [stop(85)], declined: new Set(), price: 90 });
    expect(v.map((x) => [x.reason, x.declined])).toEqual([["LOWERED", undefined]]);
  });
});
