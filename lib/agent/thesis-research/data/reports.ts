/**
 * A stock's reports, as get_stock_data gives them (docs/plans/TOOLS.md §2):
 * the last eight, each with EPS against the estimate, revenue, and how the
 * stock traded the report day, then the next report (expert review 4.4-2, gap
 * g-report-moves). Until Dec 10 this was its own tool, get_earnings_data.
 *
 * Four reads, one each:
 *   - the next and latest report: the symbol's earnings calendar
 *     (lib/market-data/earnings-calendar, `getCalendarForSymbol`), which also
 *     carries the latest's and the next's revenue estimate;
 *   - EPS against the estimate and the filed revenue: the Writer's earnings
 *     history (./earnings-history.ts). Finnhub's plan gives the last four
 *     reports' EPS;
 *   - the report days: the company's results 8-Ks on EDGAR
 *     (lib/market-data/report-moves.ts);
 *   - the move: the stock's daily bars, which the caller already holds.
 * Each report day takes the EPS row whose period ended within a quarter of
 * it (the newest one that did, each row once), and the calendar's latest
 * report fills the newest day when the history hasn't caught up. Two results
 * filings in one quarter: the one on the calendar's report date is the day.
 * With no report days (a foreign filer reports on 6-K, or EDGAR can't be read)
 * the EPS rows still come, with no move.
 *
 * One reports section for a stock, everywhere: get_stock_data's reply and the
 * Writer's data block print these (its Earnings History section until Dec 10
 * was a second read of the same EPS history): the last report and how many
 * days ago, the next, the beats counted over the last four, each report with
 * its outcome, and the moves.
 */

import { getCalendarForSymbol } from "@/lib/market-data/earnings-calendar";
import { daysUntilReport, type EarningsReport } from "@/lib/agent/triggers/earnings";
import { loadEarningsHistory, outcomeFor } from "@/lib/agent/thesis-research/data/earnings-history";
import { loadResultsFilings, reportDays, reportMove, type ReportDay, type ReportMove } from "@/lib/market-data/report-moves";
import type { DailyBar } from "@/lib/market-data/price-structure";

/** Reports shown. */
export const REPORTS = 8;
/** Sessions of bars the moves need: eight quarters and the 20 sessions before the oldest. */
export const REPORT_SESSIONS = 540;
const DAY = 86_400_000;
/**
 * How far a report's period end can sit from its report day: up to 80 days
 * before it (a year-end report comes 30 to 75 days after; the quarter before
 * is 90 or more), or 45 after (Finnhub dates some fiscal quarters by the
 * calendar quarter: CRWD's Nov 23 report reads period Dec 31, 35 to 38 days
 * after each of its reports).
 */
const PERIOD_BEFORE = 80 * DAY;
const PERIOD_AFTER = 45 * DAY;
/** The calendar's EPS and the history's for one report differ by rounding at most. */
const SAME_EPS = 0.01;

const HOUR_WORDS: Record<ReportDay["hour"], string> = { bmo: "before the open", dmh: "during the session", amc: "after the close" };

const pct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
const usd = (n: number) => `$${n.toFixed(2)}`;
const big = (n: number) => (Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : `$${(n / 1e6).toFixed(0)}M`);

export interface ReportRow {
  /** The day the results came out, and when in it. */
  reported: string;
  /** The first session that traded it; null when the report days couldn't be read. */
  tradedOn: string | null;
  quarter: string | null;
  eps: { actual: number; estimate: number | null; surprisePct: number | null } | null;
  revenue: { actual: number; estimate: number | null } | null;
  /** Against the estimates, as the earnings history judges it; null with no EPS row. */
  outcome: "BEAT" | "MISS" | "INLINE" | "UNK" | null;
  move: ReportMove | null;
}

export interface Reports {
  nextReport: { date: string; when: string | null; epsEstimate: number | null; revenueEstimate: number | null } | null;
  /** The calendar's latest report (its EPS posted), for the chart's report day and the valuation. */
  latest: EarningsReport | null;
  reports: ReportRow[];
  /** The reported quarters' EPS, newest first: the P/E on the last four. */
  quarterlyEps: number[];
  averageMovePct: number | null;
  /** The last report and how many days ago, counted as the after-earnings trigger counts them, or why it isn't known. */
  lastLine: string;
  /** The next report in words, or why it isn't known. */
  nextLine: string;
  /** The last four reports' beats, in-lines and misses; null with no EPS rows. */
  countLine: string | null;
  /** The average report-day move in words; null with no moves. */
  moveLine: string | null;
  /** What couldn't be read, in words. */
  notes: string[];
}

/** One report in a line: "2026-11-23 before the open (quarter ended …): EPS $0.34 vs $0.32 est (+7.1%) · revenue $1.58B vs $1.56B est · traded 2026-11-23: gap +4.1%, close +2.0%, volume 2.8× normal". */
const OUTCOME: Record<string, string> = { BEAT: "a beat", MISS: "a miss", INLINE: "in line", UNK: "no estimate to judge" };

export function reportLine(r: ReportRow): string {
  const head = `${r.reported}${r.quarter ? ` (${r.quarter})` : ""}`;
  const facts: string[] = [];
  if (r.eps) facts.push(`EPS ${usd(r.eps.actual)}${r.eps.estimate != null ? ` vs ${usd(r.eps.estimate)} est` : ""}${r.eps.surprisePct != null ? ` (${pct(r.eps.surprisePct)})` : ""}${r.outcome ? `, ${OUTCOME[r.outcome]}` : ""}`);
  if (r.revenue) {
    const est = r.revenue.estimate;
    facts.push(`revenue ${big(r.revenue.actual)}${est != null ? ` vs ${big(est)} est${est !== 0 ? ` (${pct(((r.revenue.actual - est) / Math.abs(est)) * 100)})` : ""}` : ""}`);
  }
  if (r.tradedOn)
    facts.push(
      r.move
        ? `traded ${r.tradedOn}: gap ${pct(r.move.gapPct)}, close ${pct(r.move.closePct)}${r.move.volumeVsNormal != null ? `, volume ${r.move.volumeVsNormal}× normal` : ""}`
        : `traded ${r.tradedOn}: no bars for that day`,
    );
  return `${head}: ${facts.join(" · ")}`;
}

/**
 * The stock's reports. `bars` are the stock's daily bars (REPORT_SESSIONS of
 * them for eight report days), or null when they couldn't be read: the rows
 * then come with no move. Never throws: what couldn't be read is in `notes`.
 */
export async function loadReports(ticker: string, bars: readonly DailyBar[] | null, now: Date = new Date()): Promise<Reports> {
  const T = ticker.toUpperCase();
  const [calendar, history, filings] = await Promise.all([
    getCalendarForSymbol(T, now).catch(() => ({ next: null, latest: null, failed: true })),
    loadEarningsHistory(T, REPORTS).catch(() => null),
    loadResultsFilings(T),
  ]);
  const { next, latest } = calendar;
  const days = filings ? reportDays(filings, latest?.reportDate) : null;
  const eps = history?.history ?? [];

  const dayList = (days ?? []).slice(0, REPORTS);
  const epsOf = (q: (typeof eps)[number]) => ({
    actual: q.eps.actual,
    estimate: q.eps.estimate ?? null,
    surprisePct: q.eps.surprisePct != null ? Math.round(q.eps.surprisePct * 10) / 10 : null,
  });

  const quarterRow = (q: (typeof eps)[number]): ReportRow => ({
    reported: q.quarter,
    tradedOn: null,
    quarter: null,
    eps: epsOf(q),
    revenue: q.revenue.actual != null ? { actual: q.revenue.actual, estimate: null } : null,
    outcome: q.outcome,
    move: null,
  });
  let reports: ReportRow[];
  if (dayList.length > 0) {
    // Each day takes the newest unused EPS row whose period ended within a quarter of it.
    const used = new Set<number>();
    reports = dayList.map((d) => {
      const day = Date.parse(d.reportDate);
      const isLatest = latest != null && Math.abs(Date.parse(latest.reportDate) - day) <= DAY;
      // The calendar's latest report is that day's own; the history may not have it yet.
      const calendarEps = isLatest && latest.epsActual != null ? { actual: latest.epsActual, estimate: latest.epsEstimate ?? null, surprisePct: latest.surprisePct != null ? Math.round(latest.surprisePct * 10) / 10 : null } : null;
      const qi = eps.findIndex((q, i) => {
        if (used.has(i)) return false;
        if (calendarEps && Math.abs(q.eps.actual - calendarEps.actual) >= SAME_EPS) return false;
        const gap = Date.parse(q.periodEnd) - day;
        return gap >= -PERIOD_BEFORE && gap <= PERIOD_AFTER;
      });
      if (qi >= 0) used.add(qi);
      const q = qi >= 0 ? eps[qi] : null;
      const revenueActual = isLatest && latest.revenueActual ? latest.revenueActual : (q?.revenue.actual ?? null);
      return {
        reported: `${d.reportDate} ${HOUR_WORDS[d.hour]}`,
        tradedOn: d.tradedOn,
        // A period ending after its report is Finnhub's calendar quarter, not the company's: not said.
        quarter: q && q.periodEnd < d.reportDate ? q.quarter : null,
        eps: q ? epsOf(q) : calendarEps,
        outcome: q ? q.outcome : calendarEps ? outcomeFor(calendarEps.actual, calendarEps.estimate) : null,
        revenue: revenueActual != null ? { actual: revenueActual, estimate: isLatest ? (latest.revenueEstimate ?? null) : null } : null,
        move: bars ? reportMove([...bars], d.tradedOn) : null,
      };
    });
    // The quarters no report day took (EDGAR's index is shorter than the history) follow by the quarter they
    // ended, with no move: every EPS row is said, as the Writer's Earnings History said them before Dec 10.
    const rest = eps.filter((_, i) => !used.has(i));
    reports = [...reports, ...rest.slice(0, Math.max(0, REPORTS - reports.length)).map(quarterRow)];
  } else {
    // No report days: the EPS rows by the quarter they ended, with no move.
    reports = eps.slice(0, REPORTS).map(quarterRow);
  }

  const moved = reports.flatMap((r) => (r.move ? [Math.abs(r.move.closePct)] : []));
  const averageMovePct = moved.length ? Math.round((moved.reduce((a, b) => a + b, 0) / moved.length) * 10) / 10 : null;
  const nextReport = next
    ? { date: next.reportDate, when: next.hour === "bmo" ? "before the open" : next.hour === "amc" ? "after the close" : null, epsEstimate: next.epsEstimate, revenueEstimate: next.revenueEstimate }
    : null;

  const notes: string[] = [];
  if (days == null) notes.push("The report days couldn't be read from EDGAR: no report-day moves.");
  else if (dayList.length === 0) notes.push("EDGAR has no results 8-Ks for it (a foreign company reports on 6-K): no report-day moves.");
  else if (dayList.length < REPORTS) notes.push(`EDGAR's recent index holds ${dayList.length} results filings.`);
  if (!bars && dayList.length > 0) notes.push("The daily bars couldn't be read: no report-day moves.");
  if (history == null || history.errors.length) notes.push(`The earnings history was partial: ${history ? history.errors.join("; ") : "it couldn't be read"}.`);

  const failed = calendar.failed && !nextReport && !latest;
  // The Writer's line until Dec 10, word for word: a drift window is read off it (HPE 2026-09-15 was written as PEAD 13 days after the print).
  const lastLine = failed
    ? "Last report: unknown — the calendar call failed, so the day count since the report is not available."
    : latest
      ? (() => {
          const ago = -daysUntilReport(latest, now);
          return `Last report: ${latest.reportDate}, ${ago} day${ago === 1 ? "" : "s"} ago.`;
        })()
      : "Last report: none on the calendar in the last 100 days.";
  const nextLine = failed
    ? "The earnings calendar couldn't be read: the next report date is unknown."
    : nextReport
      ? `Next report ${nextReport.date}${nextReport.when ? ` ${nextReport.when}` : ""}${nextReport.epsEstimate != null ? `, EPS est ${usd(nextReport.epsEstimate)}` : ""}${nextReport.revenueEstimate ? `, revenue est ${big(nextReport.revenueEstimate)}` : ""}.`
      : latest
        ? "The next report date isn't announced."
        : "No report scheduled in the next two quarters.";
  // Counted plainly, over the last four reports (expert review 2.4).
  const last4 = eps.slice(0, 4);
  const count = (o: string) => last4.filter((q) => q.outcome === o).length;
  const countLine = last4.length
    ? `Last ${last4.length} report${last4.length === 1 ? "" : "s"}: ${count("BEAT")} beat${count("BEAT") === 1 ? "" : "s"}, ${count("INLINE")} in line, ${count("MISS")} miss${count("MISS") === 1 ? "" : "es"}.`
    : null;
  const moveLine = averageMovePct != null ? `On its last ${moved.length} report days it closed ${averageMovePct}% from the prior close on average, up or down.` : null;

  const quarterlyEps = eps.map((q) => q.eps.actual).filter((n) => Number.isFinite(n));
  return { nextReport, latest, reports, quarterlyEps, averageMovePct, lastLine, nextLine, countLine, moveLine, notes };
}
