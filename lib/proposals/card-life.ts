/**
 * How long a trade card waits for the owner (expert review 1.13-1, the
 * owner's setting `Account.cardWaitDays`). Every card, a buy, add, trim or
 * sale, whoever made it, waits until the close of that many trading days
 * after the day it was made: made Thursday with 3, it waits until Tuesday's
 * close. It ends sooner only on the owner's answer or its analyst taking it
 * back. Its trigger no longer holding doesn't end it: a broker's conditional
 * order is released by its condition and then lives by its own terms.
 *
 * The card's wait is not the order's time in force: the wait is how long the
 * owner has to answer; once approved, the order lives by its own.
 * Pure: no DB.
 */
import { isTradingDay, sessionCloseAt } from "@/lib/market-hours";

/** The owner's default: firms most often give a pre-cleared trade 2 to 5 trading days. */
export const CARD_WAIT_DAYS_DEFAULT = 3;

const DAY = 86_400_000;
const etDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** The close a card made at `placedAt` waits until: the `days`th trading day after its own ET day, at its bell. */
export function cardEndsAt(placedAt: Date, days: number): Date {
  const n = Math.max(1, Math.round(days));
  // Noon ET on the card's day, so a step of a day never crosses a date line.
  let day = new Date(`${etDay(placedAt)}T17:00:00Z`);
  for (let counted = 0, i = 0; counted < n && i < 800; i++) {
    day = new Date(day.getTime() + DAY);
    if (isTradingDay(day)) counted++;
  }
  return sessionCloseAt(etDay(day));
}

/** Why a wait can't be saved, or null. A whole number of trading days, 1 to 90 (a broker's longest good-till-cancelled). */
export function cardWaitDaysProblem(v: unknown): string | null {
  if (typeof v !== "number" || !Number.isInteger(v)) return "Enter a whole number of trading days.";
  if (v < 1 || v > 90) return "Enter 1 to 90 trading days.";
  return null;
}

/** "Waits for you until Tue, Dec 9, 4:00 PM ET." The card's wait, in the words every surface uses. */
export function waitsUntilWords(endsAt: Date): string {
  const when = endsAt.toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return `Waits for you until ${when} ET`;
}

/**
 * The trading days a card has left, counting today while its session is still open and the day it ends:
 * made Thursday with 3, on Friday morning it has 3 (Fri, Mon, Tue); after Tuesday's bell, 0.
 */
export function tradingDaysLeft(now: Date, endsAt: Date): number {
  if (endsAt.getTime() <= now.getTime()) return 0;
  const last = etDay(endsAt);
  let day = new Date(`${etDay(now)}T17:00:00Z`);
  let left = 0;
  for (let i = 0; i < 800; i++) {
    const ymd = etDay(day);
    if (isTradingDay(day) && sessionCloseAt(ymd).getTime() > now.getTime()) left++;
    if (ymd === last) break;
    day = new Date(day.getTime() + DAY);
  }
  return left;
}

/** "2 trading days left, until Tue, Dec 8, 4:00 PM ET": how long a waiting card has, as the row and the card say it. */
export function daysLeftWords(now: Date, endsAt: Date): string {
  const n = tradingDaysLeft(now, endsAt);
  const when = endsAt.toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return `${n === 0 ? "its time is up" : `${n} trading day${n === 1 ? "" : "s"} left`}, until ${when} ET`;
}
