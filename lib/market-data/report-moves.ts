/**
 * A stock's past report days and how it traded each one (expert review
 * 4.4-2, gap g-report-moves): what an earnings trader sizes a hold through a
 * report by, since the options market's implied move is on no plan we hold.
 *
 * Where each fact comes from:
 *   - the report days: the company's own 8-Ks carrying item 2.02 (results of
 *     operations) on SEC EDGAR, with the minute SEC accepted each, which says
 *     before the open, in the session or after the close. Finnhub's calendar
 *     on our plan gives the latest report's date only.
 *   - the move: Alpaca's daily bars, on the first session that traded the
 *     report (`reactionDay`): its gap at the open and its close against the
 *     prior close, and its volume against the 20 sessions before it.
 *
 * get_stock_data's reports (lib/agent/thesis-research/data/reports.ts) pair these with the EPS and revenue of each report.
 */

import { reactionDay } from "@/lib/agent/triggers/earnings";
import type { DailyBar } from "@/lib/market-data/price-structure";
import { loadCompanyList, loadRecentFilings } from "@/lib/market-data/sec-filings";

/** One results 8-K: when SEC accepted it. */
export interface ResultsFiling {
  /** ISO, with its offset (EDGAR's `acceptanceDateTime`). */
  acceptedAt: string;
}

export interface ReportDay {
  /** The day the company put its results out, YYYY-MM-DD (Eastern). */
  reportDate: string;
  /** Before the open, during the session, after the close: the calendar's words. */
  hour: "bmo" | "dmh" | "amc";
  /** The first session that traded the report. */
  tradedOn: string;
}

/**
 * Two results filings closer than this are one quarter's. The one on the
 * calendar's report date is the report; with no such date, the later (CRWD,
 * May 7 and Jun 3 2025: the earlier is a preliminary filed with a
 * restructuring, the later the quarter's report).
 */
const SAME_QUARTER_DAYS = 45;

function eastern(iso: string): { day: string; minutes: number } {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { day: `${v("year")}-${v("month")}-${v("day")}`, minutes: Number(v("hour")) * 60 + Number(v("minute")) };
}

/**
 * The report days, newest first: one per quarter. Of two filings within
 * SAME_QUARTER_DAYS, the one within a day of `reportedOn` (the calendar's
 * latest report date) when there is one, else the later.
 */
export function reportDays(filings: readonly ResultsFiling[], reportedOn?: string | null): ReportDay[] {
  const days = filings
    .map((f) => {
      const { day, minutes } = eastern(f.acceptedAt);
      const hour: ReportDay["hour"] = minutes < 9 * 60 + 30 ? "bmo" : minutes >= 16 * 60 ? "amc" : "dmh";
      return { reportDate: day, hour, tradedOn: reactionDay({ reportDate: day, hour }) };
    })
    .sort((a, b) => b.reportDate.localeCompare(a.reportDate));
  const onCalendar = (d: { reportDate: string }) => reportedOn != null && Math.abs(Date.parse(d.reportDate) - Date.parse(reportedOn)) <= 86_400_000;
  const out: ReportDay[] = [];
  for (const d of days) {
    const newer = out.at(-1);
    if (newer && (Date.parse(newer.reportDate) - Date.parse(d.reportDate)) / 86_400_000 < SAME_QUARTER_DAYS) {
      if (onCalendar(d) && !onCalendar(newer)) out[out.length - 1] = d;
      continue;
    }
    out.push(d);
  }
  return out;
}

export interface ReportMove {
  /** The open against the prior close, %. */
  gapPct: number;
  /** The close against the prior close, %. */
  closePct: number;
  /** The day's volume against the 20 sessions before it, ×; null with fewer than 20. */
  volumeVsNormal: number | null;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** How the stock traded the session that took the report; null when the bars don't hold that day and the one before. */
export function reportMove(bars: readonly DailyBar[], tradedOn: string): ReportMove | null {
  const i = bars.findIndex((b) => b.date === tradedOn);
  if (i < 1) return null;
  const prev = bars[i - 1].close;
  if (!(prev > 0)) return null;
  const before = bars.slice(Math.max(0, i - 20), i).map((b) => b.volume);
  const avg = before.length === 20 ? before.reduce((a, b) => a + b, 0) / 20 : null;
  return {
    gapPct: r1(((bars[i].open - prev) / prev) * 100),
    closePct: r1(((bars[i].close - prev) / prev) * 100),
    volumeVsNormal: avg && avg > 0 ? r1(bars[i].volume / avg) : null,
  };
}

/** The 8-Ks in EDGAR's recent index that carry item 2.02 (its items column reads "2.02,9.01"). */
export function resultsFilings(recent: { form?: string[]; items?: string[]; acceptanceDateTime?: string[] }): ResultsFiling[] {
  const forms = recent.form ?? [];
  const filings: ResultsFiling[] = [];
  for (let i = 0; i < forms.length; i++) {
    const items = (recent.items?.[i] ?? "").split(",").map((x) => x.trim());
    const at = recent.acceptanceDateTime?.[i];
    if (forms[i] === "8-K" && items.includes("2.02") && at) filings.push({ acceptedAt: at });
  }
  return filings;
}

/**
 * The company's results 8-Ks from EDGAR, as `reportDays` takes them. Null
 * when EDGAR couldn't be read (said as such, never "no reports"). EDGAR's
 * recent index covers at least a year; a heavy filer's older reports may be
 * past it, and fewer days come back.
 */
export async function loadResultsFilings(ticker: string): Promise<ResultsFiling[] | null> {
  try {
    const company = (await loadCompanyList())?.byTicker.get(ticker.toUpperCase());
    if (!company) return null;
    return resultsFilings(await loadRecentFilings(company.cik));
  } catch (err) {
    console.warn(`[report-moves] ${ticker}: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}
