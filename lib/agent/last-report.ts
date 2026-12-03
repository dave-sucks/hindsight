/**
 * A stock's last report on its row (expert review 1.6-3): the numbers the
 * company reported and how the market took them, the report day, for a stock
 * that reported in the last 10 trading days. A drift trader's first question
 * is how the market took the news; without this an agent judged it from
 * memory or the web, and FIVE (report day −1.3%) and KEYS (−7.1% against the
 * S&P's −3.6%) were put on the drift and bought.
 *
 * One firm-wide calendar call says which stocks reported (EarningsWindow);
 * the report day is the chart's (lib/market-data/price-structure.ts reportDayOf).
 */
import { describeEarningsReport, fetchEarningsWindow } from "@/lib/agent/triggers/earnings";
import { reportDayText } from "@/lib/agent/thesis-research/format-data-block";
import type { PriceStructure } from "@/lib/market-data/price-structure";

/** Calendar days back a report stays on the row: about the chart's 10 sessions. */
export const LAST_REPORT_DAYS = 15;

/** The line for one stock: the report's numbers, then its report day, or that it hasn't closed yet. */
export function lastReportLine(report: Parameters<typeof describeEarningsReport>[0], chart: PriceStructure | null): string {
  const day = chart?.reportDay;
  const tail = !chart
    ? "The chart couldn't be read for its report day."
    : day && day.reportDate === report.reportDate
      ? `Report day ${reportDayText(day)}.`
      : "Its report day hasn't closed yet.";
  return `${describeEarningsReport(report)} ${tail}`;
}

/**
 * The last-report line of each of `tickers` that reported in the last
 * LAST_REPORT_DAYS, by upper-case ticker. Empty when none did or the calendar
 * couldn't be read: a row then says nothing of it, never that there was none.
 */
export async function lastReportLines(tickers: string[], now: Date, chartOf: (ticker: string) => Promise<PriceStructure | null>): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!tickers.length) return out;
  const window = await fetchEarningsWindow({ now, lookbackDays: LAST_REPORT_DAYS }).catch(() => null);
  if (!window || window.error) return out;
  await Promise.all(
    [...new Set(tickers.map((t) => t.toUpperCase()))].map(async (t) => {
      const r = window.reported.get(t);
      if (r) out.set(t, lastReportLine(r, await chartOf(t)));
    }),
  );
  return out;
}
