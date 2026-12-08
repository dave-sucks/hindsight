/**
 * One stock's row in the evening screen table: about 35 numbers on its chart
 * and its last report, as of tonight's close. Pure; the store is
 * screen-table.ts. Review 5.9-1.
 *
 * Every number comes from the code the triggers read, never a copy:
 *   - the levels (averages, their direction, highs, strength, base, higher
 *     low, the trend word) from computePriceStructure on the whole year,
 *     which is what tomorrow's 6:30 snapshot holds;
 *   - the day's numbers (volume against normal, the gap, the move on the day,
 *     the 5- and 20-day moves, RSI) the way the 4:20 close pass reads them:
 *     yesterday's snapshot (toIndicatorSnapshot) and today's bar as the price.
 * A screen and a trigger read the same numbers.
 */

import {
  computePriceStructure,
  M12,
  relativeReturnOver,
  reportDayOf,
  sma,
  type DailyBar,
} from "@/lib/market-data/price-structure";
import { liveRsi, movePctOverSessions, toIndicatorSnapshot, volumeRatio } from "@/lib/market-data/indicator-snapshot";
import { surprisePct } from "@/lib/agent/triggers/earnings";

/** A stored report: the calendar's row. */
export interface ReportRow {
  reportDate: string;
  hour: string | null;
  epsActual: number | null;
  epsEstimate: number | null;
  revenueActual: number | null;
  revenueEstimate: number | null;
}

export interface ScreenRowValues {
  /** The session the row covers (YYYY-MM-DD). */
  asOf: string;
  close: number;
  /** The day: move on the day, the gap at the open, volume against normal, dollars traded, the move against its usual range. */
  changePct: number | null;
  gapPct: number | null;
  volumeRatio: number | null;
  dollarVolume50: number | null;
  adrPct: number | null;
  moveVsAdr: number | null;
  move5dPct: number | null;
  move20dPct: number | null;
  /** Price against each average, percent (positive = above). */
  vsSma10: number | null;
  vsSma21: number | null;
  vsSma50: number | null;
  vsSma150: number | null;
  vsSma200: number | null;
  sma50Rising: boolean | null;
  sma200Rising: boolean | null;
  /** The chart's trend word (UPTREND, PULLBACK_IN_UPTREND, BASING, DOWNTREND, BROKEN) and how many of the trend template's 8 checks pass. */
  trend: string | null;
  trendTemplatePassed: number | null;
  /** Its return minus the S&P's, percentage points. */
  strength1M: number | null;
  strength3M: number | null;
  strength6M: number | null;
  strength12M: number | null;
  /** Percent below the 52-week high (0 = at it) and sessions since that high was set. */
  pctFromHigh52: number | null;
  daysSinceHigh: number | null;
  /** Pullback depth: percent below the 20-day high. */
  pctFromHigh20: number | null;
  baseDays: number | null;
  baseDepthPct: number | null;
  /** The higher low's height above the 60-day flush low, percent, as the higher-low trigger reads it; null with none standing. */
  higherLowPct: number | null;
  rsi14: number | null;
  /** The last report with results, and the session that traded it. */
  lastReportDate: string | null;
  epsSurprisePct: number | null;
  revenueSurprisePct: number | null;
  reportDayMovePct: number | null;
  reportDayVolumeRatio: number | null;
  /** That session's move minus the S&P's the same day, percentage points. */
  reportDayVsSpPct: number | null;
  /** The market's reaction to the report: that session's move against the S&P times its volume against normal (+10 points on 2× volume = 20). */
  reportReaction: number | null;
  reportSessionsAgo: number | null;
  nextReportDate: string | null;
}

const r = (n: number | null | undefined, places = 2): number | null =>
  n == null || !Number.isFinite(n) ? null : Math.round(n * 10 ** places) / 10 ** places;

const vs = (price: number, line: number | null): number | null => (line != null && line > 0 ? r(((price - line) / line) * 100) : null);

/** Sessions since the bar that set the 52-week high (0 = today set it). */
export function sessionsSinceHigh(bars: DailyBar[], window = M12): number | null {
  const year = bars.slice(-window);
  if (year.length === 0) return null;
  let at = 0;
  for (let i = 1; i < year.length; i++) if (year[i].high >= year[at].high) at = i;
  return year.length - 1 - at;
}

/**
 * The row for one stock from its stored year (oldest first, ending tonight),
 * the S&P's (SPY's) year, and its stored reports. Null when there are too few
 * bars for a chart (computePriceStructure's MIN_BARS) or no prior session.
 */
export function screenRow(bars: DailyBar[], spyBars: DailyBar[], reports: ReportRow[], today: string): ScreenRowValues | null {
  if (bars.length < 2) return null;
  const structure = computePriceStructure({ bars, spyBars });
  if (!structure) return null;
  const prevBars = bars.slice(0, -1);
  const prevStructure = computePriceStructure({ bars: prevBars, spyBars: spyBars.filter((b) => b.date < bars[bars.length - 1].date) });
  const prev = prevStructure ? toIndicatorSnapshot(prevStructure, prevBars) : null;

  const day = bars[bars.length - 1];
  const prevClose = prevBars[prevBars.length - 1].close;
  const close = day.close;
  const closes = bars.map((b) => b.close);
  const changePct = prevClose > 0 ? ((close - prevClose) / prevClose) * 100 : null;
  const adr = structure.adr20Pct;

  const done = reports.filter((x) => x.epsActual != null && x.reportDate <= today).sort((a, b) => b.reportDate.localeCompare(a.reportDate));
  const last = done[0] ?? null;
  const next = reports.filter((x) => x.reportDate > today || (x.reportDate === today && x.epsActual == null)).sort((a, b) => a.reportDate.localeCompare(b.reportDate))[0] ?? null;
  const reportDay = last ? reportDayOf(bars, { date: last.reportDate, hour: last.hour }, spyBars, bars.length) : null;
  const reportDayVsSp = reportDay && reportDay.spyPct != null ? r(reportDay.pct - reportDay.spyPct) : null;

  const flush = structure.flush;
  const hl = flush?.higherLow;
  const higherLowPct = flush && hl && flush.low.price > 0 && close >= hl.price ? r(((hl.price - flush.low.price) / flush.low.price) * 100) : null;

  return {
    asOf: structure.asOf,
    close,
    changePct: r(changePct),
    gapPct: prevClose > 0 ? r(((day.open - prevClose) / prevClose) * 100) : null,
    volumeRatio: prev ? r(volumeRatio(prev, day.volume, undefined)) : null,
    dollarVolume50: r(structure.volume.avgDollarVolume50, 0),
    adrPct: r(adr),
    moveVsAdr: changePct != null && adr != null && adr > 0 ? r(changePct / adr) : null,
    move5dPct: prev ? r(movePctOverSessions(prev, close, 5)) : null,
    move20dPct: prev ? r(movePctOverSessions(prev, close, 20)) : null,
    vsSma10: vs(close, sma(closes, 10)),
    vsSma21: vs(close, sma(closes, 21)),
    vsSma50: vs(close, structure.sma.d50?.value ?? null),
    vsSma150: vs(close, structure.sma.d150?.value ?? null),
    vsSma200: vs(close, structure.sma.d200?.value ?? null),
    sma50Rising: structure.sma.d50 ? structure.sma.d50.slope === "RISING" : null,
    sma200Rising: structure.sma.d200 ? structure.sma.d200.slope === "RISING" : null,
    trend: structure.verdict,
    trendTemplatePassed: structure.trendTemplate?.passed ?? null,
    strength1M: structure.relativeStrength.vsSpy?.m1 ?? null,
    strength3M: structure.relativeStrength.vsSpy?.m3 ?? null,
    strength6M: structure.relativeStrength.vsSpy?.m6 ?? null,
    strength12M: relativeReturnOver(bars, spyBars, M12),
    pctFromHigh52: r(structure.range.pctBelow52wHigh),
    daysSinceHigh: sessionsSinceHigh(bars),
    pctFromHigh20: structure.range.high20 > 0 ? r(((structure.range.high20 - close) / structure.range.high20) * 100) : null,
    baseDays: structure.base?.lengthBars ?? null,
    baseDepthPct: r(structure.base?.depthPct),
    higherLowPct,
    rsi14: prev ? r(liveRsi(prev, close, 14), 1) : null,
    lastReportDate: last?.reportDate ?? null,
    epsSurprisePct: last && last.epsActual != null ? r(surprisePct(last.epsActual, last.epsEstimate), 1) : null,
    revenueSurprisePct: last && last.revenueActual != null ? r(surprisePct(last.revenueActual, last.revenueEstimate), 1) : null,
    reportDayMovePct: reportDay?.pct ?? null,
    reportDayVolumeRatio: reportDay?.volumeRatio ?? null,
    reportDayVsSpPct: reportDayVsSp,
    reportReaction: reportDayVsSp != null && reportDay?.volumeRatio != null ? r(reportDayVsSp * reportDay.volumeRatio, 1) : null,
    reportSessionsAgo: reportDay?.sessionsAgo ?? null,
    nextReportDate: next?.reportDate ?? null,
  };
}

/**
 * Each stock's strength rank across the table, 1–99 (99 = strongest), on a
 * score weighted toward the last 3 months as IBD's RS rating is: twice the
 * 3-month strength plus the 6- and 12-month. A stock without a 3-month
 * number has no rank; a missing 6- or 12-month counts as its 3-month.
 */
export function strengthRanks(rows: { ticker: string; strength3M: number | null; strength6M: number | null; strength12M: number | null }[]): Map<string, number> {
  const scored = rows
    .filter((x) => x.strength3M != null)
    .map((x) => ({ ticker: x.ticker, score: 2 * x.strength3M! + (x.strength6M ?? x.strength3M!) + (x.strength12M ?? x.strength3M!) }))
    .sort((a, b) => a.score - b.score);
  const out = new Map<string, number>();
  const n = scored.length;
  scored.forEach((x, i) => out.set(x.ticker, n === 1 ? 99 : Math.max(1, Math.min(99, Math.round(1 + (98 * i) / (n - 1))))));
  return out;
}
