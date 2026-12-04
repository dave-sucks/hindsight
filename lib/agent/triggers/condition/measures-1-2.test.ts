/**
 * The trigger measures after expert review 1.2 and gap g-session-counts: a %
 * move can wait for the close, the sentences read the way a trader says them,
 * days after a report count from the first session that traded it, and days
 * after the buy are trading days with an optional far end.
 */

import type { EvaluationContext } from "../evaluate";
import { firstFireDate } from "../fire-date";
import { addProblem } from "./check";
import { sentenceOf, triggerText } from "./describe";
import { SHAPE_CHECKER } from "./read";
import { refusalOf } from "./valid";
import { waitsForClose } from "./rules";
import type { When } from "./types";

const ctx = (over: Partial<EvaluationContext> = {}): EvaluationContext => ({
  latestQuote: { price: 95, changePct: -5.2, prevClose: 100, stale: false },
  earnings: null,
  upcomingEarnings: null,
  filings: [],
  indicators: null,
  session: "INTRADAY",
  position: { avgCost: 90, peakPrice: 110, openedAt: new Date("2026-11-30T15:00:00Z") },
  thesis: { createdAt: new Date("2026-10-01T15:00:00Z"), lastReviewedAt: null, catalystDate: null, direction: "LONG" },
  now: new Date("2026-12-03T15:00:00Z"),
  ...over,
});

describe("1.2-2: a % move can wait for the close", () => {
  // BWXT, Nov 16: "stop watching if down 5% on the day" ended the watch at 1:40 PM; it closed down 4.8%.
  const onTheClose: When = { watch: "move", is: "below", value: 5, variable: "prev_close", settings: { close: true } };

  it("is checked on the close pass only", () => {
    expect(waitsForClose(onTheClose)).toBe(true);
    expect(SHAPE_CHECKER.holds(onTheClose, ctx())).toBe(false);
    expect(SHAPE_CHECKER.holds(onTheClose, ctx({ session: "CLOSE" }))).toBe(true);
    expect(SHAPE_CHECKER.holds({ ...onTheClose, settings: undefined }, ctx())).toBe(true);
  });

  it("saves and says so", () => {
    expect(refusalOf(onTheClose)).toBeNull();
    expect(triggerText("STOP_WATCHING", onTheClose)).toBe("Stop watching if down 5% from yesterday's close · only on the close");
  });

  it("our best gain since the buy has no close to wait for", () => {
    expect(refusalOf({ watch: "move", is: "above", value: 10, variable: "entry", settings: { at: "peak", close: true } })).not.toBeNull();
  });
});

describe("1.2-3: triggers read the way a trader says them", () => {
  it.each<[string, When, string]>([
    ["EXIT", { match: "all", conditions: [{ watch: "move", is: "below", value: 15, variable: "peak" }, { watch: "move", is: "above", value: 1, variable: "entry" }] }, "Sell if down 15% from the high since we bought and up 1% from what we paid"],
    ["REVIEW", { watch: "volume", value: 2 }, "Review if on 2× normal volume or more"],
    ["ENTER", { watch: "gap", value: 8 }, "Buy if gapped up 8% or more"],
    ["REVIEW", { watch: "strength", value: 5, settings: { window: "3M" } }, "Review if ahead of the S&P by 5 points or more over 3 months"],
    ["REVIEW", { watch: "strength", value: -5, settings: { window: "6M" } }, "Review if no more than 5 points behind the S&P over 6 months"],
    ["EXIT", { watch: "price", is: "below", variable: "entry" }, "Sell if below what we paid"],
    ["REVIEW", { watch: "move", is: "near", value: 2, variable: "sma50" }, "Review if within 2% of the 50-day average"],
  ])("%s %j", (action, w, says) => {
    expect(sentenceOf({ action, predicate: w })).toBe(says);
  });
});

describe("1.2-4: days after a report count from the first session that traded it", () => {
  // CRWD reported Dec 2 after the close; "review on the day" never fired.
  const crwd = { symbol: "CRWD", reportDate: "2026-12-02", hour: "amc", epsActual: 1, epsEstimate: 0.9, surprisePct: 11, revenueActual: null, revenueEstimate: null, quarter: 3, year: 2027 };
  const onTheDay: When = { watch: "report", is: "after", value: 0 };
  const at = (iso: string) => ctx({ earnings: crwd, now: new Date(iso) });

  it("an after-the-close report's day is the next session", () => {
    expect(SHAPE_CHECKER.holds(onTheDay, at("2026-12-02T21:20:00Z"))).toBe(false);
    expect(SHAPE_CHECKER.holds(onTheDay, at("2026-12-03T14:35:00Z"))).toBe(true);
    expect(SHAPE_CHECKER.holds(onTheDay, at("2026-12-04T14:35:00Z"))).toBe(false);
  });

  it("the account's look the day after fires the morning after", () => {
    expect(SHAPE_CHECKER.holds({ watch: "report", is: "after", value: 1 }, at("2026-12-03T14:35:00Z"))).toBe(true);
  });

  it("reads as the day that traded it", () => {
    expect(triggerText("REVIEW", onTheDay)).toBe("Review if on the report's first trading day");
    expect(triggerText("REVIEW", { watch: "report", is: "after", value: 2 })).toBe("Review if within 2 trading days after the report's first trading day");
  });
});

describe("g-session-counts and 1.2-5: days after the buy are trading days, with a far end", () => {
  // Bought Monday Nov 30: Dec 1 is 1, Dec 2 is 2, Dec 3 is 3, Dec 4 is 4, Monday Dec 7 is 5.
  const bought = new Date("2026-11-30T15:00:00Z");
  const at = (iso: string) => ctx({ position: { avgCost: 90, peakPrice: 110, openedAt: bought }, now: new Date(iso) });
  const fifth: When = { watch: "from_date", is: "after", value: 5, variable: "buy" };

  it("counts sessions, not calendar days", () => {
    expect(SHAPE_CHECKER.holds(fifth, at("2026-12-05T15:00:00Z"))).toBe(false);
    expect(SHAPE_CHECKER.holds(fifth, at("2026-12-07T15:00:00Z"))).toBe(true);
    expect(triggerText("REVIEW", fifth)).toBe("Review 5 trading days after the buy");
  });

  it("the first 3 trading days after the buy shut after the third", () => {
    const first3: When = { watch: "from_date", is: "after", value: 0, variable: "buy", settings: { until: 3 } };
    expect(SHAPE_CHECKER.holds(first3, at("2026-11-30T19:00:00Z"))).toBe(true);
    expect(SHAPE_CHECKER.holds(first3, at("2026-12-03T19:00:00Z"))).toBe(true);
    expect(SHAPE_CHECKER.holds(first3, at("2026-12-04T15:00:00Z"))).toBe(false);
  });

  it("joins a condition as a window", () => {
    const failedFlag: When = {
      match: "all",
      conditions: [
        { watch: "price", is: "below", variable: "sma20", settings: { close: true } },
        { watch: "from_date", is: "after", value: 0, variable: "buy", settings: { until: 3 } },
      ],
    };
    expect(refusalOf(failedFlag)).toBeNull();
    expect(addProblem(failedFlag, "THESIS")).toBeNull();
    expect(triggerText("EXIT", failedFlag)).toBe("Sell if below the 20-day average · only on the close and within the first 3 trading days after the buy");
  });

  it("refuses a window that shuts before it opens", () => {
    expect(refusalOf({ watch: "from_date", is: "after", value: 5, variable: "buy", settings: { until: 3 } })).toMatch(/shuts before it opens/);
  });

  it("the Writer's fire date is the fifth session", () => {
    const fires = firstFireDate(fifth, { now: new Date("2026-11-30T20:00:00Z"), event: null, boughtAt: bought });
    expect(fires?.on.toISOString().slice(0, 10)).toBe("2026-12-07");
    expect(firstFireDate({ watch: "from_date", is: "after", value: 0, variable: "buy", settings: { until: 3 } }, { now: new Date("2026-12-04T15:00:00Z"), event: null, boughtAt: bought })).toBeNull();
  });
});

describe("1.2-6 and 1.2-7: RSI and the earnings result are not measures", () => {
  it.each([{ watch: "rsi", is: "below", value: 30 }, { watch: "surprise", is: "beat", value: 0 }])("%j is refused and reads as removed", (p) => {
    expect(refusalOf(p)).toMatch(/Not a condition this app can check/);
    expect(sentenceOf({ action: "REVIEW", predicate: p })).toBe("Review if a removed condition");
  });
});
