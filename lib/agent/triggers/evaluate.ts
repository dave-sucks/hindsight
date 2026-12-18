/**
 * Does a trigger fire: the evaluation context, and `shouldFire`, the one fire
 * decision. A trigger fires when it becomes true; once fired, it fires again
 * only after a market close finds its condition false. A buy or add never
 * fires on a stale quote; a filing fires once per filing, a heads-up once per
 * report.
 *
 * Pure: no DB, no fetches, no clock. Everything comes through
 * `EvaluationContext`, and a condition missing what it reads is false rather
 * than a throw: the failure is a missed trigger, not a crashed cron. Whether a
 * condition holds is read off the measure catalog (./condition/read.ts); the
 * chart measures read the daily indicator snapshot next to the live quote.
 */

import type { Trigger } from "./types";
import type { EarningsReport } from "./earnings";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import type { SecFiling } from "@/lib/market-data/sec-events";
import { SHAPE_CHECKER } from "./condition/read";
import { firedSinceFalseClose, firesAgainWords } from "./condition/describe";
import { isGroup } from "./condition/types";
import { shapeOf } from "./condition/valid";
import { waitsForClose } from "./condition/rules";
import { namedDayOf } from "./condition/measures/schedule";
import { fireModeOf } from "./fire-mode";
import type { When } from "@/lib/agent/triggers/condition";

// ── EvaluationContext ─────────────────────────────────────────────────

/** The stock's group fund as the trigger check reads it. */
export interface GroupFundRead {
  symbol: string;
  snapshot: IndicatorSnapshot;
  /** Its price now; null reads its last close. */
  price: number | null;
}

export interface EvaluationContext {
  /**
   * Latest quote — present on cron and daily-inline paths. `prevClose` is the
   * prior session's close, read by a gap.
   */
  latestQuote?: {
    price: number;
    changePct: number;
    prevClose?: number;
    /**
     * The market is open and this quote isn't from the last 15 minutes
     * (lib/market-data/quote-age). A buy or add never fires on it; a sell or review
     * still does — skipping a stop is the worse failure. DAV-261.
     */
    stale?: boolean;
  };

  /**
   * The S&P 500 for the account's own triggers (./market): its move on the
   * day, in % (SPY against its prior close), and on the close pass its daily
   * closes, today's last, which its turn up reads. Absent on a stock's check
   * → false.
   */
  market?: { changePct: number; closes?: readonly number[] | null } | null;

  /** A normal day's move for this ticker in dollars (its 14-day ATR), read for a reply's words about a line's distance; no trigger reads it. */
  atr?: number | null;

  /**
   * This ticker's most recently reported quarter, when it reported inside
   * the evaluator's lookback window. Read by earnings beat / miss.
   *
   * This is the source that works today. The signal-side path below stayed
   * dark for months because no producer ever stamped a surprise figure onto
   * a Signal; the calendar carries reported EPS against estimate directly,
   * so beat/miss is arithmetic with nothing in between. See ./earnings and
   * docs/plans/EARNINGS_AND_MOVERS.md.
   *
   * Absent (didn't report, or the caller doesn't do earnings) → those
   * predicates are false. A missed trigger, never a crash.
   */
  earnings?: EarningsReport | null;

  /**
   * This ticker's NEXT scheduled report, when one falls inside the
   * evaluator's lookahead. Read by before-earnings — the heads-up before
   * a report, off the same calendar call as `earnings`. Absent → false.
   */
  upcomingEarnings?: EarningsReport | null;

  /**
   * This ticker's watched SEC filings inside the evaluator's lookback,
   * newest first. Read by filing. Absent → false.
   */
  filings?: SecFiling[] | null;

  /**
   * The filing IDs the trigger being evaluated has already fired on. Set by
   * `shouldFire` from the trigger itself — a context is per thesis, this is
   * per trigger — so one filing wakes a trigger once.
   */
  firedFilings?: readonly string[];

  /**
   * The Market Reviewer's high notes on this stock in the last day, newest
   * first. Read by a news note. Absent → false.
   */
  notes?: ReadonlyArray<{ id: string; createdAt: Date; body: string }> | null;

  /** When the trigger being evaluated last fired, set by `conditionHolds`: a news note holds on a note written after it. */
  firedAt?: Date | null;

  /**
   * The report dates the report trigger being evaluated has already fired for.
   * Same shape as `firedFilings`: per trigger, set by `shouldFire`.
   */
  firedReports?: readonly string[];

  /**
   * The daily indicator snapshot for this ticker (completed sessions through
   * yesterday). Read by every chart kind. Absent → those kinds are false.
   */
  indicators?: IndicatorSnapshot | null;

  /**
   * The stock's group fund (its GICS industry's, else its sector's, `gicsFundFor`):
   * its symbol, its daily snapshot and its price now (the day's close on the close
   * pass). Read by the group's-fund measure. Absent (the stock isn't classified, or
   * the fund's numbers didn't load) → false.
   */
  fund?: GroupFundRead | null;

  /**
   * Wall Street's targets for this ticker: the newest StreetConsensus row
   * within 14 days (lib/market-data/street-consensus-store). Read by a price
   * condition on a Street variable. Absent → that condition is false: no row,
   * a row too old, or the feed down all read the same way, a missed fire,
   * never a crash.
   */
  street?: { targetAvg: number; targetHigh: number; targetLow: number; asOf: string } | null;

  /**
   * Today's session so far. `volume` is consolidated volume through ~15
   * minutes ago (SIP); `open` is today's open. Read by volume and
   * gap. Absent → those kinds are false.
   */
  today?: { open?: number | null; volume?: number | null } | null;

  /**
   * Which pass is evaluating. "INTRADAY": the 5-minute cron — a
   * `basis: "close"` price level is false (it waits for the close).
   * "CLOSE": the 16:20 ET pass — latestQuote.price IS the day's close.
   * Absent (the read-side snapshots): every level is read against the
   * price given, because they answer "is this true right now".
   */
  session?: "INTRADAY" | "CLOSE";

  /**
   * Open-position economics — required by move-from-entry (avgCost) and
   * trail (peakPrice). Supplied by the cron + live paths for
   * HOLDING theses; absent/null (WATCHING, or caller didn't join the
   * position) → those predicates return false (missed trigger, not a
   * crash). peakPrice is the water mark the five-minute pass keeps:
   * high-water for LONG, low-water for SHORT.
   */
  position?: {
    avgCost?: number | null;
    peakPrice?: number | null;
    /** When the position opened — the anchor for a day count `from: "BUY"`. */
    openedAt?: Date | null;
  } | null;

  /** Thesis fields needed by time-based predicates. */
  thesis: {
    createdAt: Date;
    /**
     * When an analyst last actually looked at this thesis. Drives
     * review-clock. Absent falls back to createdAt, which makes a
     * never-reviewed thesis due immediately.
     */
    lastReviewedAt?: Date | null;
    /**
     * The thesis's own event date (Thesis.catalystDate) — the anchor for a
     * day count `from: "EVENT"`. Absent/null → that count is false.
     */
    catalystDate?: Date | null;
    /**
     * "LONG" | "SHORT" | null — orients move-from-entry and
     * trail (a SHORT's gain is a price DROP; its peak is the
     * low-water mark). Absent → treated as LONG, the overwhelming default.
     */
    direction?: string | null;
  };

  /** Caller-supplied "now" — keeps the function pure and testable. */
  now: Date;
}

// ── Public API ────────────────────────────────────────────────────────

/**
 * Does the predicate's condition hold? False (never a throw) when the context
 * is missing what it needs. Read off the measure catalog (./condition/read.ts).
 */
export function evaluateTrigger(predicate: When, ctx: EvaluationContext): boolean {
  return SHAPE_CHECKER.holds(predicate, ctx);
}

/**
 * What `shouldFire` asks of a predicate: does it hold now, and does it read
 * the next scheduled report (so a heads-up fires once per report). Answered
 * off the measure catalog (./condition/read.ts).
 */
export interface Checker {
  holds(p: When, ctx: EvaluationContext): boolean;
  readsUpcomingReport(p: When): boolean;
  /** It holds only on a filing or a report it hasn't fired for: each new one fires. */
  oncePerEvent(p: When): boolean;
}

/** Does the trigger's condition hold now, read with its own memory of the filings and reports it fired on. */
export function conditionHolds(trigger: Pick<Trigger, "predicate" | "firedFilings" | "firedReports" | "lastFiredAt">, ctx: EvaluationContext, checker: Checker = SHAPE_CHECKER): boolean {
  if (trigger.lastFiredAt) ctx = { ...ctx, firedAt: new Date(trigger.lastFiredAt) };
  if (trigger.firedFilings?.length) ctx = { ...ctx, firedFilings: trigger.firedFilings };
  if (trigger.firedReports?.length) ctx = { ...ctx, firedReports: trigger.firedReports };
  return checker.holds(trigger.predicate, ctx);
}

/**
 * The one fire rule: a trigger fires when it becomes true. Once it fires, it
 * does not fire again until a market close finds its condition false
 * (`firedSinceFalseClose`, ./condition/describe). A reason code says which (tests and the
 * evaluator's log read it).
 */
export function shouldFire(
  trigger: Trigger,
  ctx: EvaluationContext,
  checker: Checker = SHAPE_CHECKER,
): { fires: boolean; reason: "match" | "no-match" | "stale-quote" | "fired" } {
  if (!conditionHolds(trigger, ctx, checker)) return { fires: false, reason: "no-match" };

  // A buy never fires on a quote that isn't today's price: at 09:30 Finnhub
  // still reported ETN's Friday close as "now" (2026-09-14, DAV-261). An ADD
  // is a buy too.
  if ((trigger.action === "ENTER" || trigger.action === "ADD") && ctx.latestQuote?.stale) {
    return { fires: false, reason: "stale-quote" };
  }

  // A filing or a report holds only on one it hasn't fired for
  // (./condition/read), so one that holds is a new filing or report: it fires
  // once per event. Two filings in a day each fire, and a wrong date it fired
  // for doesn't eat the real heads-up (AIR, a phantom 2026-09-21 before the
  // true 09-29, DAV-293).
  if (waitsForAFalseClose(trigger, checker)) {
    return { fires: false, reason: "fired" };
  }

  return { fires: true, reason: "match" };
}

/** Fired, and held back by the rule until a close finds it false: a filing, a note or a report fires once per event instead. */
export function waitsForAFalseClose(t: Pick<Trigger, "predicate" | "lastFiredAt" | "falseAtCloseAt">, checker: Checker = SHAPE_CHECKER): boolean {
  return firedSinceFalseClose(t) && !checker.oncePerEvent(t.predicate);
}

type FiredTrigger = Pick<Trigger, "action" | "predicate" | "lastFiredAt" | "falseAtCloseAt" | "fireMode">;

const ET = "America/New_York";
const etDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: ET });
const shortDay = (d: Date) => d.toLocaleDateString("en-US", { timeZone: ET, month: "short", day: "numeric" });
/** "9:30 AM", Eastern, with a plain space whatever the runtime's ICU puts before AM. */
const etTime = (d: Date) => {
  const [h, m] = d.toLocaleTimeString("en-GB", { timeZone: ET, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** What its fire starts, by its On fire. */
function onFireWords(t: Pick<Trigger, "action" | "fireMode">): string {
  if (t.action === "STOP_WATCHING") return "and stops watching the stock";
  switch (fireModeOf(t)) {
    case "DO_IT":
      return "as the trade itself, with no agent deciding (Auto)";
    case "NEXT_MORNING":
      return "flagged for the next morning run";
    default:
      return "as a new trigger run on the stock";
  }
}

/**
 * When a trigger that has fired fires next, in words, by `shouldFire`'s rule: after a close finds it false and then
 * the next time it holds; or, once a close has found it false, the next time it holds; or, for a filing, a note or a
 * heads-up, on the next new one. Null for one that never fired. The one writer every reply and row uses for it
 * (`firedWords` adds when it fired). A fact, never a refusal: AAPL 2026-12-14, passed until its January report, its
 * buy fired again on the same facts because nothing said it would. Pure.
 */
export function firesNextWords(t: FiredTrigger, checker: Checker = SHAPE_CHECKER): string | null {
  if (!t.lastFiredAt) return null;
  const then = onFireWords(t);
  if (checker.oncePerEvent(t.predicate)) return `it fires again on the next new filing, note or report it reads (once for each), ${then}`;
  const w = shapeOf(t.predicate);
  if (waitsForAFalseClose(t, checker)) {
    if (w && !isGroup(w) && namedDayOf(w)) return `it fires again ${firesAgainWords(t)}`;
    return `it fires again ${firesAgainWords(t)}, then the next time it holds, ${then}`;
  }
  const check = w && waitsForClose(w) ? "at the 4:20 PM check after a close past it" : "at the trigger check, every 5 minutes while the market is open";
  return `the ${shortDay(new Date(t.falseAtCloseAt!))} close found it false, so it fires again the next time it holds (${check}), ${then}`;
}

/**
 * A trigger that has fired, as a reply that lists the stock's triggers says it: when it fired, that it is still on
 * the stock, and when it fires next (`firesNextWords`). "it fired today at 9:30 AM and is still on the stock: it fires
 * again after a close where it no longer holds, then the next time it holds, as a new trigger run on the stock".
 * Null for one that never fired. Pure.
 */
export function firedWords(t: FiredTrigger, now: Date, checker: Checker = SHAPE_CHECKER): string | null {
  const next = firesNextWords(t, checker);
  if (!next || !t.lastFiredAt) return null;
  const at = new Date(t.lastFiredAt);
  const day = etDay(at) === etDay(now) ? "today" : shortDay(at);
  return `it fired ${day} at ${etTime(at)} and is still on the stock: ${next}`;
}
