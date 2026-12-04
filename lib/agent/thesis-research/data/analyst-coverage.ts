/**
 * The stock's Wall Street coverage, read for the Writer's data block before it
 * writes (pull-data.ts): the rating split (Finnhub recommendation trends),
 * the price-target range and the EPS consensus with its revisions (Nasdaq's
 * feed, stored daily in StreetConsensus). A loader, not a tool: no agent
 * looks it up (expert review 4.4-1).
 *
 * No vendor we hold serves the firm-by-firm rating actions (DAV-191), so it
 * gives the split, the range and the consensus, never named firms.
 */

import type { ToolContext } from "@/lib/agent/tool-context";
import { finnhub } from "@/lib/agent/research-helpers";
import { getLiveQuote } from "@/lib/market-data/live-quote";
import { streetFor } from "@/lib/market-data/street-consensus-store";

/** Finnhub /stock/recommendation row — one per month, newest first. */
interface RecommendationRow {
  symbol?: string;
  period?: string;
  strongBuy?: number;
  buy?: number;
  hold?: number;
  sell?: number;
  strongSell?: number;
}

/** The stock's Wall Street coverage, for the Writer's data block. */
export async function loadAnalystCoverage(ticker: string, creds?: ToolContext["alpacaCreds"]) {
  const T = ticker.toUpperCase();

  // The stored row, pulled fresh when it is missing or a day old.
  const [recsRes, street, live] = await Promise.all([
    finnhub(`/stock/recommendation?symbol=${T}`, 2),
    streetFor(T).catch(() => null),
    getLiveQuote(T, { caller: "other", creds }),
  ]);

  const errors: string[] = [];
  if (recsRes.error) errors.push(`recommendation: ${recsRes.error}`);

  const currentPrice = live.quote?.c ?? null;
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

  // Consensus from Finnhub's most-recent monthly recommendation snapshot.
  const recRows = Array.isArray(recsRes.data)
    ? (recsRes.data as RecommendationRow[])
    : [];
  const latestRec = recRows
    .slice()
    .sort((a, b) => (b.period ?? "").localeCompare(a.period ?? ""))[0];

  let consensus: {
    rating: string;
    bullish: number;
    neutral: number;
    bearish: number;
    totalAnalysts: number;
    asOf: string | null;
  } | null = null;

  // One source with the row every agent reads: the Nasdaq split on the
  // stored StreetConsensus row; Finnhub's monthly trend only without one.
  const split = street && street.buy + street.hold + street.sell > 0
    ? { bullish: street.buy, neutral: street.hold, bearish: street.sell, asOf: street.asOf }
    : latestRec
      ? { bullish: (latestRec.strongBuy ?? 0) + (latestRec.buy ?? 0), neutral: latestRec.hold ?? 0, bearish: (latestRec.sell ?? 0) + (latestRec.strongSell ?? 0), asOf: latestRec.period ?? null }
      : null;
  if (split) {
    const { bullish, neutral, bearish } = split;
    const totalRated = bullish + neutral + bearish;
    if (totalRated > 0) {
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
        totalAnalysts: totalRated,
        asOf: split.asOf,
      };
    }
  }

  return { ticker: T, consensus, priceTargets, street, errors };
}
