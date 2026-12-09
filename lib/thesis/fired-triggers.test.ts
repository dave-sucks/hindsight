import type { NeedsAction } from "@/lib/agent/needs-action";
import { firedMarks, firedMarkWords } from "./fired-triggers";

const fired = (triggerId: string, alsoFired: string[] = []): NeedsAction => ({
  kind: "TRIGGER_FIRED",
  triggerId,
  action: "EXIT",
  summary: "below $710",
  firedAt: "2026-12-08T15:00:00.000Z",
  alsoFired: alsoFired.map((id) => ({ triggerId: id, action: "REVIEW", summary: "x", count: 1, lastAt: "2026-12-07T15:00:00.000Z" })),
});
const matching = (triggerId: string, livePrice: number | null = 729.41): NeedsAction => ({
  kind: "TRIGGER_MATCHING_NOW",
  triggerId,
  action: "EXIT",
  predicateSummary: "below $710",
  livePrice,
});
const sale = (id: string, lastFiredAt?: string, falseAtCloseAt?: string) => ({ id, action: "EXIT", predicate: { watch: "price", is: "below", value: 710 }, lastFiredAt, falseAtCloseAt });

describe("firedMarks", () => {
  it("marks the fired trigger and every other one that fired with it", () => {
    expect(firedMarks([fired("a", ["b"])])).toEqual({
      a: { why: "fired", at: "2026-12-08T15:00:00.000Z" },
      b: { why: "fired", at: "2026-12-07T15:00:00.000Z" },
    });
  });

  it("a sale that fired and no close has found false is held, not true now (MU below $710 at $724.76)", () => {
    expect(firedMarks([matching("a")], [sale("a", "2026-12-07T14:30:00.000Z")])).toEqual({ a: { why: "held" } });
    expect(firedMarks([matching("a")], [sale("a", "2026-12-01T14:30:00.000Z", "2026-12-02T21:20:00.000Z")])).toEqual({ a: { why: "true", price: 729.41 } });
    expect(firedMarks([matching("a")], [sale("a")])).toEqual({ a: { why: "true", price: 729.41 } });
  });

  it("a fire since the last note wins over the same trigger on the list for another reason", () => {
    expect(firedMarks([matching("a"), fired("a")], [sale("a", "2026-12-08T15:00:00.000Z")]).a.why).toBe("fired");
  });

  it("marks the stock's review clock when a review is due", () => {
    const clock = { id: "r", action: "REVIEW", predicate: { watch: "repeat", value: 7 } };
    const due = { kind: "REVIEW_DUE", daysOverdue: 2 } as NeedsAction;
    expect(firedMarks([due], [clock])).toEqual({ r: { why: "due", overdueDays: 2 } });
    expect(firedMarks([due], [])).toEqual({});
  });

  it("marks nothing for a reason that isn't a trigger", () => {
    expect(firedMarks([{ kind: "UNPROTECTED_GAIN" } as unknown as NeedsAction])).toEqual({});
  });
});

describe("firedMarkWords", () => {
  it("says why the trigger is marked", () => {
    expect(firedMarkWords({ why: "fired", at: "2026-12-08T15:00:00.000Z" })).toBe("No analyst has looked since it fired");
    expect(firedMarkWords({ why: "held" })).toBe("Still live");
    expect(firedMarkWords({ why: "true", price: 729.41 })).toBe("True now at $729.41, not fired yet");
    expect(firedMarkWords({ why: "due", overdueDays: 2 })).toBe("Due, 2 days overdue");
    expect(firedMarkWords({ why: "due", overdueDays: 0 })).toBe("Due today");
  });
});
