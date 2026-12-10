/**
 * The last reports' EPS against the estimate and the revenue filed for each
 * quarter, with a BEAT/MISS/INLINE outcome: the Writer's data block's
 * Earnings History, and the reports get_stock_data gives (./reports.ts) (expert review
 * 4.4-1, 4.4-2). A loader, not a tool. Uses Finnhub
 * /stock/earnings for the EPS history and Finnhub's as-filed quarterly
 * statements for the revenue side (FMP removed 2026-09-08 — its tier
 * refused 26 of 28 book names). Revenue ESTIMATES are not on our plans,
 * so the revenue column carries the reported figure only; the beat /
 * miss verdict is EPS-based.
 */

import { finnhub } from "@/lib/agent/research-helpers";
import { getReportedFinancials } from "@/lib/market-data/finnhub-financials";

interface FinnhubEarningsRow {
  period: string;
  actual: number;
  /** Null when no analyst covered the quarter. */
  estimate: number | null;
  surprise?: number;
  surprisePercent?: number;
}

/** An EPS (or revenue) result against its estimate: a beat or a miss at 1% either way. */
export function outcomeFor(actual: number | null | undefined, estimate: number | null | undefined): "BEAT" | "MISS" | "INLINE" | "UNK" {
  if (actual == null || estimate == null) return "UNK";
  if (estimate === 0) return actual > 0 ? "BEAT" : actual < 0 ? "MISS" : "INLINE";
  const surprisePct = ((actual - estimate) / Math.abs(estimate)) * 100;
  if (surprisePct >= 1) return "BEAT";
  if (surprisePct <= -1) return "MISS";
  return "INLINE";
}

/** The last `quarters` reports' EPS against the estimate and the filed revenue, newest first. */
export async function loadEarningsHistory(ticker: string, quarters = 8) {
  const T = ticker.toUpperCase();
  const n = quarters;

  const [epsRes, filed] = await Promise.all([
    finnhub(`/stock/earnings?symbol=${T}&limit=${n}`, 2),
    // Quarterly as-filed statements — the revenue column. The Finnhub
    // /stock/earnings call is the canonical n-quarter EPS source.
    getReportedFinancials(T, "quarterly", n + 4),
  ]);

  const errors: string[] = [];
  if (epsRes.error) errors.push(`finnhub-earnings: ${epsRes.error}`);
  if (filed.error) errors.push(`financials-reported: ${filed.error}`);

  const epsRows = Array.isArray(epsRes.data) ? (epsRes.data as FinnhubEarningsRow[]) : [];
  const filedRows = filed.periods;

  // Join filed revenue to the Finnhub EPS row by period-end proximity.
  type Joined = {
    quarter: string; // "quarter ended Oct 2026", from Finnhub's period
    periodEnd: string;
    reportedAt: string | null;
    revenue: { actual: number | null; estimate: number | null; surprisePct: number | null };
    eps: { actual: number; estimate: number | null; surprisePct: number | null };
    outcome: "BEAT" | "MISS" | "INLINE" | "UNK";
  };

  const history: Joined[] = epsRows.slice(0, n).map((er) => {
    // Match the filed quarter whose period end is nearest Finnhub's
    // 'period' (both are quarter-end YYYY-MM-DD; accept within ~20 days).
    const qEnd = new Date(er.period).getTime();
    let matched: (typeof filedRows)[number] | null = null;
    let bestDiff = Number.POSITIVE_INFINITY;
    for (const fr of filedRows) {
      const diff = Math.abs(new Date(fr.period).getTime() - qEnd);
      if (diff < bestDiff) {
        bestDiff = diff;
        matched = fr;
      }
    }
    if (bestDiff > 20 * 86400_000) matched = null;

    const revActual = matched?.revenue ?? null;
    // No revenue-estimate source on the current plans.
    const revEst: number | null = null;
    const revSurprisePct =
      revActual != null && revEst != null && revEst !== 0
        ? ((revActual - revEst) / Math.abs(revEst)) * 100
        : null;

    const epsSurprisePct =
      er.surprisePercent ??
      (er.estimate != null && er.estimate !== 0 ? ((er.actual - er.estimate) / Math.abs(er.estimate)) * 100 : null);

    const epsOutcome = outcomeFor(er.actual, er.estimate);
    const revOutcome = outcomeFor(revActual, revEst);

    // Combined outcome: BEAT only if both beat; MISS if either misses;
    // else INLINE / UNK based on whichever is known.
    let combined: "BEAT" | "MISS" | "INLINE" | "UNK";
    if (epsOutcome === "BEAT" && (revOutcome === "BEAT" || revOutcome === "UNK")) combined = "BEAT";
    else if (epsOutcome === "MISS" || revOutcome === "MISS") combined = "MISS";
    else if (epsOutcome === "BEAT" && revOutcome === "INLINE") combined = "BEAT";
    else if (epsOutcome === "INLINE" || revOutcome === "INLINE") combined = "INLINE";
    else combined = "UNK";

    // The quarter by the month it ended ("2026-10-31" → "quarter ended Oct 2026"): a calendar-quarter label
    // misnames a company's fiscal quarter (CSCO's fiscal Q1 2027, ended October, read "Q4 2026"; expert review 2.4).
    const d = new Date(er.period);
    const quarter = `quarter ended ${d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "numeric" })}`;

    return {
      quarter,
      periodEnd: er.period,
      reportedAt: null,
      revenue: {
        actual: revActual,
        estimate: revEst,
        surprisePct: revSurprisePct,
      },
      eps: {
        actual: er.actual,
        estimate: er.estimate,
        surprisePct: epsSurprisePct,
      },
      outcome: combined,
    };
  });

  const beats = history.filter((q) => q.outcome === "BEAT").length;
  const misses = history.filter((q) => q.outcome === "MISS").length;
  const inLine = history.filter((q) => q.outcome === "INLINE").length;

  return { ticker: T, history, beats, inLine, misses, errors };
}
