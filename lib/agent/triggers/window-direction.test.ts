/**
 * A sale window's far end after the buy (expert review 1.2-5), against the
 * owner's "Agents only raise stops": a window open for more days protects
 * more. "Sell if below the 20-day on the close, within the first 3 trading
 * days after the buy" lengthened to 5 is tighter and lands; shortened to 2
 * loosens it. Before the event the near end runs the other way: a window
 * that shuts more days before the event protects less (expert review 1.8).
 */
import { loosens, type Condition, type When } from "@/lib/agent/triggers/condition";
import { applyTriggerOps } from "./ops";
import type { Trigger } from "./types";

let seq = 0;
const mintId = () => `new-${++seq}`;
const window = (until?: number): Condition => ({ watch: "from_date", is: "after", value: 0, variable: "buy", ...(until != null ? { settings: { until } } : {}) });
const failedFlag = (until?: number): When => ({ match: "all", conditions: [{ watch: "price", is: "below", variable: "sma20", settings: { close: true } }, window(until)] });
const sale: Trigger = { id: "early", action: "EXIT", fireMode: "ASK_NOW", source: "AGENT", predicate: failedFlag(3), rationale: "A flag that closes under its 20-day in its first days has failed." } as Trigger;
const edit = (until?: number) =>
  applyTriggerOps({ stored: [sale], ops: [{ op: "edit", id: "early", predicate: failedFlag(until), rationale: "Moved." }], direction: "LONG", status: "HOLDING", actor: "AGENT", mintId });

describe("a sale window after the buy: more days protect more", () => {
  it("lengthening the far end, or taking it off, is tighter", () => {
    expect(loosens(window(3), window(5))).toBe(false);
    expect(loosens(window(3), window())).toBe(false);
  });

  it("shortening the far end, or adding one, protects less", () => {
    expect(loosens(window(5), window(3))).toBe(true);
    expect(loosens(window(), window(3))).toBe(true);
  });

  it("before the event it runs the other way: a later near end shuts the window sooner", () => {
    const before = (until?: number): Condition => ({ watch: "from_date", is: "before", value: 70, variable: "event", ...(until != null ? { settings: { until } } : {}) });
    expect(loosens(before(), before(21))).toBe(true);
    expect(loosens(before(21), before(30))).toBe(true);
    expect(loosens(before(30), before(21))).toBe(false);
  });

  // The stop rule guards a stock's floor (a price line or a move from our position), never a window beside one:
  // an agent's edit of either kind lands, and the sentence says the new window.
  it("an agent's edit on a holding: lengthened to 5 lands, and so does shortened to 2", () => {
    const longer = edit(5);
    expect(longer.results.map((r) => r.ok)).toEqual([true]);
    expect(longer.triggers[0].predicate).toEqual(failedFlag(5));
    const shorter = edit(2);
    expect(shorter.results.map((r) => r.ok)).toEqual([true]);
    expect(shorter.results[0].text).toMatch(/within the first 2 trading days after the buy$/);
  });
});
