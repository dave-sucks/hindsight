import { coverageFrom } from "./analyst-coverage";

// Finnhub's reply for SMMT, 2026-12-21, its months out of order.
const RECS = [
  { symbol: "SMMT", period: "2026-11-01", strongBuy: 6, buy: 11, hold: 7, sell: 0, strongSell: 0 },
  { symbol: "SMMT", period: "2026-12-01", strongBuy: 6, buy: 11, hold: 6, sell: 0, strongSell: 1 },
];
const row = { ticker: "SMMT", asOf: "2026-12-21", targetLow: 8.15, targetAvg: 31.09, targetHigh: 64.35, analysts: 13, buy: 17, hold: 6, sell: 1 };

describe("coverageFrom", () => {
  it("reads the ratings and the targets off the stored row, with the move to the average from the live price", () => {
    const { consensus, priceTargets } = coverageFrom(row, null, 23.44);
    expect(consensus).toEqual({ rating: "BUY", bullish: 17, neutral: 6, bearish: 1, totalAnalysts: 24, asOf: "2026-12-21" });
    expect(priceTargets).toMatchObject({ low: 8.15, average: 31.09, median: null, high: 64.35, numAnalysts: 13, asOf: "2026-12-21" });
    expect(priceTargets!.impliedUpsidePct).toBeCloseTo(32.64, 1);
  });

  it("gives a stock with no row Finnhub's newest month and no targets", () => {
    expect(coverageFrom(null, RECS, 23.44)).toEqual({
      consensus: { rating: "BUY", bullish: 17, neutral: 6, bearish: 1, totalAnalysts: 24, asOf: "2026-12-01" },
      priceTargets: null,
    });
    expect(coverageFrom(null, [], 23.44)).toEqual({ consensus: null, priceTargets: null });
  });
});
