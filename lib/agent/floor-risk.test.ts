/**
 * floor-risk.test.ts — the held-row floor flag: a floor that risks more than
 * 1.5 times the analyst's risk per trade (expert review 3.5-5), and a holding
 * with no working floor (3.5-1).
 */
import { floorRiskLimitPct, floorTooFar } from "./floor-risk";

const nvda = { ticker: "NVDA", direction: "LONG", avgCost: 205, quantity: 40, equity: 113_000, currentPrice: 140 };

describe("floorTooFar", () => {
  it("measures against 1.5 times the analyst's risk per trade", () => {
    expect(floorRiskLimitPct(1)).toBe(1.5);
    expect(floorRiskLimitPct(0.5)).toBe(0.75);
    expect(floorRiskLimitPct(null)).toBe(1.5);
    // A $1,200 loss is 1.06% of the account: inside 1.5%, over 0.75%.
    const at = { ...nvda, floorPrice: 175 };
    expect(floorTooFar(at)).toBeNull();
    const half = floorTooFar({ ...at, riskPct: 0.5 })!;
    expect(half.limitPct).toBe(0.75);
    expect(half.line).toContain("over the 0.75% a floor may risk (1.5 times the 0.5% a buy risks)");
  });

  it("NVDA, Dec 1: a floor that fired with the price still under it is no working floor", () => {
    const f = floorTooFar({ ...nvda, floorPrice: null, spentFloors: [{ price: 148, firedAt: "2026-11-20T17:00:00Z" }], structure: { sma20: 132, low20: 126 } })!;
    expect(f.noWorkingFloor).toBe(true);
    expect(f.floorPrice).toBeNull();
    expect(f.lossAtFloor).toBe(5600);
    expect(f.line).toBe(
      "$NVDA: No working floor: its floor at $148.00 (fired Nov 20) is passed, and a fired floor sells nothing more until a close back over it. " +
        "All $5,600 of the 40 shares is at risk, 5.0% of the $113,000 account. Structure below the $140.00 price: 20-day average $132.00, 20-day low $126.00.",
    );
  });

  it("a holding with no floor on its triggers is flagged however small", () => {
    const f = floorTooFar({ ...nvda, quantity: 2, floorPrice: null })!;
    expect(f.noWorkingFloor).toBe(true);
    expect(f.line).toContain("No working floor: nothing on its triggers sells it. All $280 of the 2 shares is at risk, 0.2%");
  });

  it("no price and no floor, or no equity: nothing to measure", () => {
    expect(floorTooFar({ ...nvda, currentPrice: null, floorPrice: null })).toBeNull();
    expect(floorTooFar({ ...nvda, equity: null, floorPrice: null })).toBeNull();
  });
});
