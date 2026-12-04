/**
 * get_earnings_data — a stock's reports: the last eight, each with EPS
 * against the estimate, revenue, and how the stock traded the report day,
 * then the next report (expert review 4.4-2, gap g-report-moves).
 *
 * Four reads, one each:
 *   - the next and latest report: the symbol's earnings calendar
 *     (lib/market-data/earnings-calendar, `getCalendarForSymbol`), which also
 *     carries the latest's and the next's revenue estimate;
 *   - EPS against the estimate and the filed revenue: the Writer's earnings
 *     history (lib/agent/thesis-research/data/earnings-history.ts). Finnhub's
 *     plan gives the last four reports' EPS;
 *   - the report days: the company's results 8-Ks on EDGAR
 *     (lib/market-data/report-moves.ts);
 *   - the move: two years of Alpaca's daily bars.
 * Each report day takes the EPS row whose period ended within a quarter of
 * it (the newest one that did, each row once), and the calendar's latest
 * report fills the newest day when the history hasn't caught up. Two results
 * filings in one quarter: the one on the calendar's report date is the day. With no
 * report days (a foreign filer reports on 6-K, or EDGAR can't be read) the
 * EPS rows still come, with no move.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { getCalendarForSymbol } from "@/lib/market-data/earnings-calendar";
import { loadEarningsHistory } from "@/lib/agent/thesis-research/data/earnings-history";
import { loadResultsFilings, reportDays, reportMove, type ReportDay, type ReportMove } from "@/lib/market-data/report-moves";
import { getDailyBars } from "@/lib/alpaca";

/** Reports shown. */
const REPORTS = 8;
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
/** Sessions of bars: eight quarters and the 20 sessions before the oldest. */
const SESSIONS = 540;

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
  move: ReportMove | null;
}

/** One report in a line: "Nov 23 before the open (quarter ended …): EPS $0.34 vs $0.32 est (+7.1%) · revenue $1.58B vs $1.56B est · traded Nov 23: gap +4.1%, close +2.0%, volume 2.8× normal". */
export function reportLine(r: ReportRow): string {
  const parts = [`${r.reported}${r.quarter ? ` (${r.quarter})` : ""}`];
  const facts: string[] = [];
  if (r.eps) facts.push(`EPS ${usd(r.eps.actual)}${r.eps.estimate != null ? ` vs ${usd(r.eps.estimate)} est` : ""}${r.eps.surprisePct != null ? ` (${pct(r.eps.surprisePct)})` : ""}`);
  if (r.revenue) facts.push(`revenue ${big(r.revenue.actual)}${r.revenue.estimate != null ? ` vs ${big(r.revenue.estimate)} est` : ""}`);
  if (r.tradedOn)
    facts.push(
      r.move
        ? `traded ${r.tradedOn}: gap ${pct(r.move.gapPct)}, close ${pct(r.move.closePct)}${r.move.volumeVsNormal != null ? `, volume ${r.move.volumeVsNormal}× normal` : ""}`
        : `traded ${r.tradedOn}: no bars for that day`,
    );
  return `${parts[0]}: ${facts.join(" · ")}`;
}

export const getEarningsData = defineTool({
  description:
    "A stock's reports: the last eight, each with EPS against the estimate, revenue, and how the stock traded the report (the gap at the open, the close and the volume against normal, on the first session that traded it), then the next report's date and estimate. " +
    "Use it before a report, to size a hold through it by how far the stock has moved on past ones, and after one, to read the reaction against its history. " +
    "EPS estimates cover the last four reports; a revenue estimate only the latest and the next (the earnings calendar's): older revenue estimates and options-implied moves are on no plan we hold.",
  schema: z.object({
    ticker: z.string().describe("Stock ticker symbol, e.g. AAPL"),
  }),
  ui: "tool-ui" as const,
  groupId: "Researching",
  // The rows once: the screen's display lines repeat them.
  forModel: (result) => {
    if (!result.ok || !result.data || typeof result.data !== "object") return result;
    const { items: _items, ...rest } = result.data as Record<string, unknown>;
    void _items;
    return { ...result, data: rest };
  },

  progressLabel: (args) => `Pulling $${args.ticker.toUpperCase()} earnings`,

  execute: async ({ ticker }, ctx) => {
    const T = ticker.toUpperCase();
    const [calendar, history, filings, bars] = await Promise.all([
      getCalendarForSymbol(T),
      loadEarningsHistory(T, REPORTS).catch(() => null),
      loadResultsFilings(T),
      getDailyBars(T, SESSIONS, ctx.alpacaCreds).catch(() => null),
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
          revenue: revenueActual != null ? { actual: revenueActual, estimate: isLatest ? (latest.revenueEstimate ?? null) : null } : null,
          move: bars ? reportMove(bars.bars, d.tradedOn) : null,
        };
      });
    } else {
      // No report days: the EPS rows by the quarter they ended, with no move.
      reports = eps.slice(0, REPORTS).map((q) => ({
        reported: q.quarter,
        tradedOn: null,
        quarter: null,
        eps: epsOf(q),
        revenue: q.revenue.actual != null ? { actual: q.revenue.actual, estimate: null } : null,
        move: null,
      }));
    }

    const moved = reports.flatMap((r) => (r.move ? [Math.abs(r.move.closePct)] : []));
    const averageMove = moved.length ? Math.round((moved.reduce((a, b) => a + b, 0) / moved.length) * 10) / 10 : null;
    const nextReport = next
      ? { date: next.reportDate, when: next.hour === "bmo" ? "before the open" : next.hour === "amc" ? "after the close" : null, epsEstimate: next.epsEstimate, revenueEstimate: next.revenueEstimate }
      : null;

    const notes: string[] = [];
    if (days == null) notes.push("The report days couldn't be read from EDGAR: no report-day moves.");
    else if (dayList.length === 0) notes.push("EDGAR has no results 8-Ks for it (a foreign company reports on 6-K): no report-day moves.");
    else if (dayList.length < REPORTS) notes.push(`EDGAR's recent index holds ${dayList.length} results filings.`);
    if (!bars && dayList.length > 0) notes.push("The daily bars couldn't be read: no report-day moves.");
    if (history == null || history.errors.length) notes.push(`The earnings history was partial: ${history ? history.errors.join("; ") : "it couldn't be read"}.`);

    const nextLine = calendar.failed && !nextReport && !latest
      ? "The earnings calendar couldn't be read: the next report date is unknown."
      : nextReport
      ? `Next report ${nextReport.date}${nextReport.when ? ` ${nextReport.when}` : ""}${nextReport.epsEstimate != null ? `, EPS est ${usd(nextReport.epsEstimate)}` : ""}${nextReport.revenueEstimate ? `, revenue est ${big(nextReport.revenueEstimate)}` : ""}.`
      : latest
        ? `Last reported ${latest.reportDate}; the next date isn't announced.`
        : "No report scheduled in the next two quarters.";
    const moveLine = averageMove != null ? `On its last ${moved.length} report days it closed ${averageMove}% from the prior close on average, up or down.` : null;

    return {
      summary: [`$${T}:`, nextLine, moveLine, ...notes].filter(Boolean).join(" "),
      data: {
        nextReport,
        reports,
        averageMovePct: averageMove,
        ...(notes.length ? { notes } : {}),
        items: [
          { kind: "ticker" as const, ticker: T, tag: "Earnings", text: [nextLine, moveLine].filter(Boolean).join(" ") },
          ...reports.map((r) => ({ kind: "generic" as const, text: reportLine(r) })),
          ...notes.map((text) => ({ kind: "generic" as const, text })),
        ],
      },
      sources: [
        { provider: "Finnhub", title: `${T} Earnings Calendar`, url: "https://finnhub.io/docs/api/earnings-calendar" },
        { provider: "Finnhub", title: `${T} Earnings History`, url: "https://finnhub.io/docs/api/company-earnings" },
        { provider: "SEC EDGAR", title: `${T} results filings (8-K item 2.02)`, url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${T}&type=8-K` },
        { provider: "Alpaca", title: `${T} daily bars`, url: "https://alpaca.markets/docs/api-references/market-data-api/stock-pricing-data/historical/" },
      ],
    };
  },
});
