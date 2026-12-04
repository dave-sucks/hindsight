/**
 * quality: the stock's return on capital, free cash flow against net income
 * and gross margin over its last five filed fiscal years
 * (lib/market-data/business-quality.ts), read from the statements filed by the
 * run's date. The Writer reads them against a playbook's "Needs" as it picks one.
 */
import type { Fact } from "./fact";

/** The stock's quality numbers as of `asOf`, as the Writer reads them. */
export async function qualityText(ticker: string, asOf: Date): Promise<string> {
  const [{ getReportedFinancials }, { businessQuality, businessQualityText, qualityGap }] = await Promise.all([import("@/lib/market-data/finnhub-financials"), import("@/lib/market-data/business-quality")]);
  const { periods, error } = await getReportedFinancials(ticker, "annual", 12);
  if (error && !periods.length) return `## $${ticker.toUpperCase()}'s returns, from its filed annual statements\nThe filed statements couldn't be read (${error}).`;
  return businessQualityText(ticker, businessQuality(periods, asOf), qualityGap(periods, asOf));
}

export const quality: Fact = {
  thesis: async (run) => qualityText(run.subject.ticker, run.now),
};
