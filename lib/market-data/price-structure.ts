/**
 * price-structure.ts — the chart, computed once, read by every agent.
 *
 * Pure functions over a year of daily bars (plus SPY and the sector ETF's
 * bars for relative strength). No I/O, no clock: the caller fetches the bars
 * and passes the live price; everything here is arithmetic, so every number
 * is unit-testable on synthetic bars.
 *
 * Why this exists (DAV-243, docs/plans/AGENT_REBUILD.md §1.3): the thesis
 * writer used to price a whole plan off six numbers over 90 days of bars —
 * no 200-day, no ATR, no swing points, no base, no relative strength. A
 * writer asked to "anchor the stop to structure" had no structure to anchor
 * to. The setups in docs/plans/TRADING_PLAYBOOK.md Part D each name the
 * numbers they need; this module is where those numbers come from.
 *
 * Bars are COMPLETED sessions. The caller drops today's partial bar while
 * the market is open and passes the live quote as `price`, so levels come
 * from finished days and distances are measured from the tape.
 */
import { detectContraction, detectCup, type DeepBase } from "./deep-bases";

export interface DailyBar {
  /** YYYY-MM-DD, the session date. */
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Slope = "RISING" | "FALLING" | "FLAT";

export type TrendVerdict =
  | "UPTREND"
  | "PULLBACK_IN_UPTREND"
  | "BASING"
  | "DOWNTREND"
  | "BROKEN";

export interface MovingAverage {
  value: number;
  /** Direction over the last SLOPE_LOOKBACK bars. */
  slope: Slope;
  /** Live price vs the average, percent. */
  pctFromPrice: number;
}

export interface SwingPoint {
  price: number;
  date: string;
}

/**
 * The flush low: the lowest low of the last FLUSH_LOOKBACK sessions. The higher low: the
 * newest confirmed swing low after it (SWING_LOOKAROUND sessions each side) that no low
 * since has gone under. A dip that stops above the flush is how a stock shows the sellers
 * are running out (Minervini's higher low, O'Neil's undercut-and-rally read the other way).
 * A low under the flush makes it the new flush, and the higher low is gone until another forms.
 */
export interface Flush {
  low: SwingPoint;
  higherLow: SwingPoint | null;
}

export interface Base {
  /** The base's high — the pivot a breakout clears. */
  pivot: number;
  low: number;
  /** (pivot − low) ÷ pivot, percent. */
  depthPct: number;
  lengthBars: number;
  startDate: string;
  endDate: string;
  /** Range of the base's final LAST_CONTRACTION_BARS sessions, percent of their high. */
  lastContractionPct: number;
  /** Live price above the pivot — the base has been broken out of. */
  brokenOut: boolean;
}

export interface Gap {
  date: string;
  direction: "UP" | "DOWN";
  /** Open vs the prior close, percent (signed). */
  pct: number;
  /** Gap-day volume ÷ the 20 sessions before it. */
  volumeRatio: number | null;
  low: number;
  mid: number;
  high: number;
}

/**
 * The report day: the first session that traded a report (the report's own
 * date when it came before the open, the next session when it came after the
 * close), once that session has closed. The drift playbook's buy line, floor
 * and watch end are its numbers (expert review 1.6), whether or not it opened
 * with a gap.
 */
export interface ReportDay {
  /** The report's own date, as the earnings calendar has it. */
  reportDate: string;
  /** "bmo" before the open, "amc" after the close; null when the calendar doesn't say. */
  hour: "bmo" | "amc" | null;
  /** The session that traded it. */
  date: string;
  /** Its close against the close before, percent. */
  pct: number;
  /** Its open against the close before, percent. */
  openPct: number;
  /** The S&P's close-to-close that day, percent; null without the S&P's bars. */
  spyPct: number | null;
  /** Its volume ÷ the 20 sessions before it. */
  volumeRatio: number | null;
  low: number;
  mid: number;
  high: number;
  /** Completed sessions since it (0 = it is the last bar). */
  sessionsAgo: number;
}

export interface RelativeReturns {
  /** Stock return minus benchmark return, percentage points. */
  m1: number | null;
  m3: number | null;
  m6: number | null;
}

export interface TrendTemplate {
  passed: number;
  of: number;
  pass: boolean;
  /** The criteria that failed, by name — the ones that passed go unsaid. */
  failing: string[];
}

export interface PriceStructure {
  /** Date of the last completed bar. */
  asOf: string;
  bars: number;
  /** Live price when given, else the last close. */
  price: number;
  /**
   * False when no live price was given, so `price` IS `lastClose` and every
   * distance below is measured from yesterday. Said out loud because a
   * failed quote used to come back as a confident `price` (CEG 2026-09-14:
   * a 429 left $284.75 in this field while CEG traded $265; DAV-265).
   */
  priceIsLive: boolean;
  lastClose: number;
  sma: {
    d20: MovingAverage | null;
    d50: MovingAverage | null;
    d150: MovingAverage | null;
    d200: MovingAverage | null;
  };
  rsi14: number | null;
  atr14: { dollars: number; pct: number } | null;
  /** Average daily range over 20 sessions, percent (high ÷ low − 1). */
  adr20Pct: number | null;
  range: {
    high20: number;
    low20: number;
    high52w: number;
    low52w: number;
    pctBelow52wHigh: number;
    pctAbove52wLow: number;
  };
  swings: { lastHigh: SwingPoint | null; lastLow: SwingPoint | null };
  /**
   * The flush low and the higher low after it (expert review 1.15, g-group-turn-measure): how a
   * corrected stock shows the selling is done. Absent on a chart built before it was kept.
   */
  flush?: Flush | null;
  base: Base | null;
  /**
   * The deeper bases the flat Base line can't see (gap g-chart-bases, lib/market-data/deep-bases.ts):
   * a cup with handle and a contraction, each with its pivot (the buy line) and its low (the floor).
   * No playbook reads them yet. Absent on a chart built before they were kept.
   */
  cup?: DeepBase | null;
  contraction?: DeepBase | null;
  volume: {
    /** Last session's volume ÷ the 20 before it. */
    lastVsAvg20: number | null;
    avg20: number | null;
    /** 50-session average of close × volume, dollars. */
    avgDollarVolume50: number | null;
    /** Σ volume on up-close days ÷ Σ volume on down-close days, last 20 sessions. */
    upDownRatio20: number | null;
  };
  /** Gaps ≥ GAP_MIN_PCT in the last GAP_LOOKBACK sessions, newest first. */
  gaps: Gap[];
  /**
   * The gap up the stock's own lines were priced from (`gapOfTheLines`), read only with the stock's lines
   * (`PriceStructureInput.lines`): a holding's gap lines come from the gap its buy was made on, not the newest.
   * Null when its lines name none and no gap was on the chart when they were written.
   */
  linesGap?: Gap | null;
  /** The last report's session, when it closed inside the last REPORT_DAY_LOOKBACK sessions; null when none or no report was given. */
  reportDay?: ReportDay | null;
  relativeStrength: {
    vsSpy: RelativeReturns | null;
    /** The stock against its own group's fund (its industry's, else its sector's), and the fund's own 3 months against SPY: how strong the stock's group is (expert review gap g-group-strength, 1.14-9). */
    vsSector: (RelativeReturns & { etf: string; of?: string | null; etfVsSpy3M?: number | null }) | null;
  };
  trendTemplate: TrendTemplate | null;
  verdict: TrendVerdict | null;
}

// ── Constants (documented, not settings) ─────────────────────────────────

/** Bars over which an average's slope is read (≈ one month). */
export const SLOPE_LOOKBACK = 20;
/** A slope under this percent over SLOPE_LOOKBACK bars is FLAT. */
export const FLAT_SLOPE_PCT = 0.5;
/** A swing high/low needs this many bars on EACH side that don't exceed it. */
export const SWING_LOOKAROUND = 5;
/** The flush low is the lowest low of this many sessions (about three months). */
export const FLUSH_LOOKBACK = 60;
/** A base is a consolidation whose high-to-low range is at most this... */
export const BASE_MAX_DEPTH_PCT = 15;
/** ...held for at least this many sessions. */
export const BASE_MIN_BARS = 20;
/**
 * A base's first-to-last close may drift at most this share of its range
 * (sideways, not a climb). At 1/2, MSFT's 2026-08 base swallowed the last
 * day of its earnings run (07-31, low $449) and read 13% deep; at 1/3 it
 * starts 08-03 — $475 to $518, 8% — which is the base on the chart.
 */
export const BASE_MAX_DRIFT_SHARE = 1 / 3;
/** A base may have ended this many sessions ago and still count (a fresh breakout). */
export const BASE_RECENT_END_BARS = 5;
/** The final stretch of a base whose tightness is reported (VCP read). */
export const LAST_CONTRACTION_BARS = 10;
export const GAP_MIN_PCT = 3;
export const GAP_LOOKBACK = 10;
/** A report day older than this many sessions is no longer on the chart (the drift buys on days 1–3). */
export const REPORT_DAY_LOOKBACK = 10;
/** Sessions per month for return windows. */
export const M1 = 21;
export const M3 = 63;
export const M6 = 126;
export const M12 = 252;

// ── Small helpers ─────────────────────────────────────────────────────────

const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;
const pctChange = (from: number, to: number) => ((to - from) / from) * 100;

export function sma(values: number[], period: number, endExclusive = values.length): number | null {
  if (endExclusive < period || period <= 0) return null;
  let sum = 0;
  for (let i = endExclusive - period; i < endExclusive; i++) sum += values[i];
  return sum / period;
}

/** Wilder RSI. */
export function rsi(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + (diff > 0 ? diff : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;
  }
  if (avgLoss === 0) return 100;
  return round1(100 - 100 / (1 + avgGain / avgLoss));
}

/** Wilder ATR over true range. */
export function atr(bars: DailyBar[], period = 14): number | null {
  if (bars.length < period + 1) return null;
  const tr: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    const pc = bars[i - 1].close;
    tr.push(Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc)));
  }
  let a = tr.slice(0, period).reduce((s, x) => s + x, 0) / period;
  for (let i = period; i < tr.length; i++) a = (a * (period - 1) + tr[i]) / period;
  return a;
}

export function adrPct(bars: DailyBar[], period = 20): number | null {
  if (bars.length < period) return null;
  const tail = bars.slice(-period);
  return (tail.reduce((s, b) => s + (b.low > 0 ? b.high / b.low - 1 : 0), 0) / period) * 100;
}

/** Where the last leg began: the lowest low of the last 3 months (63 sessions). Null with fewer. */
export function low3m(bars: DailyBar[]): number | null {
  return bars.length < M3 ? null : Math.min(...bars.slice(-M3).map((b) => b.low));
}

/**
 * The pause: sessions since the 20-day high (1 = the last session set it) and how far the
 * lowest low since then sits under it, as a % (the high over that low).
 */
export function flagPause(bars: DailyBar[]): { sessionsOff: number; depthPct: number } | null {
  if (bars.length < 20) return null;
  const last20 = bars.slice(-20);
  let k = 0;
  for (let j = 1; j < last20.length; j++) if (last20[j].high > last20[k].high) k = j;
  const low = Math.min(...last20.slice(k).map((b) => b.low));
  return { sessionsOff: last20.length - k, depthPct: (last20[k].high / low - 1) * 100 };
}

function movingAverage(closes: number[], period: number, price: number): MovingAverage | null {
  const now = sma(closes, period);
  if (now == null) return null;
  const then = sma(closes, period, closes.length - SLOPE_LOOKBACK);
  let slope: Slope = "FLAT";
  if (then != null) {
    const move = pctChange(then, now);
    slope = move > FLAT_SLOPE_PCT ? "RISING" : move < -FLAT_SLOPE_PCT ? "FALLING" : "FLAT";
  }
  return { value: round2(now), slope, pctFromPrice: round2(pctChange(now, price)) };
}

/**
 * The most recent swing high and swing low: a bar whose high (low) is
 * strictly beyond the SWING_LOOKAROUND bars before it and not exceeded by
 * the SWING_LOOKAROUND bars after it (strict on the left so a flat stretch
 * isn't a row of swings; a later equal high is allowed). The newest
 * SWING_LOOKAROUND bars can't qualify yet — a swing is only known once the
 * bars after it have printed.
 */
export function lastSwings(
  bars: DailyBar[],
  k = SWING_LOOKAROUND,
): { lastHigh: SwingPoint | null; lastLow: SwingPoint | null } {
  let lastHigh: SwingPoint | null = null;
  let lastLow: SwingPoint | null = null;
  for (let i = bars.length - 1 - k; i >= k && (!lastHigh || !lastLow); i--) {
    let isHigh = !lastHigh;
    let isLow = !lastLow;
    for (let j = i - k; j <= i + k && (isHigh || isLow); j++) {
      if (j === i) continue;
      if (j < i ? bars[j].high >= bars[i].high : bars[j].high > bars[i].high) isHigh = false;
      if (j < i ? bars[j].low <= bars[i].low : bars[j].low < bars[i].low) isLow = false;
    }
    if (isHigh) lastHigh = { price: bars[i].high, date: bars[i].date };
    if (isLow) lastLow = { price: bars[i].low, date: bars[i].date };
  }
  return { lastHigh, lastLow };
}

/**
 * The flush low of the last `lookback` sessions and the higher low after it (`Flush`).
 * On a tie the newer low is the flush: a second touch of the same low is a double bottom,
 * not a higher low. Null with no bars.
 */
export function flushAndHigherLow(bars: DailyBar[], lookback = FLUSH_LOOKBACK, k = SWING_LOOKAROUND): Flush | null {
  if (!bars.length) return null;
  const start = Math.max(0, bars.length - lookback);
  let f = start;
  for (let i = start; i < bars.length; i++) if (bars[i].low <= bars[f].low) f = i;
  // Walking back from the newest bar that can be confirmed, the lowest low seen after each candidate.
  let lowAfter = Infinity;
  for (let j = bars.length - 1; j > bars.length - 1 - k && j > f; j--) lowAfter = Math.min(lowAfter, bars[j].low);
  let higherLow: SwingPoint | null = null;
  for (let i = bars.length - 1 - k; i > f + k; i--) {
    const low = bars[i].low;
    let swing = lowAfter >= low;
    for (let j = i - k; j < i && swing; j++) if (bars[j].low <= low) swing = false;
    if (swing) {
      higherLow = { price: low, date: bars[i].date };
      break;
    }
    lowAfter = Math.min(lowAfter, low);
  }
  return { low: { price: bars[f].low, date: bars[f].date }, higherLow };
}

/**
 * The longest consolidation ending at the last bar or within
 * BASE_RECENT_END_BARS of it (so a base broken out of this week still reads
 * as the base, pivot intact). A consolidation is at least BASE_MIN_BARS
 * sessions whose high-to-low range is at most BASE_MAX_DEPTH_PCT AND that
 * went sideways: first-to-last close moved no more than
 * BASE_MAX_DRIFT_SHARE of the range. Without the drift test a steady
 * 10%-a-month climb reads as a base.
 */
export function detectBase(bars: DailyBar[], price: number): Base | null {
  let best: { start: number; end: number; hi: number; lo: number } | null = null;
  const last = bars.length - 1;
  for (let end = last; end >= Math.max(0, last - BASE_RECENT_END_BARS); end--) {
    let hi = bars[end].high;
    let lo = bars[end].low;
    for (let i = end - 1; i >= 0; i--) {
      const nhi = Math.max(hi, bars[i].high);
      const nlo = Math.min(lo, bars[i].low);
      if (((nhi - nlo) / nhi) * 100 > BASE_MAX_DEPTH_PCT) break;
      hi = nhi;
      lo = nlo;
      const len = end - i + 1;
      const drift = Math.abs(bars[end].close - bars[i].close);
      if (
        len >= BASE_MIN_BARS &&
        drift <= BASE_MAX_DRIFT_SHARE * (hi - lo) &&
        (!best || len > best.end - best.start + 1)
      ) {
        best = { start: i, end, hi, lo };
      }
    }
  }
  if (!best) return null;
  const tail = bars.slice(Math.max(best.start, best.end - LAST_CONTRACTION_BARS + 1), best.end + 1);
  const tHi = Math.max(...tail.map((b) => b.high));
  const tLo = Math.min(...tail.map((b) => b.low));
  return {
    pivot: round2(best.hi),
    low: round2(best.lo),
    depthPct: round1(((best.hi - best.lo) / best.hi) * 100),
    lengthBars: best.end - best.start + 1,
    startDate: bars[best.start].date,
    endDate: bars[best.end].date,
    lastContractionPct: round1(((tHi - tLo) / tHi) * 100),
    brokenOut: price > best.hi,
  };
}

/** The gaps of GAP_MIN_PCT or more in the last `lookback` sessions, newest first. */
export function recentGaps(bars: DailyBar[], lookback: number = GAP_LOOKBACK): Gap[] {
  const out: Gap[] = [];
  for (let i = bars.length - 1; i >= Math.max(1, bars.length - lookback); i--) {
    const pc = bars[i - 1].close;
    if (pc <= 0) continue;
    const pct = pctChange(pc, bars[i].open);
    if (Math.abs(pct) < GAP_MIN_PCT) continue;
    const prior = bars.slice(Math.max(0, i - 20), i).map((b) => b.volume);
    const avg = prior.length >= 10 ? prior.reduce((s, v) => s + v, 0) / prior.length : null;
    const b = bars[i];
    out.push({
      date: b.date,
      direction: pct > 0 ? "UP" : "DOWN",
      pct: round2(pct),
      volumeRatio: avg && avg > 0 ? round2(b.volume / avg) : null,
      low: round2(b.low),
      mid: round2((b.high + b.low) / 2),
      high: round2(b.high),
    });
  }
  return out;
}

/**
 * The gap up a stock's own lines were priced from: the gap up on the chart, however old, whose high, middle or low is a
 * price one of its lines names; else the newest gap up on the chart as it stood when the thesis was last written (what
 * the Writer's save read then); else null. AAON, Dec 11, 2026: watched since Nov 17 on the Nov 13 gap (buy above its
 * $85.99 high), bought at $86.39 after a second gap on Dec 9; the holding's "a close below the gap day's middle" was
 * priced at the Dec 9 gap's $90.49, above the buy, and fired that close. Pure.
 */
export function gapOfTheLines(bars: DailyBar[], lines: { prices: number[]; writtenOn: string | null }): Gap | null {
  const prices = new Set(lines.prices.map(round2));
  const named = prices.size ? recentGaps(bars, bars.length).find((g) => g.direction === "UP" && (prices.has(g.high) || prices.has(g.mid) || prices.has(g.low))) : undefined;
  if (named) return named;
  if (!lines.writtenOn) return null;
  let end = bars.length;
  while (end > 0 && bars[end - 1].date > lines.writtenOn) end--;
  return recentGaps(bars.slice(0, end)).find((g) => g.direction === "UP") ?? null;
}

/** One session's volume ÷ the 20 before it (at least 10 of them). */
function volumeRatioAt(bars: DailyBar[], i: number): number | null {
  const prior = bars.slice(Math.max(0, i - 20), i).map((b) => b.volume);
  const avg = prior.length >= 10 ? prior.reduce((s, v) => s + v, 0) / prior.length : null;
  return avg && avg > 0 ? bars[i].volume / avg : null;
}

/**
 * The session that traded a report, once it has closed. Before the open: the
 * report's date; after the close: the next session; not said: whichever of the
 * two traded the heavier volume against its normal. Null when that session
 * isn't a completed bar yet, or is more than `lookback` sessions back
 * (REPORT_DAY_LOOKBACK for the chart; the evening screen table reads any
 * report its year of bars holds).
 */
export function reportDayOf(
  bars: DailyBar[],
  report: { date: string; hour?: string | null },
  spyBars?: DailyBar[],
  lookback: number = REPORT_DAY_LOOKBACK,
): ReportDay | null {
  const first = bars.findIndex((b) => b.date >= report.date);
  if (first < 1) return null;
  const hour = report.hour === "bmo" || report.hour === "amc" ? report.hour : null;
  let i = first;
  if (bars[first].date === report.date) {
    if (hour === "amc") i = first + 1;
    else if (hour == null && first + 1 < bars.length && (volumeRatioAt(bars, first + 1) ?? 0) > (volumeRatioAt(bars, first) ?? 0)) i = first + 1;
  }
  if (i >= bars.length) return null;
  const sessionsAgo = bars.length - 1 - i;
  if (sessionsAgo >= lookback) return null;
  const b = bars[i];
  const pc = bars[i - 1].close;
  if (!(pc > 0)) return null;
  const s = spyBars?.findIndex((x) => x.date === b.date) ?? -1;
  const spyPct = spyBars && s >= 1 && spyBars[s - 1].close > 0 ? round2(pctChange(spyBars[s - 1].close, spyBars[s].close)) : null;
  const vr = volumeRatioAt(bars, i);
  return {
    reportDate: report.date,
    hour,
    date: b.date,
    pct: round2(pctChange(pc, b.close)),
    openPct: round2(pctChange(pc, b.open)),
    spyPct,
    volumeRatio: vr != null ? round2(vr) : null,
    low: round2(b.low),
    mid: round2((b.high + b.low) / 2),
    high: round2(b.high),
    sessionsAgo,
  };
}

function windowReturn(closes: number[], n: number): number | null {
  if (closes.length <= n) return null;
  const from = closes[closes.length - 1 - n];
  return from > 0 ? pctChange(from, closes[closes.length - 1]) : null;
}

/** The stock's closes and the benchmark's on the days both traded (the bars need not start on the same day). */
function alignedCloses(stock: DailyBar[], bench: DailyBar[]): { s: number[]; bm: number[] } {
  const benchByDate = new Map(bench.map((b) => [b.date, b.close]));
  const aligned = stock.filter((b) => benchByDate.has(b.date));
  return { s: aligned.map((b) => b.close), bm: aligned.map((b) => benchByDate.get(b.date)!) };
}

function relativeOver(s: number[], bm: number[], n: number): number | null {
  const a = windowReturn(s, n);
  const b = windowReturn(bm, n);
  return a != null && b != null ? round1(a - b) : null;
}

/**
 * Stock minus benchmark return over 1/3/6 months, aligned by date (the
 * stock's and the ETF's bars need not start on the same day).
 */
export function relativeReturns(stock: DailyBar[], bench: DailyBar[]): RelativeReturns | null {
  if (bench.length === 0) return null;
  const { s, bm } = alignedCloses(stock, bench);
  if (s.length <= M1) return null;
  return { m1: relativeOver(s, bm, M1), m3: relativeOver(s, bm, M3), m6: relativeOver(s, bm, M6) };
}

/** Stock minus benchmark return over any number of sessions, aligned by date as relativeReturns is; null without that much history. */
export function relativeReturnOver(stock: DailyBar[], bench: DailyBar[], sessions: number): number | null {
  const { s, bm } = alignedCloses(stock, bench);
  return relativeOver(s, bm, sessions);
}

/**
 * Minervini's Trend Template (playbook D1). Criterion 8 is IBD's RS rating
 * ≥ 70, which we don't have; the stand-in is "beat SPY over both 3 and 6
 * months", said as such in its name.
 */
export function trendTemplate(
  closes: number[],
  price: number,
  high52w: number,
  low52w: number,
  vsSpy: RelativeReturns | null,
): TrendTemplate | null {
  const s50 = sma(closes, 50);
  const s150 = sma(closes, 150);
  const s200 = sma(closes, 200);
  const s200Then = sma(closes, 200, closes.length - SLOPE_LOOKBACK);
  if (s50 == null || s150 == null || s200 == null || s200Then == null) return null;
  const criteria: { name: string; pass: boolean }[] = [
    { name: "Price above the 150-day and 200-day", pass: price > s150 && price > s200 },
    { name: "150-day above the 200-day", pass: s150 > s200 },
    { name: "200-day rising for at least a month", pass: s200 > s200Then },
    { name: "50-day above the 150-day and 200-day", pass: s50 > s150 && s50 > s200 },
    { name: "Price above the 50-day", pass: price > s50 },
    { name: "Price at least 30% above the 52-week low", pass: price >= low52w * 1.3 },
    { name: "Price within 25% of the 52-week high", pass: price >= high52w * 0.75 },
    {
      name: "Beat SPY over 3 and 6 months (stand-in for RS rating ≥ 70)",
      pass: vsSpy?.m3 != null && vsSpy.m6 != null && vsSpy.m3 > 0 && vsSpy.m6 > 0,
    },
  ];
  const passed = criteria.filter((c) => c.pass).length;
  return {
    passed,
    of: criteria.length,
    pass: passed === criteria.length,
    failing: criteria.filter((c) => !c.pass).map((c) => c.name),
  };
}

/**
 * One word for the chart. Order matters: a broken 200-day outranks a tight
 * base, and a tight base above a rising 200-day outranks "pullback".
 *   DOWNTREND  — below the 200-day with the 50-day under it; or above a
 *                FALLING 200-day with the 50-day still under it (a rally
 *                inside a downtrend — Weinstein's Stage 2 needs the average
 *                to turn up first; SMMT 2026-09: +40% in a month on two
 *                gaps, 200-day still falling)
 *   BROKEN     — below the 200-day while the 50-day is still above it
 *   BASING     — above the 200-day and inside a base (between its low and
 *                pivot), or above a flat/rising 200-day with the 50-day
 *                still under it (the turn out of a decline)
 *   PULLBACK_IN_UPTREND — above the 200-day, below the 50-day
 *   UPTREND    — above both, 50-day over 200-day
 * Without a 200-day (under 200 bars), the 50-day stands in.
 */
export function trendVerdict(
  price: number,
  s50: number | null,
  s200: number | null,
  base: Base | null,
  s200Slope: Slope | null = null,
): TrendVerdict | null {
  const long = s200 ?? s50;
  if (long == null) return null;
  const mid = s200 != null ? s50 : null;
  if (price < long) return mid != null && mid > long ? "BROKEN" : "DOWNTREND";
  if (mid != null && mid < long && s200Slope === "FALLING") return "DOWNTREND";
  if (base && price >= base.low && price <= base.pivot) return "BASING";
  if (mid != null && price < mid) return "PULLBACK_IN_UPTREND";
  if (mid != null && mid < long) return "BASING";
  return "UPTREND";
}

// ── The one entry point ───────────────────────────────────────────────────

export interface PriceStructureInput {
  /** Completed daily bars, oldest first. */
  bars: DailyBar[];
  /** Live price; defaults to the last close. */
  price?: number | null;
  spyBars?: DailyBar[];
  /** The stock's own group's fund and the group's name (`gicsFundFor`, lib/universe/gics.ts), and the fund's bars. */
  sectorBars?: DailyBar[];
  sectorEtf?: string | null;
  sectorFundName?: string | null;
  /** The stock's last report (the calendar's date and hour), for its report day; omitted, the chart has none. */
  report?: { date: string; hour?: string | null } | null;
  /**
   * The stock's own lines: the typed prices they name and the last finished day when they were written (`linesOf`,
   * lib/agent/knowledge/playbooks.ts), for the gap they were priced from (`linesGap`). Omitted, the chart reads none.
   */
  lines?: { prices: number[]; writtenOn: string | null } | null;
}

/** Below this many bars there is no chart worth reading. */
export const MIN_BARS = 20;

export function computePriceStructure(input: PriceStructureInput): PriceStructure | null {
  const bars = input.bars.filter((b) => b.close > 0 && b.high >= b.low);
  if (bars.length < MIN_BARS) return null;
  const closes = bars.map((b) => b.close);
  const lastClose = closes[closes.length - 1];
  const price = input.price && input.price > 0 ? input.price : lastClose;

  const year = bars.slice(-252);
  const high52w = Math.max(...year.map((b) => b.high));
  const low52w = Math.min(...year.map((b) => b.low));
  const month = bars.slice(-20);
  const high20 = Math.max(...month.map((b) => b.high));
  const low20 = Math.min(...month.map((b) => b.low));

  const d20 = movingAverage(closes, 20, price);
  const d50 = movingAverage(closes, 50, price);
  const d150 = movingAverage(closes, 150, price);
  const d200 = movingAverage(closes, 200, price);

  const a14 = atr(bars, 14);
  const adr = adrPct(bars, 20);

  const vols = bars.map((b) => b.volume);
  const avg20Prior = sma(vols, 20, vols.length - 1);
  const lastVol = vols[vols.length - 1];
  const dollarVols = bars.map((b) => b.close * b.volume);
  const adv50 = sma(dollarVols, 50);
  let upVol = 0;
  let downVol = 0;
  for (let i = Math.max(1, bars.length - 20); i < bars.length; i++) {
    if (bars[i].close > bars[i - 1].close) upVol += bars[i].volume;
    else if (bars[i].close < bars[i - 1].close) downVol += bars[i].volume;
  }

  const base = detectBase(bars, price);
  const vsSpy = input.spyBars ? relativeReturns(bars, input.spyBars) : null;
  const vsSectorRaw =
    input.sectorBars && input.sectorEtf ? relativeReturns(bars, input.sectorBars) : null;
  const tt = trendTemplate(closes, price, high52w, low52w, vsSpy);
  const verdict = trendVerdict(price, d50?.value ?? null, d200?.value ?? null, base, d200?.slope ?? null);

  return {
    asOf: bars[bars.length - 1].date,
    bars: bars.length,
    price: round2(price),
    priceIsLive: !!(input.price && input.price > 0),
    lastClose: round2(lastClose),
    sma: { d20, d50, d150, d200 },
    // One RSI everywhere (expert review 2.4): the completed closes with the live price as today's, as the stock's row reads it (liveRsi).
    rsi14: rsi(input.price && input.price > 0 && input.price !== lastClose ? [...closes, input.price] : closes),
    atr14: a14 != null ? { dollars: round2(a14), pct: round2((a14 / price) * 100) } : null,
    adr20Pct: adr != null ? round2(adr) : null,
    range: {
      high20: round2(high20),
      low20: round2(low20),
      high52w: round2(high52w),
      low52w: round2(low52w),
      pctBelow52wHigh: round1(((high52w - price) / high52w) * 100),
      pctAbove52wLow: round1(pctChange(low52w, price)),
    },
    swings: lastSwings(bars),
    flush: flushAndHigherLow(bars),
    base,
    cup: detectCup(bars, price),
    contraction: detectContraction(bars, price),
    volume: {
      lastVsAvg20: avg20Prior && avg20Prior > 0 ? round2(lastVol / avg20Prior) : null,
      avg20: avg20Prior != null ? Math.round(avg20Prior) : null,
      avgDollarVolume50: adv50 != null ? Math.round(adv50) : null,
      upDownRatio20: downVol > 0 ? round2(upVol / downVol) : null,
    },
    gaps: recentGaps(bars),
    ...(input.lines ? { linesGap: gapOfTheLines(bars, input.lines) } : {}),
    reportDay: input.report ? reportDayOf(bars, input.report, input.spyBars) : null,
    relativeStrength: {
      vsSpy,
      vsSector:
        vsSectorRaw && input.sectorEtf
          ? { etf: input.sectorEtf, of: input.sectorFundName ?? null, ...vsSectorRaw, etfVsSpy3M: input.sectorBars && input.spyBars ? (relativeReturns(input.sectorBars, input.spyBars)?.m3 ?? null) : null }
          : null,
    },
    trendTemplate: tt,
    verdict,
  };
}

