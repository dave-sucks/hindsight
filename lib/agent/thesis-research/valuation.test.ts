import { valuationLines } from "@/lib/agent/thesis-research/valuation";

// The blind test's ACN pull (2026-11-17): $247.70, 590.74M shares, the four
// reported quarters, the next quarter's estimate, FY2026's filed year.
const ACN = {
  price: 247.7,
  marketCap: 247.7 * 590.74e6,
  quarterlyEps: [3.29, 3.8, 2.93, 3.94],
  nextQuarterEstimate: 3.9,
  lastYear: { year: "2026", revenue: 74_183e6, freeCashFlow: 11_621e6 },
};

describe("valuationLines", () => {
  it("works out each multiple at today's price and names what it divides by", () => {
    expect(valuationLines(ACN)).toBe(
      [
        "Earnings: 17.7× the last four quarters' EPS ($13.96) · 15.9× next quarter's EPS estimate × 4 ($15.60)",
        "Sales: 2.0× 2026 revenue ($74.18B), on the market cap above",
        "Free cash flow: 7.9% yield on 2026's $11.62B",
      ].join("\n"),
    );
  });

  it("adds this fiscal year's estimate when there is one", () => {
    expect(valuationLines({ ...ACN, yearEstimate: 14.68 })).toContain("($13.96) · 16.9× this fiscal year's EPS estimate ($14.68) · 15.9× next quarter's");
  });

  it("gives no multiple on a loss, and says so", () => {
    const out = valuationLines({ ...ACN, quarterlyEps: [-1, -0.5, 0.2, -0.3], nextQuarterEstimate: null });
    expect(out).toContain("no multiple on the last four quarters' EPS (a loss, $-1.60)");
    expect(out).not.toContain("next quarter");
  });

  it("leaves out what it can't work out: fewer than four quarters, no market cap", () => {
    const out = valuationLines({ ...ACN, quarterlyEps: [3.29, 3.8], marketCap: null });
    expect(out).toBe("Earnings: 15.9× next quarter's EPS estimate × 4 ($15.60)");
  });

  it("works out nothing on the figures of a company that reports in another currency (ASML in euros)", () => {
    const asml = { price: 1303.61, marketCap: 1303.61 * 393e6, quarterlyEps: [9.6, 8.7, 8.4, 8.3], nextQuarterEstimate: 15.17, reportingCurrency: "EUR", lastYear: { year: "2025", revenue: 32_700e6, freeCashFlow: 11_000e6 } };
    expect(valuationLines(asml)).toBe("It reports in EUR and the price is in dollars, so no multiple is worked out on its reported figures (its quarters, its sales, its cash flow).");
    expect(valuationLines({ ...ACN, reportingCurrency: "USD" })).toBe(valuationLines(ACN));
  });

  it("is nothing without a price", () => {
    expect(valuationLines({ ...ACN, price: null })).toBeNull();
  });
});
