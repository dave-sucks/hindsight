/**
 * distance.ts — where a trigger's line sits today and how far it is from the
 * price, in one place. The trigger check reads its lines here (`variableLevel`,
 * `snapshotLevel`, from ./condition/read), and the edit_triggers reply and a
 * book row's Buy and Floor columns read the same lines (`triggerLine`,
 * `lineState`), so the number an agent reads is the one the check fires on.
 * The words for a line on a book row are here too. Pure: no DB, no vendor.
 */
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { conditionSentence, conditionText, conditionsOf, shapeOf, type Condition, type When } from "./condition";
import type { FiredLine } from "@/lib/proposals/staged";
import type { EvaluationContext } from "./evaluate";
import { trailFireLevel } from "./trail";
import type { Trigger } from "./types";

/** What pricing a line reads: the live quote, the chart, Street and position, and the side. A check's context is one. */
export type LineContext = Pick<EvaluationContext, "latestQuote" | "indicators" | "street" | "position" | "atr"> & {
  thesis: Pick<EvaluationContext["thesis"], "direction">;
};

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

export function snapshotLevel(variable: string, ctx: Pick<EvaluationContext, "indicators">): number | null {
  const read = SNAPSHOT_LEVEL[variable];
  return read && ctx.indicators ? read(ctx.indicators) : null;
}

/** Wall Street's targets, off the newest Street row the check loaded; null with none within 14 days. */
const STREET_LEVEL: Readonly<Partial<Record<string, (s: NonNullable<EvaluationContext["street"]>) => number>>> = {
  street_avg: (s) => s.targetAvg,
  street_high: (s) => s.targetHigh,
  street_low: (s) => s.targetLow,
};

export function variableLevel(variable: string, ctx: Pick<EvaluationContext, "indicators" | "street">): number | null {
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
export function lineToday(c: Condition, ctx: LineContext): number | null {
  const long = ctx.thesis.direction !== "SHORT";
  if (c.watch === "price") return c.variable === "entry" ? (ctx.position?.avgCost ?? null) : c.variable ? variableLevel(c.variable, ctx) : (c.value ?? null);
  if (c.watch !== "move" || c.value == null || !c.variable || c.settings?.at === "peak") return null;
  if (c.is === "near") return snapshotLevel(c.variable, ctx);
  if (c.variable === "peak") return trailFireLevel(c.value, { peak: ctx.position?.peakPrice, isLong: long });
  // Down from the 20-day high: the line sits that % under it.
  if (c.variable === "high20" && c.is === "below") {
    const high = snapshotLevel("high20", ctx);
    return high == null ? null : high * (1 - c.value / 100);
  }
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

/** How many of the stock's normal days' moves (its 14-day ATR) a gap in dollars is: "0.8"; null when the ATR can't be read. */
export function normalDays(gap: number, atr: number | null | undefined, digits = 1): string | null {
  if (atr == null || !(atr > 0) || !Number.isFinite(gap)) return null;
  return (Math.abs(gap) / atr).toFixed(digits);
}

export interface TriggerLine {
  /** The price the line sits at today. */
  line: number;
  /** Its distance from the price, in % of the price: positive above. */
  pct: number;
  /** "$350.52, $42.77 (10.9%) under the price". */
  words: string;
}

/**
 * A written line's distance from the price in dollars and percent, and in the stock's normal days' moves when its
 * ATR is known: "$37.00 (4.6%) under the price, 0.8 of a normal day's $46.00 move", or "at the price".
 */
function awayWords(line: number, price: number, atr: number | null | undefined): string {
  const pct = pctFromPrice(line, price);
  if (Math.abs(pct) < 0.05) return "at the price";
  const days = normalDays(line - price, atr);
  const normal = days != null && atr != null ? `, ${days} of a normal day's ${money(atr)} move` : "";
  return `${money(Math.abs(line - price))} (${Math.abs(pct).toFixed(1)}%) ${pct > 0 ? "above" : "under"} the price${normal}`;
}

/** Every price line a trigger's conditions draw today, against the live price; none with no line or no price. */
export function triggerLines(t: Pick<Trigger, "predicate">, read: LineContext): TriggerLine[] {
  const price = read.latestQuote?.price;
  const w = shapeOf(t.predicate);
  if (price == null || price <= 0 || !w) return [];
  const atr = read.atr ?? read.indicators?.atr14;
  return conditionsOf(w).flatMap((c) => {
    const line = lineToday(c, read);
    if (line == null || !Number.isFinite(line) || line <= 0) return [];
    // A line that moves (an average, a trail) says its number is today's.
    const today = c.watch === "price" && !c.variable ? "" : " today";
    return [{ line, pct: pctFromPrice(line, price), words: `$${line.toFixed(2)}${today}, ${awayWords(line, price, atr)}` }];
  });
}

/** The first of a trigger's price lines; null with none. */
export function triggerLine(t: Pick<Trigger, "predicate">, read: LineContext): TriggerLine | null {
  return triggerLines(t, read)[0] ?? null;
}

// ── A line's state on a book row ────────────────────────────────────────

/**
 * A condition's line today and the price against it, for a book row's Buy and
 * Floor and a trigger's "where" words. One line, or a band (within a % of an
 * average; within a % of the 52-week high is open above, `high` null). Priced
 * by `lineToday`, and a move off a past close by the close the check measures
 * it from. Recorded cases store it as it is, so its fields stay.
 */
export interface LineState {
  low: number;
  high: number | null;
  /** The side of the line it fires on. */
  fires: "below" | "above" | "within";
  /** A typed price: its sentence already says the dollars. */
  typed: boolean;
  /** The price has reached it. */
  met: boolean;
  /** How far the price has to move to reach the line, in % of the price, signed (a fall negative); 0 when met. */
  toLinePct: number;
  /** On a single line it holds on: how far the price is past it, in % of the line, signed; null otherwise. */
  pastPct: number | null;
  /** Which condition this line is, in its own words, when its trigger has two or more priced conditions. */
  of?: string;
  /** The trigger check's own read finds its whole trigger true at today's price (false too when it couldn't load a part); absent on a recorded line. */
  holds?: boolean;
  /** Reached but not true as a whole: the part that isn't, in its sentence's words. */
  notTrue?: string;
}

const MOVE_SESSIONS: Readonly<Partial<Record<string, number>>> = { close_5d: 5, close_20d: 20 };

/** The close a move off a past close is measured from: the day's from the quote's own change, 5 or 20 sessions back off the chart. */
function pastClose(variable: string, ctx: LineContext): number | null {
  const q = ctx.latestQuote;
  if (variable === "prev_close") return q && Number.isFinite(q.changePct) ? q.price / (1 + q.changePct / 100) : null;
  const n = MOVE_SESSIONS[variable];
  const closes = ctx.indicators?.closes;
  return n != null && closes ? (closes[closes.length - n] ?? null) : null;
}

/**
 * A % move from yesterday's close, as a buy's reply says it (gap g-day-only-buy-lines): its line today, and the
 * line after a close at today's price. Every close moves it, so it is true only on a day the stock makes that move
 * from the close before. DOCU 2026-12-04: "up 16% from yesterday's close" was $89.00 that day, over $76.72; a close
 * at $91.51 puts it at $106.15 the next. Null for any other condition, or with no quote to measure from. Pure.
 */
export function dayMoveWords(c: Condition, ctx: LineContext): string | null {
  if (c.watch !== "move" || c.variable !== "prev_close" || c.value == null || (c.is !== "above" && c.is !== "below") || c.settings?.at === "peak") return null;
  const price = ctx.latestQuote?.price;
  const base = pastClose("prev_close", ctx);
  if (price == null || !(price > 0) || base == null || !(base > 0)) return null;
  const k = c.is === "above" ? 1 + c.value / 100 : 1 - c.value / 100;
  const dir = c.is === "above" ? "up" : "down";
  return (
    `${money(base * k)} today, ${c.value}% ${c.is === "above" ? "over" : "under"} yesterday's close of ${money(base)}; a close at today's price moves it to ${money(price * k)} tomorrow, ` +
    `so it is true only on a day the stock is ${dir} ${c.value}% or more from the close before`
  );
}

/** A one-price line: met past it (or on it, inclusive); otherwise the move the price needs to reach it. */
function single(price: number, line: number | null, fires: "below" | "above", inclusive: boolean, typed = false): LineState | null {
  if (line == null || !Number.isFinite(line) || line <= 0) return null;
  const met = fires === "above" ? (inclusive ? price >= line : price > line) : inclusive ? price <= line : price < line;
  return { low: line, high: line, fires, typed, met, toLinePct: met ? 0 : pctFromPrice(line, price), pastPct: met ? ((price - line) / line) * 100 : null };
}

/** A condition's line state today; null with no price line (a report, RSI, volume) or no facts to price it. */
export function lineState(c: Condition, ctx: LineContext): LineState | null {
  const price = ctx.latestQuote?.price;
  if (price == null || !(price > 0)) return null;
  const long = ctx.thesis.direction !== "SHORT";
  if (c.watch === "price") return c.is === "above" || c.is === "below" ? single(price, lineToday(c, ctx), c.is, false, !c.variable) : null;
  if (c.watch !== "move" || c.value == null || !c.variable) return null;
  if (c.is === "near") {
    const line = lineToday(c, ctx);
    if (line == null || !(line > 0)) return null;
    // A high is approached from below: above it counts as on it.
    const low = line * (1 - c.value / 100);
    const high = c.variable.startsWith("high") ? null : line * (1 + c.value / 100);
    const met = price >= low && (high == null || price <= high);
    const edge = price < low ? low : (high ?? low);
    return { low, high, fires: "within", typed: false, met, toLinePct: met ? 0 : pctFromPrice(edge, price), pastPct: null };
  }
  if (c.is !== "above" && c.is !== "below") return null;
  // Up on the entry fires when the position gains the % (a long's price rises, a short's falls); a trail fires against the side.
  if (c.variable === "entry") return single(price, lineToday(c, ctx), long === (c.is === "above") ? "above" : "below", true);
  if (c.variable === "peak") return single(price, lineToday(c, ctx), long ? "below" : "above", true);
  if (c.variable === "high20") return single(price, lineToday(c, ctx), "below", true);
  const base = pastClose(c.variable, ctx);
  if (base == null || !(base > 0)) return null;
  return single(price, c.is === "above" ? base * (1 + c.value / 100) : base * (1 - c.value / 100), c.is, true);
}

/**
 * Every priced condition of a trigger: one, or each one inside an "and" that has a price line. With two or more,
 * each says which condition it is (`of`), so a reader never has to guess which distance belongs to which.
 */
export function lineStates(w: When, ctx: LineContext): LineState[] {
  const priced = conditionsOf(w).flatMap((c) => {
    const l = lineState(c, ctx);
    return l ? [{ c, l }] : [];
  });
  if (priced.length < 2) return priced.map(({ l }) => l);
  // The condition's own words without its settings: "above the 50-day average", "up 1% from what we paid".
  return priced.map(({ c, l }) => ({ ...l, of: conditionText({ ...c, settings: undefined }) }));
}

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The line's dollars: one price, a band, or a band open above. */
export function lineDollars(l: LineState): string {
  if (l.high == null) return `${money(l.low)} or higher`;
  return l.high === l.low ? money(l.low) : `${money(l.low)}–${money(l.high)}`;
}

/** The edge of the line the price has to reach: the nearer one of a band. */
export function edgeOf(l: LineState, price: number): number {
  if (l.high == null || price < l.low) return l.low;
  return l.fires === "within" && price > l.high ? l.high : l.low;
}

/**
 * A trigger's lines on its sentence: "today $98.82–$102.86, 8.8% under the price", a typed price by its distance alone, one of several
 * priced conditions named first ("above the 50-day average: today $862.36, …"). A line the price has passed is "met now" when its trigger
 * is true as a whole, else "reached", with the part that isn't true after it.
 */
export function lineWords(lines: LineState[]): string {
  const said = lines.map((l) => {
    const past = l.pastPct == null || Math.abs(l.pastPct) < 0.05 ? "" : `, the price ${Math.abs(l.pastPct).toFixed(1)}% ${l.pastPct < 0 ? "under" : "over"} it`;
    const at = l.met ? `${l.holds === false ? "reached" : "met now"}${past}` : `${Math.abs(l.toLinePct).toFixed(1)}% ${l.toLinePct < 0 ? "under" : "above"} the price`;
    return `${l.of ? `${l.of}: ` : ""}${l.typed ? at : `today ${lineDollars(l)}, ${at}`}`;
  });
  const off = lines.find((l) => l.notTrue)?.notTrue;
  return [...said, ...(off ? [`not true today: ${off}`] : [])].join("; ");
}

/**
 * A trigger's line as it stood when it fired (expert review 1.13-3): its condition in words, the price it fired at,
 * and each priced condition's line then. The card it leads to keeps this while the chart moves on (CRWD 2026-12-04:
 * its 20-day high rose $21.64 overnight when its own breakout day joined the 20).
 */
export function firedLineOf(t: Pick<Trigger, "predicate">, ctx: LineContext): FiredLine | null {
  const w = shapeOf(t.predicate);
  if (!w) return null;
  return {
    sentence: conditionSentence(t.predicate),
    price: ctx.latestQuote?.price ?? null,
    lines: lineStates(w, ctx).map(({ low, high, fires }) => ({ low, high, fires })),
  };
}

/** A fired line's dollars: "$256.73", "$277.60–$288.93", "$1,040.00 or higher"; null with no priced line. */
export function firedLineDollars(line: Pick<FiredLine, "lines">): string | null {
  const parts = line.lines.map((l) => lineDollars({ ...l, typed: false, met: false, toLinePct: 0, pastPct: null }));
  return parts.length ? parts.join(" and ") : null;
}

/** "below $236, fired at $220.55": how the card's corner and the email say a fired line. */
export function firedLineText(line: FiredLine): string {
  const dollars = firedLineDollars(line);
  const words = dollars && !line.sentence.includes("$") ? `${line.sentence} (${dollars})` : line.sentence;
  return `${words}${line.price != null ? `, fired at $${line.price.toFixed(2)}` : ""}`;
}
