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
    expect(line?.words).toBe("$412.10 today, 4.8% above the price");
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
      "Buy if below $350.52: $350.52, 10.9% under the price.",
      "Stop watching if below $350.51 · only on the close: $350.51, 10.9% under the price.",
    ]);
  });

  it("BBIO 11-19: a watch left with no buy says so", () => {
    const triggers = [t("sw", "STOP_WATCHING", { watch: "price", is: "below", value: 40, settings: { close: true } })];
    expect(triggersNow({ ticker: "BBIO", status: "WATCHING", direction: "LONG", triggers, read: at(52) }).at(-1)).toBe("No buy: nothing on BBIO can buy it.");
  });

  it("NVDA: a floor that fired and is still passed is no working floor, and fires again only after a close finds it false", () => {
    const floor = t("floor", "EXIT", { watch: "price", is: "below", value: 236 }, { lastFiredAt: "2026-11-13T15:05:00Z" });
    expect(triggersNow({ ticker: "NVDA", status: "HOLDING", direction: "LONG", triggers: [floor], read: at(156.67) })).toEqual([
      "NVDA now, $156.67:",
      "Sell if below $236: $236.00, 50.6% above the price; true now, but it already fired on Nov 13; it fires again only after the stock closes back on the other side of it.",
      "No working floor: Sell if below $236 is 50.6% above the price and fired Nov 13.",
    ]);
  });

  it("a floor the price is past that hasn't fired yet fires at the next check, and is still a floor", () => {
    const floor = t("floor", "EXIT", { watch: "price", is: "below", value: 100 });
    const said = triggersNow({ ticker: "AAA", status: "HOLDING", direction: "LONG", triggers: [floor], read: at(95) });
    expect(said[1]).toBe("Sell if below $100: $100.00, 5.3% above the price; already true: it fires at the next trigger check (every 5 minutes while the market is open).");
    expect(said.some((l) => l.startsWith("No working floor"))).toBe(false);
  });

  it("WST: a buy moved to the price is true now, and a close-only one says the 16:20 pass", () => {
    const now = triggersNow({ ticker: "WST", status: "WATCHING", direction: "LONG", triggers: [t("buy", "ENTER", { watch: "price", is: "above", value: 250 })], read: at(251) });
    expect(now[1]).toBe("Buy if above $250: $250.00, 0.4% under the price; already true: it fires at the next trigger check (every 5 minutes while the market is open).");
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

describe("buyTriggersNow, the buy tool's line (review 0.3, change 3)", () => {
  it("KEYS 11-19: a buy with its buy line still above the price says how far it is", () => {
    const triggers = [
      t("buy", "ENTER", { watch: "price", is: "above", value: 284.99 }),
      t("far", "ENTER", { watch: "price", is: "above", value: 320 }),
      t("sw", "STOP_WATCHING", { watch: "price", is: "below", value: 250, settings: { close: true } }),
    ];
    expect(buyTriggersNow({ ticker: "KEYS", triggers, read: at(268.35) })).toBe(
      "None of KEYS's buy triggers is true at today's price; the nearest, Buy if above $284.99, is at $284.99, 6.2% above the price.",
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
