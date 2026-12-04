/**
 * The trigger rules every measure answers on its catalog entry, combined for
 * a whole condition or group: the label a protective sale closes with, the close-only
 * reading of a watched stock's floor, and what the trigger check loads for it.
 * docs/plans/TRIGGER_TYPES.md §6.1.
 *
 * Pure and client-safe.
 */

import { measureOf, settingDefs } from "./catalog";
import type { Line, LineContext, Source } from "./measure";
import type { Condition, When } from "./types";
import { conditionsOf, isGroup } from "./types";
import { variableDef } from "./variables";

/** The label a protective sale closes with (a typed price, or a % from a close, what we paid or the high); null for a judgment sale the agent labels itself. */
export function protectiveCloseReason(w: When, direction: string | null): "STOP" | "TARGET" | null {
  return isGroup(w) ? null : (measureOf(w).closeReason?.(w, direction !== "SHORT") ?? null);
}

/** Which way the price went when it holds: true up, false down, null neither. Two conditions count only when they agree. */
export function risesWith(w: When): boolean | null {
  const ways = conditionsOf(w).map((c) => measureOf(c).rises?.(c) ?? null).filter((x): x is boolean => x != null);
  return ways.length > 0 && ways.every((x) => x === ways[0]) ? ways[0] : null;
}

/** A typed price level (a floor or a target), not a group. */
export function isLevel(w: When): boolean {
  return !isGroup(w) && measureOf(w).level?.(w) === true;
}

/** Whether the trigger check must load `source` for it: its measure reads it, or (the snapshot) its variable does. */
export function readsSource(w: When, source: Source): boolean {
  return conditionsOf(w).some(
    (c) =>
      measureOf(c).reads?.includes(source) === true ||
      (source === "snapshot" && c.variable != null && variableDef(c.variable).snapshot === true) ||
      (source === "street" && c.variable != null && variableDef(c.variable).street === true),
  );
}

/** Waits for the day's close: it is checked on the close pass. */
export function waitsForClose(w: When): boolean {
  return conditionsOf(w).some((c) => c.settings?.close === true || measureOf(c).onTheClose === true);
}

/** A typed price level as its number and side, and whether it waits for the close; null for anything else. */
export function levelOf(w: When): { value: number; above: boolean; close: boolean } | null {
  if (!isLevel(w)) return null;
  const c = w as Condition;
  if (c.value == null || (c.is !== "above" && c.is !== "below")) return null;
  return { value: c.value, above: c.is === "above", close: c.settings?.close === true };
}

/** Where it sits on the chart (a typed level, a % from our position), or null. */
export function lineOf(w: When, ctx: LineContext): Line | null {
  return isGroup(w) ? null : (measureOf(w).line?.(w, ctx) ?? null);
}

/** One condition measured from our position (what we paid, the high since we bought): inert until we own the stock. */
export function fromPosition(w: When): boolean {
  return !isGroup(w) && w.variable != null && variableDef(w.variable).position === true;
}

/** The review clock's days (counted from the last review), or null when it isn't the clock. */
export function reviewClockDays(w: When): number | null {
  return !isGroup(w) && measureOf(w).clock === true && w.value != null ? w.value : null;
}

/** A window inside an "and": it bounds the others and reads only the stock's own date. */
export function isWindowIn(w: When, c: Condition): boolean {
  return isGroup(w) && measureOf(c).window?.(c) === true;
}

/** Read off the quote, the position and the daily snapshot alone: no earnings calendar, no filings, no schedule. A group only when every condition is (a window inside it aside). */
export function readsTheTape(w: When): boolean {
  const read = conditionsOf(w).filter((c) => !isWindowIn(w, c));
  return read.length > 0 && read.every((c) => measureOf(c).timed !== true && !readsSource(c, "earnings") && !readsSource(c, "filings"));
}

/**
 * A trigger that reads our position: a move from our buy price or from the high since we
 * bought, or a date count from the buy. It means nothing until we own the stock.
 */
export function readsThePosition(w: When): boolean {
  return conditionsOf(w).some((c) => fromPosition(c) || measureOf(c).fromTheBuy?.(c) === true);
}

export const POSITION_ON_A_WATCH =
  "The move from our buy price, the high since we bought and the days since the buy exist only once we own the stock, so a trigger on them can't go on a stock we only watch: it comes with the buy, or at the fill.";

/** How soon a protective sale fires, lower first: a typed floor nearer the price, a smaller %. Null when it has no number. */
export function tightness(w: When, isLong: boolean): number | null {
  if (isGroup(w) || w.value == null) return null;
  const level = levelOf(w);
  if (level) return level.above === isLong ? level.value : -level.value;
  return w.value;
}

/**
 * Does `next` protect less than `prev`, the same rule at a new value? A typed
 * line moved away from the price, a bigger %, or a setting that loosens
 * raised or turned on (waiting for the close, arming later, a wider range).
 */
export function loosens(prev: When, next: When): boolean {
  if (isGroup(prev) || isGroup(next)) return false;
  if (prev.watch !== next.watch || prev.is !== next.is || prev.variable !== next.variable) return false;
  const level = levelOf(prev);
  const a = prev.value ?? 0;
  const b = next.value ?? 0;
  // A window before a date (N days before the event, or before a report) opens earlier with more days, so fewer days is the looser one.
  const fewerIsLooser = prev.is === "before";
  if (level ? (level.above ? b > a : b < a) : fewerIsLooser ? b < a : b > a) return true;
  const n = (v: unknown) => (typeof v === "number" ? v : v === true ? 1 : 0);
  return settingDefs(next).some((s) => {
    const was = prev.settings?.[s.key];
    const now = next.settings?.[s.key];
    return typeof s.looser === "function" ? s.looser(was, now, next) : s.looser === true && n(now) > n(was);
  });
}

/** A review schedule's days (every N days, or N days from the buy or the event date), or null. */
export function scheduleDays(w: When | null): number | null {
  return w != null && !isGroup(w) && measureOf(w).timed === true && w.value != null ? w.value : null;
}

/** A protective line: a typed price, or a % from our position (a floor, a trail, a gain or drawdown off what we paid). */
export function isProtectiveLine(w: When): boolean {
  return isLevel(w) || fromPosition(w);
}

/** It carries a number a person adjusts: a price, a %, a count. Not one that may be zero or negative (strength vs. the S&P). */
export function carriesNumber(w: When): boolean {
  return conditionsOf(w).some((c) => {
    const value = measureOf(c).value;
    return c.value != null && (value.range?.min ?? 0) >= 0 && value.zero == null;
  });
}
