/**
 * A pre-catalyst buy carries its window (2026-11-17): "within 70 to 21 days before the event date" inside
 * an "and". It is true from 70 days before the thesis's event date until 21 days before it (expert review 1.8;
 * until then it ran to the event and a Stop watching at 21 days ended the watch), so the buy fires only in
 * the run-up; standing alone, a date count before the event is a schedule that can't buy.
 *
 * EXEL (Catalyst Event PM, WATCHING), event date 2027-03-03. Since review 0.3 (2026-12-02) the playbook
 * buys only at a new high; since review 1.8 its one buy is the 20-day high read live (here $62.50).
 */
import { shouldFire } from "./evaluate";
import { allowedActions, readsTheTape, sentenceOf, shapeOf, whenProblem, type When } from "./condition";
import { PLAYBOOK_TEMPLATES } from "@/lib/agent/knowledge/playbook-templates";
import { eventWindowOf } from "@/lib/agent/knowledge/setups";
import type { Trigger } from "./types";

const EVENT = new Date("2027-03-03T00:00:00Z");
const BUY = PLAYBOOK_TEMPLATES.PRE_CATALYST.find((t) => t.action === "ENTER")!;
const buy = { id: "exel-buy", action: "ENTER", predicate: BUY.predicate, rationale: "x", fireMode: "ASK_NOW" } as unknown as Trigger;
const ctx = (now: string, price = 63.1) =>
  ({
    latestQuote: { price, changePct: 0.4, prevClose: 62.85 },
    indicators: { sma: { 50: 62.45 }, high20: 62.5 },
    thesis: { createdAt: new Date("2026-11-10T00:00:00Z"), lastReviewedAt: null, catalystDate: EVENT, direction: "LONG" },
    now: new Date(now),
  }) as never;

describe("EXEL — 'Buy if above the 20-day high and within 70 to 21 days before the event date'", () => {
  it("the playbook's two buys are a new 20-day high, read live, and a dip under it (hub row 1.16-2), never near the 50-day", () => {
    const buys = PLAYBOOK_TEMPLATES.PRE_CATALYST.filter((t) => t.action === "ENTER").map((t) => JSON.stringify(t.predicate));
    expect(buys).toHaveLength(2);
    expect(buys[0]).toContain('{"watch":"price","is":"above","variable":"high20"}');
    expect(buys[1]).toContain('{"watch":"move","is":"below","value":10,"variable":"high20"}');
    expect(buys.some((b) => b.includes('"sma50"'))).toBe(false);
  });

  it("its window and its sale are the playbook's own numbers", () => {
    const [closes, opens] = eventWindowOf(PLAYBOOK_TEMPLATES.PRE_CATALYST)!;
    expect(BUY.predicate).toMatchObject({ conditions: [{}, { value: opens, settings: { until: closes } }] });
    const sale = PLAYBOOK_TEMPLATES.PRE_CATALYST.find((t) => t.action === "EXIT" && t.writtenOn === "FILL")!;
    expect(sale.predicate).toMatchObject({ watch: "from_date", is: "before", value: 7, variable: "event" });
  });

  it("reads as a window", () => {
    expect(sentenceOf(buy)).toBe("Buy if above the 20-day high and within 70 to 21 days before the event date");
  });

  it("at $63.10 on 2026-11-18, 105 days out: no; 69 days out: it fires; 22 days out: it fires; 21 days out and after the event: no", () => {
    expect(shouldFire(buy, ctx("2026-11-18T15:00:00Z"))).toEqual({ fires: false, reason: "no-match" });
    expect(shouldFire(buy, ctx("2026-12-24T15:00:00Z"))).toEqual({ fires: true, reason: "match" });
    expect(shouldFire(buy, ctx("2027-02-08T15:00:00Z"))).toEqual({ fires: true, reason: "match" });
    expect(shouldFire(buy, ctx("2027-02-10T15:00:00Z"))).toEqual({ fires: false, reason: "no-match" });
    expect(shouldFire(buy, ctx("2027-03-04T15:00:00Z"))).toEqual({ fires: false, reason: "no-match" });
  });

  it("under the 20-day high, inside the window: no", () => {
    expect(shouldFire(buy, ctx("2026-12-24T15:00:00Z", 62.4)).fires).toBe(false);
  });

  it("with no event date on the thesis, it never fires", () => {
    const none = { ...(ctx("2026-12-24T15:00:00Z") as object), thesis: { createdAt: new Date("2026-11-10T00:00:00Z"), lastReviewedAt: null, catalystDate: null, direction: "LONG" } };
    expect(shouldFire(buy, none as never).fires).toBe(false);
  });

  it("the dialog and the save take it; the morning read counts it as read off the tape", () => {
    const w = shapeOf(buy.predicate)!;
    expect(whenProblem(w, { level: "THESIS", held: false })).toBeNull();
    expect(allowedActions({ held: false, standing: false })).toContain("ENTER");
    expect(readsTheTape(w)).toBe(true);
  });

  it("standing alone, a date count before the event is a schedule, and two windows alone are refused", () => {
    const lone = { watch: "from_date", is: "before", value: 70, variable: "event" } as When;
    expect(whenProblem({ match: "all", conditions: [lone, { ...lone, value: 30 }] } as When, { level: "THESIS", held: false })).toBe("A window needs a condition beside it.");
    // A date count after the event (or from the buy) is still a schedule that stands alone.
    expect(whenProblem({ match: "all", conditions: [{ watch: "price", is: "above", value: 60 }, { watch: "from_date", is: "after", value: 10, variable: "event" }] } as When, { level: "THESIS", held: false })).toBe("A schedule stands alone. Add it as its own trigger.");
  });
});
