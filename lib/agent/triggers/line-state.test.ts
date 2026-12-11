/**
 * A trigger's line on a book row (`lineState`), priced by the same
 * `lineToday` the edit_triggers reply reads. Each case is priced, then checked
 * against the check's own `holds` at prices on both sides of the line, so the
 * line a row shows and the line the check fires on can't drift apart.
 */
import type { EvaluationContext } from "./evaluate";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { lineState, lineStates, lineWords, type LineContext } from "./distance";
import { READERS, windowOpens } from "./condition/read";
import type { Condition } from "./condition/types";

// NDAQ on Dec 2, 2026: the 50-day at $100.84, the price $112.79; its only buy "within 2% of the 50-day average".
const snap = (over: Partial<IndicatorSnapshot> = {}): IndicatorSnapshot => ({
  asOf: "2026-12-01",
  sma: { 20: 108.2, 50: 100.84, 150: 95.1, 200: 92.3 },
  high20: 112.3,
  low20: 104.9,
  high52w: 111.79,
  low52w: 80.2,
  volumeAvg20: 3_000_000,
  closes: Array.from({ length: 60 }, (_, i) => 90 + i * 0.4),
  rsVsSpy: { "1M": 7, "3M": 17.1, "6M": 20 },
  gaps: [],
  atr14: 2.45,
  ...over,
});

const PREV_CLOSE = 110;
const ctxAt = (price: number, over: Partial<LineContext> & { short?: boolean } = {}): LineContext => {
  const { short, ...rest } = over;
  return {
    latestQuote: { price, changePct: ((price - PREV_CLOSE) / PREV_CLOSE) * 100, prevClose: PREV_CLOSE },
    indicators: snap(),
    street: { targetAvg: 120, targetHigh: 135, targetLow: 100, asOf: "2026-12-01" },
    position: { avgCost: 100, peakPrice: 118 },
    thesis: { direction: short ? "SHORT" : "LONG" },
    ...rest,
  };
};

/** The check's own answer at that price. */
const holds = (c: Condition, x: LineContext) => {
  const ctx = {
    ...x,
    position: { avgCost: x.position?.avgCost ?? 0, peakPrice: x.position?.peakPrice ?? null, openedAt: new Date() },
    thesis: { ...x.thesis, createdAt: new Date(), lastReviewedAt: null, catalystDate: null },
    now: new Date("2026-12-02T15:00:00Z"),
    session: "INTRADAY",
  } as unknown as EvaluationContext;
  return READERS[c.watch].holds(c, ctx);
};

const CASES: Array<[string, Condition]> = [
  ["a typed floor", { watch: "price", is: "below", value: 104 }],
  ["a typed breakout", { watch: "price", is: "above", value: 115 }],
  ["above the 200-day", { watch: "price", is: "above", variable: "sma200" }],
  ["within 2% of the 50-day", { watch: "move", is: "near", value: 2, variable: "sma50" }],
  ["within 3% of the 52-week high", { watch: "move", is: "near", value: 3, variable: "high52" }],
  ["up 10% from what we paid", { watch: "move", is: "above", value: 10, variable: "entry" }],
  ["down 8% from what we paid", { watch: "move", is: "below", value: 8, variable: "entry" }],
  ["8% off the high since we bought", { watch: "move", is: "below", value: 8, variable: "peak" }],
  ["up 1% on the day", { watch: "move", is: "above", value: 1, variable: "prev_close" }],
  ["down 5% over 5 days", { watch: "move", is: "below", value: 5, variable: "close_5d" }],
  ["above the Street's average", { watch: "price", is: "above", variable: "street_avg" }],
];

describe("a trigger's line on a book row", () => {
  it("says NDAQ's buy is $98.82–$102.86 today, 8.8% under the $112.79 price", () => {
    const l = lineState({ watch: "move", is: "near", value: 2, variable: "sma50" }, ctxAt(112.79))!;
    expect(l.low).toBeCloseTo(98.82, 2);
    expect(l.high).toBeCloseTo(102.86, 2);
    expect(l.met).toBe(false);
    expect(lineWords([l])).toBe("today $98.82–$102.86, 8.8% under the price");
  });

  it("says MU's $804 floor as met with the price 7.7% under it, and a typed line by its distance alone", () => {
    const l = lineState({ watch: "price", is: "below", value: 804 }, ctxAt(741.83))!;
    expect(l.met).toBe(true);
    expect(lineWords([{ ...l, holds: true }])).toBe("met now, the price 7.7% under it");
    expect(lineWords([lineState({ watch: "price", is: "below", value: 730 }, ctxAt(815))!])).toBe("10.4% under the price");
  });

  // A buy whose price line was passed read "met now" while its window before the event was shut.
  it("says a passed line is met now only when its whole trigger is true, and otherwise reached, with the part that isn't", () => {
    const l = lineState({ watch: "price", is: "below", value: 804 }, ctxAt(741.83))!;
    expect(lineWords([{ ...l, holds: false, notTrue: "within 70 to 21 days before the event date" }])).toBe("reached, the price 7.7% under it; not true today: within 70 to 21 days before the event date");
    // One whose trigger reads what the read couldn't load names nothing; a recorded line carries no answer and says what it said then.
    expect(lineWords([{ ...l, holds: false }])).toBe("reached, the price 7.7% under it");
    expect(lineWords([l])).toBe("met now, the price 7.7% under it");
  });

  it.each(CASES)("prices %s where the check fires, long and short", (_name, c) => {
    for (const price of [90, 99, 101, 104.5, 109, 111.5, 112.79, 118, 121, 130]) for (const short of [false, true]) {
      const x = ctxAt(price, { short });
      const l = lineState(c, x);
      expect(l).not.toBeNull();
      // On the line itself the check is strict for a price and inclusive for a move: test off the line.
      expect(l!.met).toBe(holds(c, x));
    }
  });

  it("has no line for a condition that isn't a price, or with nothing to price it from", () => {
    expect(lineState({ watch: "strength", value: 5 }, ctxAt(100))).toBeNull();
    expect(lineState({ watch: "move", is: "above", value: 10, variable: "entry" }, ctxAt(100, { position: null }))).toBeNull();
    expect(lineState({ watch: "price", is: "above", variable: "sma50" }, ctxAt(100, { indicators: null }))).toBeNull();
  });

  it("prices the price condition inside an \"and\", and says when its window before the event opens", () => {
    const buy = { match: "all" as const, conditions: [{ watch: "price" as const, is: "above" as const, value: 52.25 }, { watch: "from_date" as const, is: "before" as const, value: 30, variable: "event" as const }] };
    expect(lineStates(buy, ctxAt(53)).map((l) => l.met)).toEqual([true]);
    expect(windowOpens(buy, new Date("2027-02-15T12:00:00Z"))).toBe("2027-01-16");
    expect(windowOpens({ watch: "price", is: "above", value: 1 }, new Date())).toBeNull();
  });

  // Expert review F1 (change 12): two distances on one trigger read "today $A, …; today $B, …" with nothing saying which was which.
  it("names each condition when a trigger has two priced ones, and stays plain with one", () => {
    const add = { match: "all" as const, conditions: [{ watch: "price" as const, is: "above" as const, variable: "sma50" as const }, { watch: "move" as const, is: "above" as const, value: 1, variable: "entry" as const }] };
    const words = lineStates(add, ctxAt(112.79)).map((l) => lineWords([l]));
    expect(words).toHaveLength(2);
    expect(words[0]).toMatch(/^above the 50-day average: today \$/);
    expect(words[1]).toMatch(/^up 1% from what we paid: today \$/);
    const one = lineStates({ watch: "price", is: "above", variable: "sma50" }, ctxAt(112.79));
    expect(one[0].of).toBeUndefined();
    expect(lineWords(one)).toMatch(/^today \$/);
  });
});
