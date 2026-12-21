/**
 * A stock's Wall Street coverage as get_stocks in full and the Writer's block
 * give it: the rating split and the price-target range, stored in
 * StreetConsensus. No vendor we hold serves the firm-by-firm rating actions
 * (DAV-191) or estimate revisions, so it never names a firm or a revision.
 */

import { readRatings, type StreetFacts } from "@/lib/market-data/street-consensus";

/**
 * The coverage from the stored Street row, Finnhub's recommendation trends
 * (read only for a stock with no row) and the price now: the one shape
 * get_stocks and the Writer's block write.
 */
export function coverageFrom(street: StreetFacts | null, recommendations: unknown, currentPrice: number | null) {
  const priceTargets = street
    ? {
        low: street.targetLow,
        average: street.targetAvg,
        median: null,
        high: street.targetHigh,
        currentPrice,
        impliedUpsidePct: currentPrice ? ((street.targetAvg - currentPrice) / currentPrice) * 100 : null,
        numAnalysts: street.analysts,
        asOf: street.asOf,
      }
    : null;

  let consensus: {
    rating: string;
    bullish: number;
    neutral: number;
    bearish: number;
    totalAnalysts: number;
    asOf: string | null;
  } | null = null;

  const split = street ? { ...street, period: street.asOf } : readRatings(recommendations);
  if (split) {
    const { buy: bullish, hold: neutral, sell: bearish } = split;
    consensus = {
      rating:
        bullish > neutral && bullish > bearish
          ? "BUY"
          : bearish > neutral && bearish > bullish
            ? "SELL"
            : "HOLD",
      bullish,
      neutral,
      bearish,
      totalAnalysts: bullish + neutral + bearish,
      asOf: split.period,
    };
  }

  return { consensus, priceTargets };
}
