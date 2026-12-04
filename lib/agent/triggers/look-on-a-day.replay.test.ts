/**
 * g-look-on-a-day: a review on a named day, one choice on the date-count measure, inside the one condition shape.
 * Shaped on LLY, Dec 1, 2026: "Dec 7 R&D Day is six days away… I'm shortening the review clock to 7 days", and the
 * clock then fired every week. "Review on Dec 7, 2026" fires once: true from that day on in New York, never false at a
 * close after it, so never again.
 */
import { shouldFire } from "./evaluate";
import { firstFireDate } from "./fire-date";
import { refusalOf, sentenceOf, withDirection, type Condition } from "./condition";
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
