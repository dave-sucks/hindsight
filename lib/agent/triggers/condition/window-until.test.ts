/**
 * A window before the event with a near end (expert review 1.8): "within 70 to
 * 21 days before the event date" holds only between the two, so a buy can't
 * fire in the last three weeks before a decision. Without `until` the window
 * runs to the day, as before.
 */
import type { EvaluationContext } from "../evaluate";
import { firstFireDate, fireDateLabel } from "../fire-date";
import { predicateInputSchema } from "../schema";
import { SHAPE_CHECKER } from "./read";
import { conditionRefusal } from "./range";
import { loosens } from "./rules";
import { triggerText } from "./describe";
import type { Condition, When } from "./types";

const DAY = 86_400_000;
const NOW = new Date("2026-12-03T15:00:00Z");
const window = (until?: number): Condition => ({ watch: "from_date", is: "before", value: 70, variable: "event", ...(until ? { settings: { until } } : {}) });

function at(daysToEvent: number): EvaluationContext {
  return {
    latestQuote: null,
    street: null,
    earnings: null,
    upcomingEarnings: null,
    filings: [],
    indicators: null,
    today: null,
    session: "INTRADAY",
    position: null,
    thesis: { createdAt: new Date(NOW.getTime() - 30 * DAY), lastReviewedAt: null, catalystDate: new Date(NOW.getTime() + daysToEvent * DAY), direction: "LONG" },
    now: NOW,
  } as unknown as EvaluationContext;
}

describe("a window before the event with a near end", () => {
  it.each([
    [71, false],
    [70, true],
    [40, true],
    [21.01, true],
    [21, false],
    [10, false],
    [0, false],
  ])("70 to 21 days before: %s days out holds = %s", (days, holds) => {
    expect(SHAPE_CHECKER.holds(window(21), at(days))).toBe(holds);
  });

  it("without a near end it runs to the day, as before", () => {
    expect(SHAPE_CHECKER.holds(window(), at(10))).toBe(true);
    expect(SHAPE_CHECKER.holds(window(), at(0))).toBe(true);
    expect(SHAPE_CHECKER.holds(window(), at(-1))).toBe(false);
  });

  it("reads as one sentence", () => {
    const buy: When = { match: "all", conditions: [{ watch: "price", is: "above", variable: "high20" }, window(21)] };
    expect(triggerText("ENTER", buy)).toBe("Buy if above the 20-day high and within 70 to 21 days before the event date");
    expect(triggerText("STOP_WATCHING", window())).toBe("Stop watching 70 days before the event date");
  });

  it("a near end at or past the far end is refused with the numbers; one out of range by its range", () => {
    expect(conditionRefusal(window(21))).toBeNull();
    expect(conditionRefusal({ ...window(), settings: { until: 70 } })).toMatch(/70 to 70 days before the event shuts before it opens/);
    expect(conditionRefusal({ ...window(), settings: { until: 0 } })).toMatch(/window.s end/);
  });

  it("means nothing off a window before the event, so the form (which doesn't show it) can't strand a trigger", () => {
    const after: Condition = { watch: "from_date", is: "after", value: 1, variable: "event", settings: { until: 21 } };
    expect(conditionRefusal(after)).toBeNull();
    expect(SHAPE_CHECKER.holds(after, at(-2))).toBe(true);
  });

  it("an agent can write it", () => {
    const parsed = predicateInputSchema().safeParse({ match: "all", conditions: [{ watch: "price", is: "above", value: "high20" }, window(21)] });
    expect(parsed.success).toBe(true);
  });

  it("the first fire date: none once the near end has passed", () => {
    const buy = { match: "all", conditions: [{ watch: "price", is: "above", variable: "high20" }, window(21)] };
    const opensLater = firstFireDate(buy, { now: NOW, event: new Date(NOW.getTime() + 100 * DAY) });
    expect(opensLater && fireDateLabel(opensLater)).toBe("can first fire Jan 4, 2027");
    // 15 days out: inside 70 days, but the window shut at 21.
    expect(firstFireDate(buy, { now: NOW, event: new Date(NOW.getTime() + 15 * DAY) })).toBeNull();
  });

  it("a sale window that shuts earlier protects less", () => {
    const sale = { watch: "from_date", is: "before", value: 7, variable: "event" } as Condition;
    expect(loosens(sale, { ...sale, settings: { until: 3 } })).toBe(true);
    expect(loosens({ ...sale, settings: { until: 3 } }, sale)).toBe(false);
  });
});
