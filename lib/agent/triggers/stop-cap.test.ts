/**
 * The widest stop (expert review 1.12-2), through the one write path: an
 * agent's stop on a stock we hold stays inside its analyst's widest stop, the
 * owner's own stop passes (no number in code over the owner, Dec 4), and a fill writes what the buy approved.
 * MU's numbers: bought at $566.75, an analyst at 10%.
 */

import { applyTriggerOps } from "./ops";
import type { Trigger } from "./types";

const cap = { buy: 566.75, pct: 10 };
const clock: Trigger = { id: "clock", predicate: { watch: "repeat", value: 7 }, action: "REVIEW", rationale: "Weekly look.", source: "AGENT" };
const sellBelow = (value: number): Trigger => ({ id: "", predicate: { watch: "price", is: "below", value }, action: "EXIT", rationale: "Under the last swing low.", fireMode: "ASK_NOW" });

const save = (actor: "AGENT" | "PRINCIPAL" | "SYSTEM", trigger: Trigger, extra: { currentPrice?: number; stored?: Trigger[] } = {}) =>
  applyTriggerOps({ stored: extra.stored ?? [clock], ops: [{ op: "add", trigger }], direction: "LONG", status: "HOLDING", actor, stopCap: cap, currentPrice: extra.currentPrice, mintId: () => "new" }).results[0];

describe("the widest stop", () => {
  it("lets an agent set a stop inside its analyst's widest stop", () => {
    expect(save("AGENT", sellBelow(520)).ok).toBe(true); // 8.2% under the buy
    expect(save("AGENT", sellBelow(510.08)).ok).toBe(true); // exactly 10%
  });

  it("refuses an agent's stop wider than its analyst's, with the lowest it may set", () => {
    const r = save("AGENT", sellBelow(480));
    expect(r.ok).toBe(false);
    expect(r.reason).toContain("15.3% under our $566.75 buy");
    expect(r.reason).toContain("no lower than $510.08");
    expect(r.reason).toContain("the owner widens the setting");
  });

  it("passes the owner's own stop at any distance: his setting binds the agents, not him", () => {
    expect(save("PRINCIPAL", sellBelow(500)).ok).toBe(true); // 11.8%
    expect(save("PRINCIPAL", sellBelow(400)).ok).toBe(true); // 29.4%
  });

  it("measures a stop from what we paid, never from a price that fell since (the owner, Dec 4)", () => {
    // MU at $530: a stop under today's price but inside 10% of the buy passes; one further under the buy does not.
    expect(save("AGENT", sellBelow(515), { currentPrice: 530 }).ok).toBe(true);
    expect(save("AGENT", sellBelow(500), { currentPrice: 530 }).ok).toBe(false);
  });

  it("says no stop fits when the lowest one allowed is at or above today's price", () => {
    const r = save("AGENT", sellBelow(470), { currentPrice: 495 });
    expect(r.ok).toBe(false);
    expect(r.reason).toContain("No stop under today's $495.00 fits: 10% under our $566.75 buy is $510.08. Propose the sale, or the owner sets the stop.");
  });

  it("never refuses a raise: a stop moved up from the one it replaces protects more", () => {
    const owners: Trigger = { ...sellBelow(400), id: "owners", source: "PRINCIPAL" };
    expect(save("AGENT", sellBelow(420), { stored: [owners], currentPrice: 450 }).ok).toBe(true);
    expect(save("AGENT", sellBelow(390), { stored: [owners], currentPrice: 450 }).ok).toBe(false);
  });

  it("reads a sale on the move from our buy the same way", () => {
    const fromBuy = (value: number): Trigger => ({ id: "", predicate: { watch: "move", is: "below", value, variable: "entry" }, action: "EXIT", rationale: "Wrong by then.", fireMode: "ASK_NOW" });
    expect(save("AGENT", fromBuy(9)).ok).toBe(true);
    expect(save("AGENT", fromBuy(12)).ok).toBe(false);
  });

  it("leaves a fill's stop and a wide stop already stored alone", () => {
    expect(save("SYSTEM", sellBelow(400)).ok).toBe(true);
    const old = { ...sellBelow(400), id: "old" };
    const note = applyTriggerOps({ stored: [old], ops: [{ op: "edit", id: "old", rationale: "The base's low." }], direction: "LONG", status: "HOLDING", actor: "AGENT", stopCap: cap, mintId: () => "x" }).results[0];
    expect(note.ok).toBe(true);
  });

  it("doesn't read a watch, a review or a trim", () => {
    const review: Trigger = { ...sellBelow(400), action: "REVIEW" };
    expect(save("AGENT", review).ok).toBe(true);
  });
});
