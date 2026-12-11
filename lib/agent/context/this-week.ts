/**
 * this_week, "your stocks this week": the analyst's stocks (on an account
 * run, every stock the account holds and watches) that reported in
 * the last 5 days (the calendar's window), with their numbers (the earnings calendar,
 * lib/agent/triggers/earnings.ts), and the serious and material filings on
 * them in the last 7 days, with what each is (EDGAR, lib/agent/filings-on-book.ts).
 * What came out, never what to do about it (expert review 2.5-9). Coming
 * reports are on each stock's row and in the stock table's Next report. Fail-soft: a
 * read that fails (the calendar or EDGAR) is no reason to skip the run, and
 * is said, so an empty week is never a failed read.
 */
import { filingsOnBook, type FilingsOnBook } from "@/lib/agent/filings-on-book";
import { EARNINGS_LOOKBACK_DAYS } from "@/lib/agent/triggers/earnings";
import type { Fact } from "./fact";
import { accountTickersOf, bookTickersOf } from "./rows";

export interface EarningsWeek {
  /** A recorded run's coming reports: kept on the recording, not sent. */
  reportingSoon?: Array<{ ticker: string; date: string; hour: string | null }>;
  justReported: Array<{ ticker: string; date: string; summary: string }>;
  /** The calendar couldn't be read. */
  error?: string;
}

/** The week on the analyst's stocks under its heading, or null when nothing came out. */
export function thisWeekText(earnings: EarningsWeek | null | undefined, filings: FilingsOnBook | null | undefined): string | null {
  const reported = earnings?.justReported ?? [];
  const filed = filings?.recent ?? [];
  if (!reported.length && !filed.length && !filings?.error && !earnings?.error) return null;
  const lines = ["## Your stocks this week"];
  if (reported.length) lines.push(`Reported in the last ${EARNINGS_LOOKBACK_DAYS} days:`, ...reported.map((e) => `- ${e.ticker} ${e.date}: ${e.summary}`));
  if (filed.length) lines.push("Serious and material filings in the last 7 days:", ...filed.map((f) => `- ${f.ticker} ${f.date}: ${f.summary} · ${f.tier}`));
  if (earnings?.error) lines.push(`The earnings calendar couldn't be read (${earnings.error}): reports in the last ${EARNINGS_LOOKBACK_DAYS} days aren't listed.`);
  if (filings?.error) lines.push(`The filings couldn't be read: ${filings.error}`);
  return lines.join("\n");
}

/** What came out on these stocks: their reports in the calendar's window and their filings in the last 7 days. */
async function weekOn(book: string[], now: Date): Promise<string | null> {
  if (!book.length) return null;
  const held = new Set(book);
  const [earnings, filings] = await Promise.all([
    (async (): Promise<EarningsWeek | null> => {
      try {
        const { describeEarningsReport, fetchEarningsWindow } = await import("@/lib/agent/triggers/earnings");
        const w = await fetchEarningsWindow({ now });
        if (w.error) return { justReported: [], error: w.error };
        return {
          justReported: [...w.reported.values()]
            .filter((r) => held.has(r.symbol))
            .sort((a, b) => b.reportDate.localeCompare(a.reportDate))
            .map((r) => ({ ticker: r.symbol, date: r.reportDate, summary: describeEarningsReport(r) })),
        };
      } catch (err) {
        console.error("[context] the week's reports failed (non-fatal):", err);
        return { justReported: [], error: err instanceof Error ? err.message : String(err) };
      }
    })(),
    (async (): Promise<FilingsOnBook> => {
      try {
        const { fetchBookFilings } = await import("@/lib/market-data/sec-filings");
        return filingsOnBook(await fetchBookFilings({ tickers: book, now, lookbackDays: 7 }));
      } catch (err) {
        return { recent: [], error: `EDGAR couldn't be read: ${err instanceof Error ? err.message : String(err)}` };
      }
    })(),
  ]);
  return thisWeekText(earnings, filings);
}

export const thisWeek: Fact = {
  analyst: async (run) => weekOn(await bookTickersOf(run, run.subject.analystId), run.now),
  // The whole account's stocks, for the agent that reads the news on all of them (expert review 5.8-1).
  account: async (run) => weekOn(await accountTickersOf(run, run.subject), run.now),
};
