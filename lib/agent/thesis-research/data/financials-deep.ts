/**
 * Five years of the filed income statement and cash flow, and the ratios, read
 * for the Writer's data block before it writes (get_stocks in full, lib/agent/tools/get-stock-data.ts). A loader, not a
 * tool: no agent looks it up (expert review 4.4-1).
 *
 * Provides the multi-year financial trajectory the thesis-writer needs:
 * revenue growth curve, margin trend, EBITDA, FCF, EPS. The companion to
 * `get_stocks` (which is point-in-time); this is the time-series view.
 *
 * Sources (2026-09-08, DAV-191 finished): statements come from Finnhub's
 * as-filed SEC numbers (`lib/market-data/finnhub-financials.ts`), ratios
 * from Finnhub `/stock/metric`. FMP was removed — the tier we hold refused
 * 26 of the 28 names on the book while the run reported "all sources ok".
 *
 * Forward analyst estimates are NOT available on the data plans we hold
 * (Finnhub gates `/stock/eps-estimate` and `/stock/revenue-estimate`;
 * FMP never served them for these names). `forwardEstimates` is always []
 * and the data block says so, so the writer never mistakes silence for consensus.
 */

import { finnhub } from "@/lib/agent/research-helpers";
import { getReportedFinancials } from "@/lib/market-data/finnhub-financials";

/** Finnhub `/stock/metric?metric=all` — the handful of keys we read. */
interface FinnhubMetric {
  peTTM?: number | null;
  peBasicExclExtraTTM?: number | null;
  pegTTM?: number | null;
  currentRatioAnnual?: number | null;
  currentRatioQuarterly?: number | null;
  "totalDebt/totalEquityAnnual"?: number | null;
  "totalDebt/totalEquityQuarterly"?: number | null;
  roaTTM?: number | null;
  roeTTM?: number | null;
  roiTTM?: number | null;
}

const num = (v: number | null | undefined): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/** Five years of filed annual financials and the latest ratios, for the Writer's data block. */
export async function loadFinancials(ticker: string) {
  const T = ticker.toUpperCase();
  const [filed, metricRes, profileRes] = await Promise.all([
    getReportedFinancials(T, "annual", 5),
    finnhub(`/stock/metric?symbol=${T}&metric=all`, 2),
    // The share count, so the Writer's pull prices the market cap at today's price (valuation.ts).
    finnhub(`/stock/profile2?symbol=${T}`, 2),
  ]);
  const profile = profileRes.data as { shareOutstanding?: number; estimateCurrency?: string; currency?: string } | null;
  const millions = profile?.shareOutstanding;
  const sharesOutstanding = typeof millions === "number" && millions > 0 ? millions * 1_000_000 : null;
  // What the company reports in (ASML euros, TSM Taiwan dollars); the price is the US listing's, in dollars.
  const reportingCurrency = profile?.estimateCurrency ?? profile?.currency ?? null;

  const errors: string[] = [];
  if (filed.error) errors.push(`financials-reported: ${filed.error}`);
  if (metricRes.error) errors.push(`metric: ${metricRes.error}`);

  const periods = filed.periods;

  // Build annual series with YoY growth + margins. Shape is unchanged from
  // the FMP era so the data-block formatter reads it as before.
  const annual = periods.map((row, i) => {
    const prev = i > 0 ? periods[i - 1] : null;
    const revenueGrowth =
      prev?.revenue && row.revenue
        ? ((row.revenue - prev.revenue) / Math.abs(prev.revenue)) * 100
        : null;
    const epsGrowth =
      prev?.dilutedEps != null && row.dilutedEps != null && prev.dilutedEps !== 0
        ? ((row.dilutedEps - prev.dilutedEps) / Math.abs(prev.dilutedEps)) * 100
        : null;
    const ebitda =
      row.operatingIncome != null && row.depreciation != null
        ? row.operatingIncome + row.depreciation
        : null;
    const grossMargin =
      row.revenue && row.grossProfit != null ? (row.grossProfit / row.revenue) * 100 : null;
    const ebitdaMargin = row.revenue && ebitda != null ? (ebitda / row.revenue) * 100 : null;
    const netMargin =
      row.revenue && row.netIncome != null ? (row.netIncome / row.revenue) * 100 : null;

    return {
      period: row.period,
      year: String(row.year),
      revenue: row.revenue,
      revenueGrowthPct: revenueGrowth,
      grossProfit: row.grossProfit,
      grossMarginPct: grossMargin,
      ebitda,
      ebitdaMarginPct: ebitdaMargin,
      netIncome: row.netIncome,
      netMarginPct: netMargin,
      dilutedEps: row.dilutedEps,
      epsGrowthPct: epsGrowth,
      operatingCashFlow: row.operatingCashFlow,
      capex: row.capex,
      freeCashFlow: row.freeCashFlow,
    };
  });

  // Not on our plans. Kept as an (always empty) field so consumers and the
  // formatter keep one shape; the data block tells the writer why.
  const forwardEstimates: Array<{
    period: string;
    year: string;
    revenue: number | null;
    revenueGrowthPct: number | null;
    eps: number | null;
    epsGrowthPct: number | null;
  }> = [];

  const m = (metricRes.data as { metric?: FinnhubMetric } | null)?.metric ?? null;
  const ratios = m
    ? {
        pe: num(m.peTTM) ?? num(m.peBasicExclExtraTTM),
        pegRatio: num(m.pegTTM),
        debtToEquity:
          num(m["totalDebt/totalEquityQuarterly"]) ?? num(m["totalDebt/totalEquityAnnual"]),
        currentRatio: num(m.currentRatioQuarterly) ?? num(m.currentRatioAnnual),
        // Finnhub reports these as percentages; the formatter multiplies by
        // 100 for display, so hand it fractions like FMP used to.
        roa: num(m.roaTTM) != null ? (m.roaTTM as number) / 100 : null,
        roe: num(m.roeTTM) != null ? (m.roeTTM as number) / 100 : null,
        roic: num(m.roiTTM) != null ? (m.roiTTM as number) / 100 : null,
      }
    : null;

  return { ticker: T, annual, forwardEstimates, ratios, sharesOutstanding, reportingCurrency, errors };
}
