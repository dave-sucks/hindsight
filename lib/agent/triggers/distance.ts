/**
 * distance.ts — where a trigger's line sits today and how far it is from the
 * price, in one place. The trigger check reads its lines here (`variableLevel`,
 * `snapshotLevel`, from ./condition/read), and the edit_triggers reply and a
 * book row's Buy and Floor columns read the same lines (`triggerLine`), so the
 * number an agent reads is the one the check fires on. Pure: no DB, no vendor.
 */
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { conditionsOf, shapeOf, type Condition } from "./condition";
import type { EvaluationContext } from "./evaluate";
import { trailFireLevel } from "./trail";
import type { Trigger } from "./types";

/** The prices a variable stands for that come off the daily snapshot. */
const SNAPSHOT_LEVEL: Readonly<Partial<Record<string, (s: IndicatorSnapshot) => number | null>>> = {
  sma20: (s) => s.sma[20],
  sma50: (s) => s.sma[50],
  sma150: (s) => s.sma[150],
  sma200: (s) => s.sma[200],
  high20: (s) => s.high20,
  low20: (s) => s.low20,
  high52: (s) => s.high52w,
  low52: (s) => s.low52w,
};

export function snapshotLevel(variable: string, ctx: EvaluationContext): number | null {
  const read = SNAPSHOT_LEVEL[variable];
  return read && ctx.indicators ? read(ctx.indicators) : null;
}

/** Wall Street's targets, off the newest Street row the check loaded; null with none within 14 days. */
const STREET_LEVEL: Readonly<Partial<Record<string, (s: NonNullable<EvaluationContext["street"]>) => number>>> = {
  street_avg: (s) => s.targetAvg,
  street_high: (s) => s.targetHigh,
  street_low: (s) => s.targetLow,
};

export function variableLevel(variable: string, ctx: EvaluationContext): number | null {
  const street = STREET_LEVEL[variable];
  if (street) return ctx.street ? street(ctx.street) : null;
  return snapshotLevel(variable, ctx);
}

/**
 * The price a condition's line sits at today, as the check reads it: a typed price, an average or high off the
 * snapshot, a Street target, the trail off the high since we bought, a % off our entry, or the average or high a
 * "within" is measured to. Null for a condition with no price line (a clock, RSI, a % on the day) or one the
 * context can't price.
 */
export function lineToday(c: Condition, ctx: EvaluationContext): number | null {
  const long = ctx.thesis.direction !== "SHORT";
  if (c.watch === "price") return c.variable ? variableLevel(c.variable, ctx) : (c.value ?? null);
  if (c.watch !== "move" || c.value == null || !c.variable) return null;
  if (c.is === "near") return snapshotLevel(c.variable, ctx);
  if (c.variable === "peak") return trailFireLevel(c.value, { peak: ctx.position?.peakPrice, isLong: long });
  if (c.variable === "entry") {
    const avg = ctx.position?.avgCost;
    if (avg == null || avg <= 0 || (c.is !== "above" && c.is !== "below")) return null;
    // "Above" is a gain of that %, "below" a loss, a short's gain being a fall.
    return (c.is === "above") === long ? avg * (1 + c.value / 100) : avg * (1 - c.value / 100);
  }
  return null;
}

/** The line's distance from the price, in % of the price: positive when the line is above it. */
export function pctFromPrice(line: number, price: number): number {
  return ((line - price) / price) * 100;
}

/** "10.9% under the price", "3.2% above the price", "at the price" (within 0.05%). */
export function distanceWords(line: number, price: number): string {
  const pct = pctFromPrice(line, price);
  if (Math.abs(pct) < 0.05) return "at the price";
  return `${Math.abs(pct).toFixed(1)}% ${pct > 0 ? "above" : "under"} the price`;
}

export interface TriggerLine {
  /** The price the line sits at today. */
  line: number;
  /** Its distance from the price, in % of the price: positive above. */
  pct: number;
  /** "$350.52, 10.9% under the price". */
  words: string;
}

/** The first price line a trigger's condition draws today, against the live price; null with no line or no price. */
export function triggerLine(t: Pick<Trigger, "predicate">, read: EvaluationContext): TriggerLine | null {
  const price = read.latestQuote?.price;
  const w = shapeOf(t.predicate);
  if (price == null || price <= 0 || !w) return null;
  for (const c of conditionsOf(w)) {
    const line = lineToday(c, read);
    if (line == null || !Number.isFinite(line) || line <= 0) continue;
    // A line that moves (an average, a trail) says its number is today's.
    const today = c.watch === "price" && !c.variable ? "" : " today";
    return { line, pct: pctFromPrice(line, price), words: `$${line.toFixed(2)}${today}, ${distanceWords(line, price)}` };
  }
  return null;
}
