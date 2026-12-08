/**
 * floor-risk.test.ts — the held-row floor flag: a floor further under what we
 * paid than the analyst's widest stop, never the owner's (expert review F4),
 * and a holding with no working floor (3.5-1).
 */
import { floorTooFar, isOwnersFloor } from "./floor-risk";

const nvda = { ticker: "NVDA", direction: "LONG", avgCost: 205, quantity: 40, equity: 113_000, currentPrice: 140 };

describe("floorTooFar", () => {
  it("flags an agent's floor further under what we paid than the widest stop, with the price the limit puts it at", () => {
    // PLTR, Dec 4: $172.23 is 10.3% under $192.01; at a 10% widest stop the floor goes no lower than $172.81.
    const pltr = { ticker: "PLTR", direction: "LONG", avgCost: 192.01, quantity: 38, equity: 100_000, currentPrice: 181.1, floorPrice: 172.23, widestStopPct: 10 };
    const f = floorTooFar(pltr)!;
    expect(f.noWorkingFloor).toBe(false);
    expect(f.underCostPct).toBe(10.3);
    expect(f.widestStopPct).toBe(10);
    expect(f.line).toBe("$PLTR: the $172.23 floor is 10.3% under the $192.01 we paid, further than this analyst's widest stop of 10% ($172.81).");
    // Inside the limit, or the same floor under an 11% widest stop: nothing to flag.
    expect(floorTooFar({ ...pltr, floorPrice: 172.81 })).toBeNull();
    expect(floorTooFar({ ...pltr, widestStopPct: 11 })).toBeNull();
  });

  it("never flags the owner's floor for its distance, however wide (CEG, GEV, Nov 27)", () => {
    const ceg = { ticker: "CEG", direction: "LONG", avgCost: 282.01, quantity: 51, equity: 100_000, currentPrice: 245, floorPrice: 230.53, widestStopPct: 10 };
    expect(floorTooFar({ ...ceg, floorIsOwners: true })).toBeNull();
    expect(isOwnersFloor({ source: "PRINCIPAL" })).toBe(true);
    expect(isOwnersFloor({ source: "AGENT", level: "ANALYST" })).toBe(true);
    expect(isOwnersFloor({ source: "AGENT" })).toBe(false);
    expect(isOwnersFloor({ source: "DEFAULT", level: "THESIS" })).toBe(false);
    // An agent's floor at the same price: the price under the limit sits over today's, so no floor fits.
    const f = floorTooFar(ceg)!;
    expect(f.line).toContain("further than this analyst's widest stop of 10% ($253.81). No floor under today's $245.00 fits inside it.");
  });

  it("no widest stop, or a short: no distance check", () => {
    const base = { direction: "LONG", avgCost: 100, quantity: 10, equity: 50_000, currentPrice: 90, floorPrice: 70 };
    expect(floorTooFar(base)).toBeNull();
    expect(floorTooFar({ ...base, direction: "SHORT", floorPrice: 130, widestStopPct: 8 })).toBeNull();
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
