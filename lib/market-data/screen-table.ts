/**
 * The evening screen table's store (review 5.9-1): each stock's row computed
 * from its stored year (DailyPrice) and reports (ReportResult) by
 * screen-row.ts, written over last evening's, then the strength ranks across
 * the whole table. Run by the market-prices job right after the day's prices.
 */

import { prisma } from "@/lib/prisma";
import type { DailyBar } from "@/lib/market-data/price-structure";
import { reportsFor } from "@/lib/market-data/report-results";
import { screenRow, strengthRanks } from "@/lib/market-data/screen-row";

/** The stored days for some symbols, oldest first. */
export async function storedBars(symbols: string[]): Promise<Map<string, DailyBar[]>> {
  const out = new Map<string, DailyBar[]>();
  if (symbols.length === 0) return out;
  const rows = await prisma.dailyPrice.findMany({ where: { ticker: { in: symbols } }, orderBy: [{ ticker: "asc" }, { date: "asc" }] });
  for (const r of rows) {
    const list = out.get(r.ticker) ?? [];
    list.push({ date: r.date, open: r.open, high: r.high, low: r.low, close: r.close, volume: r.volume });
    out.set(r.ticker, list);
  }
  return out;
}

/** Compute and write one batch's rows. Returns how many were written and the symbols with too little history for a row. */
export async function writeScreenRows(symbols: string[], spyBars: DailyBar[], today: string): Promise<{ written: number; short: string[] }> {
  const [bars, reports] = await Promise.all([storedBars(symbols), reportsFor(symbols)]);
  const data = [];
  const short: string[] = [];
  for (const ticker of symbols) {
    const row = screenRow(bars.get(ticker) ?? [], spyBars, reports.get(ticker) ?? [], today);
    if (!row) {
      short.push(ticker);
      continue;
    }
    data.push({ ticker, ...row, computedAt: new Date() });
  }
  await prisma.$transaction([
    prisma.screenRow.deleteMany({ where: { ticker: { in: symbols } } }),
    prisma.screenRow.createMany({ data }),
  ]);
  return { written: data.length, short };
}

/** Rank every row's strength across the table, and drop rows not written this evening (a stock that left the list). */
export async function finishScreenTable(runStartedAt: Date): Promise<{ ranked: number; dropped: number }> {
  const { count: dropped } = await prisma.screenRow.deleteMany({ where: { computedAt: { lt: runStartedAt } } });
  const rows = await prisma.screenRow.findMany({ select: { ticker: true, strength3M: true, strength6M: true, strength12M: true } });
  const ranks = strengthRanks(rows);
  const tickers = [...ranks.keys()];
  await prisma.$executeRawUnsafe(
    `UPDATE "ScreenRow" AS s SET "strengthRank" = t.r FROM unnest($1::text[], $2::int[]) AS t(tk, r) WHERE s."ticker" = t.tk`,
    tickers,
    tickers.map((t) => ranks.get(t)!),
  );
  return { ranked: tickers.length, dropped };
}
