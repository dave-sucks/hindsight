/**
 * The stock's triggers against the price, as every edit_triggers reply ends
 * (review 4.2, changes 1–3): each line's distance from the price, which hold
 * today and when they fire, a watch with no buy, a holding with no working
 * floor. Each case is one the review found in the book, Nov 17 to Dec 2.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/market-data/live-quote", () => ({ getLiveQuote: jest.fn() }));
jest.mock("@/lib/market-data/load-indicators", () => ({ loadIndicatorSnapshots: jest.fn() }));

import { buyTriggersNow, triggersNow } from "./true-now";
import { firedWords, firesNextWords } from "./evaluate";
import { triggersWithoutPrice } from "@/lib/agent/tools/thesis-reply";
import { distanceWords, pctFromPrice, triggerLine } from "./distance";
import type { EvaluationContext } from "./evaluate";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import type { Trigger } from "./types";

const at = (price: number, extra: Partial<EvaluationContext> = {}): EvaluationContext => ({
  latestQuote: { price, changePct: 0 },
  thesis: { createdAt: new Date("2026-10-01"), lastReviewedAt: null, catalystDate: null, direction: "LONG" },
  now: new Date("2026-12-01T17:00:00Z"),
  ...extra,
});
const t = (id: string, action: string, predicate: unknown, extra: Partial<Trigger> = {}) => ({ id, action, predicate, rationale: "r", ...extra }) as unknown as Trigger;

describe("the distance from the price to a line", () => {
  it("is a % of the price, said as under or above it", () => {
    expect(pctFromPrice(350.52, 393.29)).toBeCloseTo(-10.87, 2);
    expect(distanceWords(350.52, 393.29)).toBe("10.9% under the price");
    expect(distanceWords(236, 156.67)).toBe("50.6% above the price");
    expect(distanceWords(100, 100.01)).toBe("at the price");
  });

  it("reads an average off the snapshot the check reads, said as today's number", () => {
    const indicators = { sma: { 20: null, 50: 412.1, 150: null, 200: null } } as unknown as IndicatorSnapshot;
    const line = triggerLine(t("ma", "EXIT", { watch: "price", is: "below", variable: "sma50" }), at(393.29, { indicators }));
    expect(line?.words).toBe("$412.10 today, $18.81 (4.8%) above the price");
  });

  it("reads a trail off the high since we bought, and a loss off our entry", () => {
    const position = { avgCost: 100, peakPrice: 150, openedAt: new Date("2026-10-01") };
    expect(triggerLine(t("trail", "EXIT", { watch: "move", is: "below", value: 10, variable: "peak" }), at(140, { position }))?.line).toBeCloseTo(135);
    expect(triggerLine(t("loss", "EXIT", { watch: "move", is: "below", value: 8, variable: "entry" }), at(140, { position }))?.line).toBeCloseTo(92);
  });
});

describe("triggersNow", () => {
  it("PANW 11-30: the buy moved to $350.52 reads 10.9% under the price, a cent above its Stop watching line", () => {
    const triggers = [
      t("buy", "ENTER", { watch: "price", is: "below", value: 350.52 }),
      t("sw", "STOP_WATCHING", { watch: "price", is: "below", value: 350.51, settings: { close: true } }),
    ];
    expect(triggersNow({ ticker: "PANW", status: "WATCHING", direction: "LONG", triggers, read: at(393.29) })).toEqual([
      "PANW now, $393.29:",
      "Buy if below $350.52: $350.52, $42.77 (10.9%) under the price.",
      "Stop watching if below $350.51 · only on the close: $350.51, $42.78 (10.9%) under the price.",
    ]);
  });

  it("DOCU 12-04: a buy up 16% from yesterday's close says its line today and after the close, true only on a day it moves 16%", () => {
    // $91.51, +19.28% on the day: yesterday's close $76.72.
    const read = at(91.51, { latestQuote: { price: 91.51, changePct: (91.51 / 76.72 - 1) * 100 } });
    const lines = triggersNow({ ticker: "DOCU", status: "WATCHING", direction: "LONG", triggers: [t("buy", "ENTER", { watch: "move", is: "above", value: 16, variable: "prev_close" })], read });
    expect(lines[1]).toBe(
      "Buy if up 16% from yesterday's close: $89.00 today, 16% over yesterday's close of $76.72; a close at today's price moves it to $106.15 tomorrow, " +
        "so it is true only on a day the stock is up 16% or more from the close before; already true: it fires at the next trigger check (every 5 minutes while the market is open).",
    );
  });

  it("a sale or a Stop watching on a day's move says no more than its line", () => {
    const read = at(95, { latestQuote: { price: 95, changePct: -5 } });
    const lines = triggersNow({ ticker: "X", status: "WATCHING", direction: "LONG", triggers: [t("sw", "STOP_WATCHING", { watch: "move", is: "below", value: 4, variable: "prev_close" })], read });
    expect(lines[1]).not.toContain("yesterday's close of");
  });

  it("the pullback's turn-day buy, near the 50-day and up 1% on the day, says both its 50-day and its day's move", () => {
    const indicators = { sma: { 20: null, 50: 100, 150: null, 200: 80 } } as unknown as IndicatorSnapshot;
    const read = at(101, { indicators, latestQuote: { price: 101, changePct: 0.5 } });
    const predicate = { match: "all", conditions: [{ watch: "move", is: "near", value: 2, variable: "sma50" }, { watch: "move", is: "above", value: 1, variable: "prev_close" }] };
    const [, line] = triggersNow({ ticker: "X", status: "WATCHING", direction: "LONG", triggers: [t("buy", "ENTER", predicate)], read });
    expect(line).toContain("$100.00 today");
    expect(line).toContain("$101.50 today, 1% over yesterday's close of $100.50; a close at today's price moves it to $102.01 tomorrow");
  });

  it("BBIO 11-19: a watch left with no buy says so", () => {
    const triggers = [t("sw", "STOP_WATCHING", { watch: "price", is: "below", value: 40, settings: { close: true } })];
    expect(triggersNow({ ticker: "BBIO", status: "WATCHING", direction: "LONG", triggers, read: at(52) }).at(-1)).toBe("No buy: nothing on BBIO can buy it.");
  });

  it("NVDA: a floor that fired and is still passed is no working floor, and fires again only after a close finds it false", () => {
    const floor = t("floor", "EXIT", { watch: "price", is: "below", value: 236 }, { lastFiredAt: "2026-11-13T15:05:00Z" });
    expect(triggersNow({ ticker: "NVDA", status: "HOLDING", direction: "LONG", triggers: [floor], read: at(156.67) })).toEqual([
      "NVDA now, $156.67:",
      "Sell if below $236: $236.00, $79.33 (50.6%) above the price; it fired Nov 13 at 10:05 AM and is still on the stock: it fires again after a close back above $236, then the next time it holds, as a new trigger run on the stock.",
      "No working floor: Sell if below $236 is 50.6% above the price and fired Nov 13.",
    ]);
  });

  it("a floor the price is past that hasn't fired yet fires at the next check, and is still a floor", () => {
    const floor = t("floor", "EXIT", { watch: "price", is: "below", value: 100 });
    const said = triggersNow({ ticker: "AAA", status: "HOLDING", direction: "LONG", triggers: [floor], read: at(95) });
    expect(said[1]).toBe("Sell if below $100: $100.00, $5.00 (5.3%) above the price; already true: it fires at the next trigger check (every 5 minutes while the market is open).");
    expect(said.some((l) => l.startsWith("No working floor"))).toBe(false);
  });

  it("WST: a buy moved to the price is true now, and a close-only one says the 16:20 pass", () => {
    const now = triggersNow({ ticker: "WST", status: "WATCHING", direction: "LONG", triggers: [t("buy", "ENTER", { watch: "price", is: "above", value: 250 })], read: at(251) });
    expect(now[1]).toBe("Buy if above $250: $250.00, $1.00 (0.4%) under the price; already true: it fires at the next trigger check (every 5 minutes while the market is open).");
    const close = triggersNow({ ticker: "WST", status: "WATCHING", direction: "LONG", triggers: [t("buy", "ENTER", { watch: "price", is: "above", value: 250, settings: { close: true } })], read: at(251) });
    expect(close[1]).toMatch(/true at today's price: it fires at the 4:20 PM check if the stock closes past it\.$/);
  });

  it("LLY 12-01: a line on the 50-day, with no chart numbers for a stock new to the book, says it can't be checked yet", () => {
    const said = triggersNow({ ticker: "LLY", status: "WATCHING", direction: "LONG", triggers: [t("buy", "ENTER", { watch: "price", is: "above", variable: "sma50" })], read: at(1000, { indicators: null }) });
    expect(said[1]).toMatch(/can't be checked until the chart numbers load at 6:30 AM\.$/);
    const plain = triggersNow({ ticker: "LLY", status: "WATCHING", direction: "LONG", triggers: [t("buy", "ENTER", { watch: "price", is: "above", value: 900 })], read: at(1000, { indicators: null }) });
    expect(plain[1]).not.toMatch(/chart numbers/);
  });

    it("says nothing without a price", () => {
    expect(triggersNow({ ticker: "AAA", status: "WATCHING", direction: "LONG", triggers: [], read: { ...at(1), latestQuote: undefined } })).toEqual([]);
  });
});

/**
 * ER-158: a fired buy that the run passed stays on the stock and fires again on the same facts at the next dip
 * (ACN, AAON, AAPL, Dec 7 to 15). The reply that lists the stock's triggers says, for one that fired, when it
 * fired and when it fires next, whether or not it holds this second: the facts the run that passes was missing.
 */
describe("a trigger that fired says when it fired and when it fires next (ER-158)", () => {
  // at()'s now is Dec 1, 12:00 PM ET.
  it("AAPL 12-14: a buy that fired this morning and slipped out of reach still says it fired and fires again", () => {
    const buy = t("buy", "ENTER", { watch: "price", is: "below", value: 340 }, { lastFiredAt: "2026-12-01T14:30:00Z" });
    const [, line] = triggersNow({ ticker: "AAPL", status: "WATCHING", direction: "LONG", triggers: [buy], read: at(346) });
    expect(line).toBe(
      "Buy if below $340: $340.00, $6.00 (1.7%) under the price; it fired today at 9:30 AM and is still on the stock: it fires again after a close back above $340, then the next time it holds, as a new trigger run on the stock.",
    );
  });

  it("a buy that fired and holds again says the rule holds it back, not that it fires at the next check", () => {
    const buy = t("buy", "ENTER", { watch: "price", is: "below", value: 340 }, { lastFiredAt: "2026-12-01T14:30:00Z" });
    const [, line] = triggersNow({ ticker: "AAPL", status: "WATCHING", direction: "LONG", triggers: [buy], read: at(338) });
    expect(line).not.toMatch(/already true/);
    expect(line).toMatch(/it fired today at 9:30 AM and is still on the stock: it fires again after a close back above \$340/);
  });

  it("AAON 12-11: a buy a close found false since its fire fires again the next time it holds, at the 5-minute check", () => {
    const buy = t("buy", "ENTER", { watch: "price", is: "above", value: 85.99 }, { lastFiredAt: "2026-11-24T20:55:00Z", falseAtCloseAt: "2026-11-25T21:20:00Z" });
    const [, line] = triggersNow({ ticker: "AAON", status: "WATCHING", direction: "LONG", triggers: [buy], read: at(83.39) });
    expect(line).toMatch(/^Buy if above \$85\.99: \$85\.99, .+ above the price; /);
    expect(line).toMatch(
      /it fired Nov 24 at 3:55 PM and is still on the stock: the Nov 25 close found it false, so it fires again the next time it holds \(at the trigger check, every 5 minutes while the market is open\), as a new trigger run on the stock\.$/,
    );
  });

  it("one that waits for the close says the 4:20 PM check; a review flagged for the morning and an Auto sale say what their fire starts", () => {
    const rearmed = { lastFiredAt: "2026-11-24T20:55:00Z", falseAtCloseAt: "2026-11-25T21:20:00Z" };
    const close = triggersNow({ ticker: "X", status: "WATCHING", direction: "LONG", triggers: [t("b", "ENTER", { watch: "price", is: "above", value: 90, settings: { close: true } }, rearmed)], read: at(80) });
    expect(close[1]).toMatch(/\(at the 4:20 PM check after a close past it\)/);
    const review = triggersNow({ ticker: "X", status: "HOLDING", direction: "LONG", triggers: [t("r", "REVIEW", { watch: "price", is: "above", value: 90 }, rearmed)], read: at(80) });
    expect(review[1]).toMatch(/, flagged for the next morning run\.$/);
    const auto = triggersNow({ ticker: "X", status: "HOLDING", direction: "LONG", triggers: [t("s", "EXIT", { watch: "price", is: "below", value: 70 }, { ...rearmed, fireMode: "DO_IT" })], read: at(80) });
    expect(auto[1]).toMatch(/, as the trade itself, with no agent deciding \(Auto\)\.$/);
  });

  it("one that never fired says nothing of a fire", () => {
    const [, line] = triggersNow({ ticker: "X", status: "WATCHING", direction: "LONG", triggers: [t("b", "ENTER", { watch: "price", is: "below", value: 70 })], read: at(80) });
    expect(line).not.toMatch(/fired|fires again/);
  });

  it("the reply with no price still says it", () => {
    const buy = t("buy", "ENTER", { watch: "price", is: "below", value: 340 }, { lastFiredAt: "2026-12-01T14:30:00Z" });
    expect(triggersWithoutPrice("AAPL", [buy], new Date("2026-12-01T17:00:00Z"))[1]).toBe(
      "Buy if below $340: it fired today at 9:30 AM and is still on the stock: it fires again after a close back above $340, then the next time it holds, as a new trigger run on the stock.",
    );
  });

  it("the row says when it fires next with no date of its own, the words the replies use", () => {
    const buy = t("buy", "ENTER", { watch: "price", is: "below", value: 340 }, { lastFiredAt: "2026-12-01T14:30:00Z" });
    expect(firesNextWords(buy)).toBe("it fires again after a close back above $340, then the next time it holds, as a new trigger run on the stock");
    expect(firedWords(buy, new Date("2026-12-01T17:00:00Z"))).toBe(`it fired today at 9:30 AM and is still on the stock: ${firesNextWords(buy)}`);
    expect(firesNextWords(t("b", "ENTER", { watch: "price", is: "below", value: 340 }))).toBeNull();
  });
});

describe("buyTriggersNow, the buy tool's line (review 0.3, change 3)", () => {
  it("KEYS 11-19: a buy with its buy line still above the price says how far it is", () => {
    const triggers = [
      t("buy", "ENTER", { watch: "price", is: "above", value: 284.99 }),
      t("far", "ENTER", { watch: "price", is: "above", value: 320 }),
      t("sw", "STOP_WATCHING", { watch: "price", is: "below", value: 250, settings: { close: true } }),
    ];
    expect(buyTriggersNow({ ticker: "KEYS", triggers, read: at(268.35) })).toBe(
      "None of KEYS's buy triggers is true at today's price; the nearest, Buy if above $284.99, is at $284.99, $16.64 (6.2%) above the price.",
    );
  });

  it("says nothing when a buy trigger is true now", () => {
    const triggers = [t("buy", "ENTER", { watch: "price", is: "above", value: 260 })];
    expect(buyTriggersNow({ ticker: "KEYS", triggers, read: at(268.35) })).toBeNull();
  });

  it("names a stock with no buy trigger at all, and never refuses", () => {
    expect(buyTriggersNow({ ticker: "MU", triggers: [], read: at(100) })).toBe("MU has no buy trigger of its own: nothing on the stock was waiting to buy it.");
  });
});

describe("a line says how many normal days it is from the price", () => {
  it("GEV 12-17: the floor moved to $765 at $802 reads 4.6% under, 0.8 of GEV's $46 normal day", () => {
    const triggers = [t("floor", "EXIT", { watch: "price", is: "below", value: 765 })];
    expect(triggersNow({ ticker: "GEV", status: "HOLDING", direction: "LONG", triggers, read: at(802, { atr: 46 }) })).toEqual([
      "GEV now, $802.00:",
      "Sell if below $765: $765.00, $37.00 (4.6%) under the price, 0.8 of a normal day's $46.00 move.",
    ]);
  });

  it("PLTR 12-17: the floor moved to $185 at $195.40 reads 5.3% under, 1.2 normal days", () => {
    const triggers = [t("floor", "EXIT", { watch: "price", is: "below", value: 185 })];
    expect(triggersNow({ ticker: "PLTR", status: "HOLDING", direction: "LONG", triggers, read: at(195.4, { atr: 8.8 }) })).toEqual([
      "PLTR now, $195.40:",
      "Sell if below $185: $185.00, $10.40 (5.3%) under the price, 1.2 of a normal day's $8.80 move.",
    ]);
  });

  it("is the chart's ATR when the read carries the snapshot, and says nothing when no ATR was read", () => {
    const triggers = [t("floor", "EXIT", { watch: "price", is: "below", value: 765 })];
    const indicators = { atr14: 46 } as unknown as IndicatorSnapshot;
    expect(triggersNow({ ticker: "GEV", status: "HOLDING", direction: "LONG", triggers, read: at(802, { indicators }) })[1]).toContain("0.8 of a normal day's $46.00 move");
    expect(triggersNow({ ticker: "GEV", status: "HOLDING", direction: "LONG", triggers, read: at(802) })[1]).toBe("Sell if below $765: $765.00, $37.00 (4.6%) under the price.");
  });
});
