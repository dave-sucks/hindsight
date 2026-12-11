import { openPositionWords } from "@/lib/agent/position-line";

const now = new Date("2026-12-11T17:00:00Z");

describe("openPositionWords", () => {
  it("a long gains as the price rises above what we paid", () => {
    const words = openPositionWords({ quantity: 10, avgCost: 100, openedAt: null, peakPrice: null }, { price: 110, equity: 10_000, now });
    expect(words).toBe("10 sh at $100.00 → $110.00 (+10.0%), worth $1,100 (+$100), 11.0% of the account");
  });

  it("a short gains as the price falls below what we sold at, and says it is short", () => {
    const words = openPositionWords({ quantity: 10, avgCost: 100, openedAt: null, peakPrice: null, direction: "SHORT" }, { price: 90, equity: 10_000, now });
    expect(words).toBe("10 sh short at $100.00 → $90.00 (+10.0%), worth $900 (+$100), 9.0% of the account");
  });

  it("a short's day dollars run the other way: the stock down 5% on the day is a gain", () => {
    const words = openPositionWords(
      { quantity: 10, avgCost: 100, openedAt: new Date("2026-12-01T15:00:00Z"), peakPrice: null, direction: "SHORT" },
      { price: 90, equity: 10_000, now, dayPct: -5 },
    );
    expect(words).toContain("worth $900 (+$100, +$47 on the day)");
  });

  it("says how far a holding is over its analyst's most in one stock", () => {
    const words = openPositionWords({ quantity: 10, avgCost: 100, openedAt: null, peakPrice: null }, { price: 120, equity: 10_000, now, mostInOne: 1_000 });
    expect(words).toContain("$200 over this analyst's $1,000 most in one stock");
  });
});
