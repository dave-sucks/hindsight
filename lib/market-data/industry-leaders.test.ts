/**
 * The industries leading the market (gap g-industry-leaders): who counts,
 * how an industry is ranked, and how the line names our stocks.
 */
import { industryLeadersText, industryUniverseOf, rankIndustries, INDUSTRIES_SHOWN, type IndustryStock } from "./industry-leaders";

describe("the industries leading the market", () => {
  it("counts the plain U.S.-listed stocks of $300 million or more with an industry", () => {
    const body = {
      data: {
        rows: [
          { symbol: "PRAX", industry: "Biotechnology: Pharmaceutical Preparations", marketCap: "5000000000.00" },
          { symbol: "TINY", industry: "Biotechnology: Pharmaceutical Preparations", marketCap: "200000000.00" },
          { symbol: "BRK/A", industry: "Property-Casualty Insurers", marketCap: "1000000000000" },
          { symbol: "ABR^D", industry: "Real Estate Investment Trusts", marketCap: "2000000000" },
          { symbol: "NOIND", industry: "", marketCap: "9000000000" },
          { symbol: "NOCAP", industry: "Banks", marketCap: "" },
        ],
      },
    };
    expect(industryUniverseOf(body)).toEqual([{ symbol: "PRAX", industry: "Biotechnology: Pharmaceutical Preparations" }]);
    expect(() => industryUniverseOf({ data: null })).toThrow("no rows");
  });

  const universe = (industry: string, n: number, prefix: string): IndustryStock[] => Array.from({ length: n }, (_, i) => ({ symbol: `${prefix}${i}`, industry }));

  it("ranks each industry by its median stock's 3-month return minus the S&P's; one with fewer than 5 stocks read is left out", () => {
    const stocks = [...universe("Biotech", 5, "B"), ...universe("Banks", 6, "K"), ...universe("Small", 5, "S")];
    const from = new Map(stocks.map((s) => [s.symbol, 100]));
    // Biotech: +10, +20, +30, +40, +50 (median +30). Banks: all +5. Small: one has no close, so 4 read.
    const to = new Map<string, number>([
      ...[110, 120, 130, 140, 150].map((c, i) => [`B${i}`, c] as [string, number]),
      ...Array.from({ length: 6 }, (_, i) => [`K${i}`, 105] as [string, number]),
      ...[200, 200, 200, 200].map((c, i) => [`S${i}`, c] as [string, number]),
    ]);
    expect(rankIndustries(stocks, from, to, 4)).toEqual([
      { industry: "Biotech", vsSpy: 26, stocks: 5 },
      { industry: "Banks", vsSpy: 1, stocks: 6 },
    ]);
  });

  it("shows the strongest, each with the stocks we hold or watch in it, and says when we have none", () => {
    const ranked = Array.from({ length: 12 }, (_, i) => ({ industry: `Industry ${i + 1}`, vsSpy: 20 - i * 3, stocks: 5 + i }));
    const text = industryLeadersText(
      { from: "2026-09-03", to: "2026-12-03", ranked, industryOf: new Map([["PRAX", "Industry 1"], ["BBIO", "Industry 1"], ["MU", "Industry 12"]]) },
      ["BBIO", "MU", "PRAX", "ZZZZ"],
    );
    const lines = text.split("\n");
    expect(lines[0]).toBe("## Industries leading the market");
    expect(lines[1]).toBe(
      "The 12 industries with 5 or more U.S.-listed stocks of $300 million or more (Nasdaq's industry names), ranked by their stocks' median 3-month return minus the S&P's, in points, from the close on Thu Sep 3 to the close on Thu Dec 3. The 10 strongest, with the stocks we hold or watch in each:",
    );
    expect(lines).toHaveLength(2 + INDUSTRIES_SHOWN);
    expect(lines[2]).toBe("1. Industry 1 +20.0 (5 stocks): BBIO, PRAX");
    expect(lines[3]).toBe("2. Industry 2 +17.0 (6 stocks): none of ours");
    expect(lines[9]).toBe("8. Industry 8 −1.0 (12 stocks): none of ours");
  });
});
