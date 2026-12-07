/**
 * g-look-on-a-day: a review on a named day, one choice on the date-count measure, inside the one condition shape.
 * Shaped on LLY, Dec 1, 2026: "Dec 7 R&D Day is six days away… I'm shortening the review clock to 7 days", and the
 * clock then fired every week. "Review on Dec 7, 2026" fires once: true from that day on in New York, never false at a
 * close after it, so never again.
 */
// spent-days and edit_triggers sit next to the database; these tests read only their pure parts.
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { shouldFire } from "./evaluate";
import { firstFireDate } from "./fire-date";
import { addProblem, conditionProblem, firesAgainWords, refusalOf, sentenceOf, withDirection, type Condition } from "./condition";
import { triggerSlot } from "./condition/slot";
import { applyTriggerOps } from "./ops";
import { isSpentDay } from "./spent-days";
import { pastDayWarnings } from "@/lib/agent/tools/edit-triggers";
import { predicateInputSchema } from "./schema";
import { wakesOf } from "@/lib/agent/situations";
import type { Trigger } from "./types";

const ON_DEC_7: Condition = { watch: "from_date", is: "on", settings: { date: "2026-12-07" } };
const look = { id: "lly-rd-day", action: "REVIEW", predicate: ON_DEC_7, rationale: "The R&D day: what it showed on the pipeline.", fireMode: "NEXT_MORNING" } as unknown as Trigger;
const ctx = (now: string) =>
  ({
    latestQuote: { price: 1052, changePct: 0.3, prevClose: 1049 },
    thesis: { createdAt: new Date("2026-09-01T00:00:00Z"), lastReviewedAt: new Date("2026-12-01T15:00:00Z"), catalystDate: null, direction: "LONG" },
    now: new Date(now),
  }) as never;

describe("LLY — 'Review on Dec 7, 2026'", () => {
  it("is a condition the save takes, and reads as one sentence", () => {
    expect(refusalOf(ON_DEC_7)).toBeNull();
    expect(sentenceOf(look)).toBe("Review on Dec 7, 2026");
  });

  it("false the Sunday before in New York (late evening, already Dec 7 in UTC); true from the day on", () => {
    expect(shouldFire(look, ctx("2026-12-07T03:00:00Z")).fires).toBe(false);
    expect(shouldFire(look, ctx("2026-12-07T14:35:00Z"))).toEqual({ fires: true, reason: "match" });
  });

  it("fires once: after it fired on Dec 7, no close finds it false, so Dec 8 and every day after stay quiet", () => {
    const fired = { ...look, lastFiredAt: new Date("2026-12-07T14:35:00Z").toISOString() } as Trigger;
    expect(shouldFire(fired, ctx("2026-12-08T14:35:00Z"))).toEqual({ fires: false, reason: "fired" });
    expect(shouldFire(fired, ctx("2027-01-15T14:35:00Z"))).toEqual({ fires: false, reason: "fired" });
  });

  it("after the save, the Writer reads that it fires on Dec 7", () => {
    const at = firstFireDate(ON_DEC_7, { now: new Date("2026-12-01T15:00:00Z"), event: null });
    expect(at?.dateOnly).toBe(true);
    expect(at?.on.toLocaleDateString("en-CA", { timeZone: "America/New_York" })).toBe("2026-12-07");
  });

  it("wakes the news look, as the day after an event does", () => {
    expect(wakesOf(ON_DEC_7)).toEqual(["NEWS"]);
  });
});

describe("as an agent writes it (edit_triggers' schema)", () => {
  const parse = (c: unknown) => predicateInputSchema().safeParse(c);

  it("a named day goes through with no number", () => {
    const r = parse({ watch: "from_date", is: "on", settings: { date: "2026-12-07" } });
    expect(r.success).toBe(true);
    expect(r.data).toEqual(ON_DEC_7);
  });

  it("refuses a day that isn't one, a named day with a number, and a count with none", () => {
    expect(parse({ watch: "from_date", is: "on", settings: { date: "Dec 7" } }).success).toBe(false);
    expect(refusalOf({ watch: "from_date", is: "on", settings: { date: "2026-02-30" } })).toContain("YYYY-MM-DD");
    expect(refusalOf({ watch: "from_date", is: "on", value: 7, settings: { date: "2026-12-07" } })).toContain("named day");
    expect(refusalOf({ watch: "from_date", is: "on" })).toContain("named day");
    expect(refusalOf({ watch: "from_date", is: "after", variable: "event" })).toContain("named day");
  });
});

describe("in the form", () => {
  const ctxForm = { level: "THESIS" as const, held: true };
  it("On drops the count and what it counts from; back to After drops the day", () => {
    const on = withDirection({ watch: "from_date", is: "after", value: 30, variable: "event" }, "on", ctxForm);
    expect(on).toEqual({ watch: "from_date", is: "on" });
    const after = withDirection(ON_DEC_7, "after", ctxForm);
    expect(after).toEqual({ watch: "from_date", is: "after" });
  });
});

describe("review of #1252", () => {
  const ON_JAN_15: Condition = { watch: "from_date", is: "on", settings: { date: "2027-01-15" } };
  const spentDec7 = { ...look, lastFiredAt: "2026-12-07T14:35:00.000Z" } as Trigger;

  it("a second named day on the stock is a second trigger: Dec 7 stays as it was, and Jan 15 keeps its own date", () => {
    const jan = { id: "", action: "REVIEW", predicate: ON_JAN_15, rationale: "The Q4 report's guidance on Zepbound supply." } as unknown as Trigger;
    const out = applyTriggerOps({ stored: [spentDec7], ops: [{ op: "add", trigger: jan }], direction: "LONG", status: "HOLDING", actor: "AGENT", mintId: () => "lly-jan-15" });
    expect(out.results.every((r) => r.ok)).toBe(true);
    expect(out.triggers.map((t) => [t.id, sentenceOf(t)])).toEqual([
      ["lly-rd-day", "Review on Dec 7, 2026"],
      ["lly-jan-15", "Review on Jan 15, 2027"],
    ]);
    expect(out.triggers[0].rationale).toBe(look.rationale);
    expect(triggerSlot(look)).not.toBe(triggerSlot({ ...look, predicate: ON_JAN_15 }));
  });

  it("a fired named day alone is spent; with another condition beside it, a close can find it false, so it isn't", () => {
    expect(isSpentDay(spentDec7)).toBe(true);
    expect(isSpentDay(look)).toBe(false);
    const withPrice = { ...spentDec7, predicate: { match: "all", conditions: [ON_DEC_7, { watch: "price", is: "below", value: 1000 }] } } as unknown as Trigger;
    expect(isSpentDay(withPrice)).toBe(false);
    expect(firesAgainWords(spentDec7)).toBe("never (a named day fires once; it comes off at the close after its fire is answered)");
  });

  it("a date goes only with On, On takes no window, and a day more than two years out is refused", () => {
    expect(refusalOf({ watch: "from_date", is: "after", value: 0, variable: "event", settings: { date: "2026-12-07" } })).toContain("no date");
    expect(refusalOf({ watch: "from_date", is: "on", settings: { date: "2026-12-07", until: 3 } })).toContain("no until");
    expect(refusalOf({ watch: "from_date", is: "on", settings: { date: "2030-01-02" } })).toContain("within two years");
    const form = { level: "THESIS" as const, held: true };
    expect(conditionProblem({ watch: "from_date", is: "after", value: 1, variable: "event", settings: { date: "2026-12-07" } }, form)).toBe("A day goes only with On.");
    expect(conditionProblem({ watch: "from_date", is: "on", settings: { date: "2030-01-02" } }, form)).toBe("Pick a day within two years.");
    expect(conditionProblem(ON_DEC_7, form)).toBeNull();
  });

  it("an analyst's or the account's rule can't be a named day: every stock added later would take it", () => {
    expect(addProblem(ON_DEC_7, "ANALYST")).toContain("Put it on the stock");
    expect(addProblem(ON_DEC_7, "ACCOUNT")).toContain("Put it on the stock");
    expect(addProblem(ON_DEC_7, "THESIS")).toBeNull();
  });

  it("an edit that sends a number to a named day is told to send a new condition with the new date", () => {
    const out = applyTriggerOps({ stored: [look], ops: [{ op: "edit", id: look.id, value: 14, rationale: "Moved." }], direction: "LONG", status: "HOLDING", actor: "AGENT", mintId: () => "x" });
    expect(out.results[0].ok).toBe(false);
    expect(out.results[0].reason).toContain("send a new `condition` with the new date");
  });

  it("a day that has passed is saved, and the reply says it fires at the next check", () => {
    const past = { ...look, id: "p", predicate: { watch: "from_date", is: "on", settings: { date: "2025-12-07" } } } as unknown as Trigger;
    expect(pastDayWarnings([past, look], new Set(["p", look.id]), new Date("2026-12-04T15:00:00Z"))).toEqual(['Dec 7, 2025 has passed: "Review on Dec 7, 2025" fires at the next check.']);
  });
});
