/**
 * fill-chart.ts — the stock's chart now, as get_stocks reads it
 * (lib/market-data/price-structure.ts on a year of daily bars, with the S&P's
 * and the stock's latest report for its report day), for pricing a playbook
 * trigger or a chart key (edit_triggers). Null when the bars can't be read: a
 * trigger that needs a number from it is then refused, with why. A report or
 * S&P read that fails leaves the chart without a report day, never without a chart.
 * Read with the stock's own lines (`linesOf`), the chart also carries the gap
 * they were priced from, which the gap keys then read before the newest.
 */
import { getDailyBars } from "@/lib/alpaca";
import { CHART_SESSIONS, getBenchmarkBars } from "@/lib/market-data/benchmark-bars";
import { latestReport } from "@/lib/market-data/earnings-calendar";
import { computePriceStructure, type PriceStructure, type PriceStructureInput } from "@/lib/market-data/price-structure";

export async function loadFillChart(ticker: string, lines?: PriceStructureInput["lines"]): Promise<PriceStructure | null> {
  try {
    const [{ bars }, spyBars, report] = await Promise.all([
      getDailyBars(ticker, CHART_SESSIONS),
      getBenchmarkBars("SPY").catch(() => undefined),
      latestReport(ticker).catch(() => null),
    ]);
    return computePriceStructure({ bars, spyBars, report: report ? { date: report.reportDate, hour: report.hour } : null, lines });
  } catch (err) {
    console.warn(`[fill-chart] ${ticker}: the chart couldn't be read: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}
