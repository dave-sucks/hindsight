import { closeAgainstWords } from "./card-close";

describe("a waiting card against the last close: its line, its limit, a buy's floor (expert review 1.13-4)", () => {
  const above = { sentence: "Buy if above", price: 236.1, lines: [{ low: 236, high: null, fires: "above" as const }] };
  it("a buy that fired over its line, the close back under it", () => {
    expect(closeAgainstWords({ close: 230.1, asOf: "2026-12-04", line: above, limit: 227.17, floor: 212 })).toBe(
      "The last close (Dec 4), $230.10: 2.5% under the line it fired on ($236.00), back on the other side · 1.3% over its limit ($227.17) · 8.5% over its floor ($212.00)",
    );
  });
  it("a sale that fired under its floor, the close still under it", () => {
    const below = { sentence: "Sell if below", price: 40.7, lines: [{ low: 40.8, high: 40.8, fires: "below" as const }] };
    expect(closeAgainstWords({ close: 40.2, line: below })).toBe("The last close, $40.20: 1.5% under the line it fired on ($40.80), still past it");
  });
  it("a buy zone: still inside the band, or back outside it", () => {
    const band = { sentence: "Buy if between", price: 101, lines: [{ low: 98, high: 104, fires: "within" as const }] };
    expect(closeAgainstWords({ close: 100, line: band })).toBe("The last close, $100.00: still inside the band it fired in ($98.00–$104.00)");
    expect(closeAgainstWords({ close: 106, line: band })).toBe("The last close, $106.00: back outside the band it fired in ($98.00–$104.00)");
  });
  it("says nothing with no close, or nothing to set it against", () => {
    expect(closeAgainstWords({ close: null, line: above })).toBeNull();
    expect(closeAgainstWords({ close: 100 })).toBeNull();
  });
});
