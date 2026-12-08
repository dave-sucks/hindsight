/**
 * The evening screen table's store (review 5.9-1): each stock's row computed
 * from its stored year (DailyPrice) and reports (ReportResult) by
 * screen-row.ts, and its growth and margins from its SEC figures
 * (CompanyPeriod) by company-figures.ts, written over last evening's, then the
 * strength ranks across the whole table. Run by the market-prices job right
 * after the day's prices.
 */

import { prisma } from "@/lib/prisma";
import type { DailyBar } from "@/lib/market-data/price-structure";
import { reportsFor } from "@/lib/market-data/report-results";
import { screenRow, strengthRanks, type ScreenRowValues } from "@/lib/market-data/screen-row";
import { figureColumns, type FigureColumns } from "@/lib/market-data/company-figures";
import { storedPeriods } from "@/lib/market-data/sec-frames";

/** The stored days for some symbols, oldest first; with `through`, none after that day. */
export async function storedBars(symbols: string[], through?: string): Promise<Map<string, DailyBar[]>> {
  const out = new Map<string, DailyBar[]>();
  if (symbols.length === 0) return out;
  const rows = await prisma.dailyPrice.findMany({ where: { ticker: { in: symbols }, ...(through ? { date: { lte: through } } : {}) }, orderBy: [{ ticker: "asc" }, { date: "asc" }] });
  for (const r of rows) {
    const list = out.get(r.ticker) ?? [];
    list.push({ date: r.date, open: r.open, high: r.high, low: r.low, close: r.close, volume: r.volume });
    out.set(r.ticker, list);
  }
  return out;
}

/** Compute and write one batch's rows. Returns how many were written and the symbols with too little history for a row. */
export async function writeScreenRows(symbols: string[], spyBars: DailyBar[], today: string): Promise<{ written: number; short: string[] }> {
  const [bars, reports, periods] = await Promise.all([storedBars(symbols), reportsFor(symbols), storedPeriods(symbols)]);
  const data = [];
  const short: string[] = [];
  for (const ticker of symbols) {
    const row = screenRow(bars.get(ticker) ?? [], spyBars, reports.get(ticker) ?? [], today);
    if (!row) {
      short.push(ticker);
      continue;
    }
    data.push({ ticker, ...row, ...figureColumns(periods.get(ticker) ?? []), computedAt: new Date() });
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

/** One stock's row in a table rebuilt for a past evening. */
export type ScreenRowAsOf = { ticker: string } & ScreenRowValues & FigureColumns & { strengthRank: number | null };

/**
 * The table as it would have stood on a past evening (the past-evening test,
 * expert review 5.9-11): each stock's row from its stored days through that
 * day and the reports dated by then, computed by the same screenRow, ranked
 * the same way. Nothing is written. A report's results are read as they are
 * stored today, and so are the SEC figures for periods ended by then (a
 * quarter that ended by that day but was filed after it is read as filed); the stock list is tonight's (a stock listed since then is in
 * it, one delisted since is not). Prices are pruned at 400 days, so a date
 * more than about a month back has a short year.
 */
export async function screenRowsAsOf(date: string, symbols: string[], batch = 300): Promise<ScreenRowAsOf[]> {
  const spy = (await storedBars(["SPY"], date)).get("SPY") ?? [];
  if (spy.length === 0 || spy[spy.length - 1].date !== date) throw new Error(`No stored S&P close on ${date}: not a trading day, or its prices aren't stored.`);
  const out: ScreenRowAsOf[] = [];
  for (let i = 0; i < symbols.length; i += batch) {
    const chunk = symbols.slice(i, i + batch);
    const [bars, reports, periods] = await Promise.all([storedBars(chunk, date), reportsFor(chunk), storedPeriods(chunk, date)]);
    for (const ticker of chunk) {
      const own = bars.get(ticker) ?? [];
      // A stock that didn't trade that day has no row that evening.
      if (own.length === 0 || own[own.length - 1].date !== date) continue;
      // screenRow reads only results dated by that day; a later report is that evening's next date.
      const row = screenRow(own, spy, reports.get(ticker) ?? [], date);
      if (row) out.push({ ticker, ...row, ...figureColumns(periods.get(ticker) ?? []), strengthRank: null });
    }
  }
  const ranks = strengthRanks(out);
  for (const r of out) r.strengthRank = ranks.get(r.ticker) ?? null;
  return out;
}
