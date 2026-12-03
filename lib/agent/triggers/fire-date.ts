/**
 * fire-date.ts — when a trigger with a date in its condition can first fire,
 * counted as the trigger check counts it (`from_date`, condition/read.ts): N
 * days before or after the event date, or N days after the buy, landing on the
 * first session whose check can see it.
 *
 * The Writer reads it beside each trigger after its save (expert review 5.5):
 * SRRK's buys on Nov 19, 2026 could not fire before Apr 21, 2027, and nothing
 * it read said so.
 *
 * Null for a trigger with no date in its condition, a date it can't count
 * from (no event date, no buy), a window already open or one already shut.
 * Pure.
 */
import { isTradingDay } from "@/lib/market-hours";
import { conditionsOf, shapeOf } from "./condition";
import { untilOf } from "./condition/measures/schedule";

const DAY = 86_400_000;
/** The last check of a session: the 16:20 ET close pass. */
const LAST_CHECK_MINUTE = 16 * 60 + 20;

export interface FireDate {
  /** The session it can first fire on. */
  on: Date;
  /** True when every condition is a date, so it fires that day; false when a price or another reading must also hold. */
  dateOnly: boolean;
}

export function firstFireDate(predicate: unknown, at: { now: Date; event: Date | null; boughtAt?: Date | null }): FireDate | null {
  let w;
  try {
    w = shapeOf(predicate);
  } catch {
    return null;
  }
  if (!w) return null;
  const all = conditionsOf(w);
  const dated = all.filter((c) => c.watch === "from_date");
  if (!dated.length) return null;
  let opens = -Infinity;
  for (const c of dated) {
    if (c.value == null) return null;
    if (c.variable === "buy") {
      if (!at.boughtAt) return null;
      opens = Math.max(opens, at.boughtAt.getTime() + c.value * DAY);
      continue;
    }
    if (c.variable !== "event" || !at.event) return null;
    if (c.is === "before") {
      // A window before the event shuts on the day, or at its near end ("70 to 21 days before"): past it, it never fires again.
      if (at.event.getTime() - (untilOf(c) ?? 0) * DAY < at.now.getTime()) return null;
      opens = Math.max(opens, at.event.getTime() - c.value * DAY);
    } else opens = Math.max(opens, at.event.getTime() + c.value * DAY);
  }
  if (opens <= at.now.getTime()) return null;
  return { on: firstSession(new Date(opens)), dateOnly: dated.length === all.length };
}

/** The first session whose check runs at or after `t`: its own day unless past the close pass, never a weekend or a holiday. */
function firstSession(t: Date): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(t)
      .map((p) => [p.type, p.value]),
  );
  // Noon in New York on that date (16:00 or 17:00 UTC), so stepping a day never crosses a date line.
  let day = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), 17));
  if (Number(parts.hour) * 60 + Number(parts.minute) > LAST_CHECK_MINUTE) day = new Date(day.getTime() + DAY);
  while (!isTradingDay(day)) day = new Date(day.getTime() + DAY);
  return day;
}

/** "Apr 21, 2027". */
export function fireDateLabel(d: FireDate): string {
  const day = d.on.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
  return d.dateOnly ? `fires ${day}` : `can first fire ${day}`;
}
