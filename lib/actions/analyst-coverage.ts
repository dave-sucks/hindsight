/**
 * Analyst coverage for a ticker: the standing Bullish/Neutral/Bearish ratings
 * and Wall Street's price-target range, from the newest StreetConsensus row;
 * Finnhub's ratings alone for a stock with none. Powers the
 * AnalystConsensusWidget. The stored EPS estimates come with it, for the
 * earnings card.
 *
 * Extracted from app/api/theses/[id]/analyst-coverage/route.ts so the
 * thesis-sheet consensus endpoint (/api/theses/:id/analyst-coverage) can fetch it
 * alongside the quote/candles instead of the client making a separate call.
 */
import { getRecommendationTrends } from "@/lib/actions/finnhub.actions";
import { readRatings, type EpsEstimateFacts } from "@/lib/market-data/street-consensus";
import { newestEstimates, newestStreetRows } from "@/lib/market-data/street-consensus-store";

export interface AnalystCoverageData {
  ticker: string;
  consensus: {
    buy: number;
    hold: number;
    sell: number;
    unknown: number;
    total: number;
    period: string | null;
  } | null;
  /** The card measures the move to the average from its own live price. */
  priceTargets: {
    low: number | null;
    average: number;
    median: number | null;
    high: number | null;
    numAnalysts: number | null;
    asOf: string;
  } | null;
  epsEstimate: EpsEstimateFacts | null;
  errors?: string[];
}

export async function getAnalystCoverageData(
  ticker: string,
): Promise<AnalystCoverageData> {
  const T = ticker.toUpperCase();

  const [finnhubTrends, street, epsEstimate] = await Promise.all([
    getRecommendationTrends(T).catch(() => null),
    newestStreetRows([T]).then((m) => m.get(T) ?? null).catch(() => null),
    newestEstimates([T]).then((m) => m.get(T) ?? null).catch(() => null),
  ]);

  const errors: string[] = [];
  const priceTargets: AnalystCoverageData["priceTargets"] = street
    ? { low: street.targetLow, average: street.targetAvg, median: null, high: street.targetHigh, numAnalysts: street.analysts, asOf: street.asOf }
    : null;
  const split = street ? { ...street, period: street.asOf } : readRatings(finnhubTrends);
  const consensus = split
    ? { buy: split.buy, hold: split.hold, sell: split.sell, unknown: 0, total: split.buy + split.hold + split.sell, period: split.period }
    : null;
  if (finnhubTrends == null) errors.push("finnhub /stock/recommendation: no data");

  return {
    ticker: T,
    consensus,
    priceTargets,
    epsEstimate,
    errors: errors.length > 0 ? errors : undefined,
  };
}
