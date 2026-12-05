/**
 * deep-bases.ts — the two bases the chart's flat Base line can't see (gap g-chart-bases).
 *
 * The Base line (`detectBase`, price-structure.ts) is a sideways stretch inside
 * a 15% range. The bases O'Neil and Minervini buy most are deeper:
 *
 *   - A cup with handle (O'Neil, How to Make Money in Stocks): a decline of
 *     15–33% from the cup's left lip over six weeks to a year, a right side back
 *     to within 10% of the lip, then a handle of one to five weeks that gives
 *     back at most 12% and holds the cup's upper half. The buy is over the
 *     handle's high; a close under the handle's low says the pattern failed.
 *   - A contraction (Minervini, Trade Like a Stock Market Wizard, the
 *     volatility contraction): two or more pullbacks from the base's high, each
 *     shallower than the one before, the first 15–33% deep and the last 10% or
 *     less, the last one back within 10% of the high and in the base's upper
 *     half. The buy is over the last contraction's high, the floor its low.
 *
 * The right side near the high and the last pullback in the upper half are what
 * keep a stock that is breaking down (lower highs after a 25% fall) from
 * reading as a base: on the case set (lib/market-replay/cases.ts) they took
 * NVDA's January 2022 and GEV's and ASML's October 2026 sales off.
 *
 * Pure: daily bars in, a base or null out. No playbook reads these yet.
 */
import type { DailyBar } from "./price-structure";

/** A cup's or a contraction's depth from its high to its lowest low, in %. */
export const DEEP_BASE_MIN_PCT = 15;
export const DEEP_BASE_MAX_PCT = 33;
/** A cup runs from about six weeks to a year, its left lip to its handle. */
export const CUP_MIN_BARS = 30;
export const CUP_MAX_BARS = 250;
/** A handle lasts a week to about five, and gives back at most 12% of its high. */
export const HANDLE_MIN_BARS = 5;
export const HANDLE_MAX_BARS = 25;
export const HANDLE_MAX_DEPTH_PCT = 12;
/** The right side comes back to within this % of the base's high. */
export const RIGHT_SIDE_WITHIN_PCT = 10;
/** A cup's right side may clear its left lip by this % and still be the cup. */
const LIP_CLEARED_PCT = 3;
/** A contraction's last pullback is at most this deep; one under 2% is noise, not a contraction. */
export const LAST_CONTRACTION_MAX_PCT = 10;
export const CONTRACTION_MIN_PCT = 2;
/** A base runs at least this long, its high to today. */
const CONTRACTION_MIN_BARS = 20;
/** The longest base looked for: a year of sessions. */
const LOOKBACK_BARS = 250;
/** A base may have ended this many sessions ago and still count (a breakout this week keeps its base). */
const RECENT_END_BARS = 5;

export interface DeepBase {
  kind: "CUP" | "CONTRACTION";
  /** The buy line: the handle's high, or the last contraction's high. */
  pivot: number;
  /** The floor: the handle's low, or the last contraction's low. */
  low: number;
  /** The base's high (a cup's left lip) and its lowest low. */
  high: number;
  bottom: number;
  /** (high − bottom) ÷ high, percent. */
  depthPct: number;
  /** Each pullback's depth in %, deepest first: a cup's then its handle's, or every contraction's. */
  pullbacks: number[];
  lengthBars: number;
  startDate: string;
  endDate: string;
  /** The live price is above the pivot. */
  brokenOut: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;
const pctOff = (high: number, low: number) => ((high - low) / high) * 100;

/** The index of the highest high in [from, to], the earliest on a tie. */
function highest(bars: DailyBar[], from: number, to: number): number {
  let best = from;
  for (let i = from + 1; i <= to; i++) if (bars[i].high > bars[best].high) best = i;
  return best;
}

/** The index of the lowest low in [from, to], the earliest on a tie. */
function lowest(bars: DailyBar[], from: number, to: number): number {
  let best = from;
  for (let i = from + 1; i <= to; i++) if (bars[i].low < bars[best].low) best = i;
  return best;
}

/** A cup with handle ending today or within the last few sessions; null when the chart has none. */
export function detectCup(bars: DailyBar[], price: number): DeepBase | null {
  const last = bars.length - 1;
  for (let end = last; end >= Math.max(0, last - RECENT_END_BARS); end--) {
    // The handle starts at the right side's high: the highest high of the last five weeks.
    const h = highest(bars, Math.max(0, end - HANDLE_MAX_BARS + 1), end);
    if (end - h + 1 < HANDLE_MIN_BARS) continue;
    const handleHigh = bars[h].high;
    const handleLow = bars[lowest(bars, h, end)].low;
    if (pctOff(handleHigh, handleLow) > HANDLE_MAX_DEPTH_PCT) continue;
    // The left lip: the highest high six weeks to a year before the handle, and the top of everything after it.
    const from = Math.max(0, h - CUP_MAX_BARS);
    const to = h - CUP_MIN_BARS;
    if (to <= from) continue;
    const l = highest(bars, from, to);
    const lip = bars[l].high;
    if (h - l < 2) continue;
    if (bars[highest(bars, l + 1, h - 1)].high > lip) continue;
    const b = lowest(bars, l + 1, h - 1);
    const bottom = bars[b].low;
    const depth = pctOff(lip, bottom);
    if (depth < DEEP_BASE_MIN_PCT || depth > DEEP_BASE_MAX_PCT) continue;
    if (handleHigh < lip * (1 - RIGHT_SIDE_WITHIN_PCT / 100) || handleHigh > lip * (1 + LIP_CLEARED_PCT / 100)) continue;
    if (handleLow < bottom + (lip - bottom) / 2) continue;
    // A cup has two sides: the bottom is a week or more from each.
    if (b - l < HANDLE_MIN_BARS || h - b < HANDLE_MIN_BARS) continue;
    return {
      kind: "CUP",
      pivot: round2(handleHigh),
      low: round2(handleLow),
      high: round2(lip),
      bottom: round2(bottom),
      depthPct: round1(depth),
      pullbacks: [round1(depth), round1(pctOff(handleHigh, handleLow))],
      lengthBars: end - l + 1,
      startDate: bars[l].date,
      endDate: bars[end].date,
      brokenOut: price > handleHigh,
    };
  }
  return null;
}

/** A contraction base ending today or within the last few sessions; null when the chart has none. */
export function detectContraction(bars: DailyBar[], price: number): DeepBase | null {
  const last = bars.length - 1;
  for (let end = last; end >= Math.max(0, last - RECENT_END_BARS); end--) {
    const from = Math.max(0, end - LOOKBACK_BARS);
    const to = end - CONTRACTION_MIN_BARS;
    if (to <= from) continue;
    const p = highest(bars, from, to);
    const high = bars[p].high;
    if (bars[highest(bars, p, end)].high > high) continue;
    // Each pullback: from a high to the lowest low after it, then the highest high after that low.
    const legs: Array<{ top: number; trough: number; depth: number }> = [];
    let top = p;
    while (top < end - 1) {
      const trough = lowest(bars, top + 1, end);
      const depth = pctOff(bars[top].high, bars[trough].low);
      if (legs.length && depth < CONTRACTION_MIN_PCT) break;
      legs.push({ top, trough, depth });
      if (trough >= end - 1) break;
      const next = highest(bars, trough + 1, end);
      if (next - top < HANDLE_MIN_BARS) break;
      top = next;
    }
    if (legs.length < 2) continue;
    const depths = legs.map((g) => g.depth);
    if (depths[0] < DEEP_BASE_MIN_PCT || depths[0] > DEEP_BASE_MAX_PCT) continue;
    if (depths.some((d, i) => i > 0 && d >= depths[i - 1])) continue;
    if (depths[depths.length - 1] > LAST_CONTRACTION_MAX_PCT) continue;
    const lastLeg = legs[legs.length - 1];
    const bottom = bars[legs[0].trough].low;
    const pivot = bars[lastLeg.top].high;
    const floor = bars[lastLeg.trough].low;
    if (pivot < high * (1 - RIGHT_SIDE_WITHIN_PCT / 100)) continue;
    if (floor < bottom + (high - bottom) / 2) continue;
    return {
      kind: "CONTRACTION",
      pivot: round2(pivot),
      low: round2(floor),
      high: round2(high),
      bottom: round2(bottom),
      depthPct: round1(depths[0]),
      pullbacks: depths.map(round1),
      lengthBars: end - p + 1,
      startDate: bars[p].date,
      endDate: bars[end].date,
      brokenOut: price > pivot,
    };
  }
  return null;
}
