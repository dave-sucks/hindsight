/**
 * stock_data: the stock's row and chart line (lib/agent/stock-part.ts), then its data as the run's own pull read it
 * (lib/agent/thesis-research/format-data-block.ts), then the business's
 * returns over its last five filed fiscal years (lib/market-data/business-quality.ts),
 * read from the statements filed by the run's date: one research pull about
 * one company (expert review 2.5-4). The Writer's save checks the thesis
 * against the same pull, so the run hands it over.
 */
import type { Fact } from "./fact";

/** The stock's quality numbers as of `asOf`: its returns from its filed annual statements. */
export async function qualityText(ticker: string, asOf: Date): Promise<string> {
  const [{ getReportedFinancials }, { businessQuality, businessQualityText, qualityGap }] = await Promise.all([import("@/lib/market-data/finnhub-financials"), import("@/lib/market-data/business-quality")]);
  const { periods, error } = await getReportedFinancials(ticker, "annual", 12);
  if (error && !periods.length) return `## $${ticker.toUpperCase()}'s returns, from its filed annual statements\nThe filed statements couldn't be read (${error}).`;
  return businessQualityText(ticker, businessQuality(periods, asOf), qualityGap(periods, asOf));
}

/** The stock's data, its returns a section of it. */
export const stockDataText = (dataBlock: string, quality: string | null = null) => (quality ? `${dataBlock}\n\n${quality}` : dataBlock);

/**
 * The stock's own part first, for any stock (lib/agent/stock-part.ts: its row as get_stocks writes it and its chart
 * line), then the run's pull when it made one. The pull says no price, day or chart summary of its own (ER-150 item 3).
 */
export const stockData: Fact = {
  thesis: async (run) => {
    const { loadStockPart } = await import("@/lib/agent/stock-part");
    const part = await loadStockPart(run.subject.ticker, { accountId: run.subject.accountId, now: run.now }).catch((err) => {
      console.warn(`[context] the stock's row couldn't be read for $${run.subject.ticker}:`, err);
      return null;
    });
    if (run.given?.stockData == null) return part;
    const quality = run.given.quality !== undefined ? run.given.quality : await qualityText(run.subject.ticker, run.now);
    return [part, stockDataText(run.given.stockData, quality)].filter(Boolean).join("\n\n");
  },
};
