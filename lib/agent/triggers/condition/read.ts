/**
 * How each measure is read: does a condition hold against the evaluation
 * context. This is the trigger checker (`shouldFire` asks it); the checker it
 * replaced is frozen in ./__fixtures__/kind-checker.ts, and read.test.ts holds
 * the two to the same answers. One reader per measure, keyed like the catalog.
 *
 * Server-only: the earnings and insider helpers it reads sit next to their
 * vendor calls. The client half of each measure is ./measures, and the
 * barrel (./index) does not export this file.
 */

import type { Checker, EvaluationContext } from "../evaluate";
import { daysUntilReport, reactionDay, type EarningsReport } from "../earnings";
import { trailFireLevel } from "../trail";
import { snapshotLevel, variableLevel } from "../distance";
import { movePctOverSessions, volumeRatio } from "@/lib/market-data/indicator-snapshot";
import { tradingDaysBetween } from "@/lib/market-hours";
import { insiderCluster } from "@/lib/market-data/insider-cluster";
import { marketTurned } from "../market-turn";
import { unfiredMatches } from "@/lib/market-data/sec-events";
import { shapeOf } from "./valid";
import type { Condition, Watch, When } from "./types";
import { conditionsOf, isGroup } from "./types";
import { num } from "./words";
import { afterBuyUntilOf, namedDayOf, untilOf } from "./measures/schedule";

interface Reader {
  holds(c: Condition, ctx: EvaluationContext): boolean;
  /** Reads the next scheduled report: a heads-up fires once per report. */
  readsReport?(c: Condition): boolean;
  /** Holds only on an event it hasn't fired for (a filing, a report): each new one fires, whatever its fired state. */
  oncePerEvent?(c: Condition): boolean;
  /** The report it holds for now, as YYYY-MM-DD: the one a fire remembers (`firedReports`). */
  reportOf?(c: Condition, ctx: EvaluationContext): string | null;
  /** When a window before the event opens, as YYYY-MM-DD (a measure that counts days to the event). */
  opens?(c: Condition, eventDate: Date): string | null;
}

const DAY = 86_400_000;

/** % above or below the variable, the way each one is measured. Null when the context can't say. */
const MOVE_FROM: Readonly<Partial<Record<string, (ctx: EvaluationContext) => number | null>>> = {
  // The quote's own change on the day, the number every app shows.
  prev_close: (ctx) => (typeof ctx.latestQuote?.changePct === "number" ? ctx.latestQuote.changePct : null),
  close_5d: (ctx) => (ctx.indicators && ctx.latestQuote ? movePctOverSessions(ctx.indicators, ctx.latestQuote.price, 5) : null),
  close_20d: (ctx) => (ctx.indicators && ctx.latestQuote ? movePctOverSessions(ctx.indicators, ctx.latestQuote.price, 20) : null),
};

/** When a window before the event opens (an "and" with "within N days before the event"), as YYYY-MM-DD; null with no window or no date. */
export function windowOpens(w: When, eventDate: Date | null | undefined): string | null {
  if (!eventDate || !isGroup(w)) return null;
  for (const c of w.conditions) {
    const opens = READERS[c.watch]?.opens?.(c, eventDate);
    if (opens) return opens;
  }
  return null;
}

/** The stock's % on the day less its group fund's, in points; null without the stock's move, the fund, or the fund's price now. */
export function moveAgainstGroup(ctx: Pick<EvaluationContext, "latestQuote" | "fund">): number | null {
  const stock = ctx.latestQuote?.changePct;
  const f = ctx.fund;
  const fund = f && f.price != null ? movePctOverSessions(f.snapshot, f.price, 1) : null;
  return typeof stock === "number" && Number.isFinite(stock) && fund != null ? stock - fund : null;
}

const isLong = (ctx: EvaluationContext) => ctx.thesis.direction !== "SHORT";
const setting = (c: Condition, key: string) => c.settings?.[key];
/** "Only on the close" waits for the 16:20 pass, on every measure that offers it. */
const waitsForTheClose = (c: Condition, ctx: EvaluationContext) => setting(c, "close") === true && ctx.session === "INTRADAY";
/** The day in New York, "2026-12-07": one "today" for every named day. */
export const etDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** Our gain from the entry, a short's being a fall. */
function gainFrom(base: number, price: number, ctx: EvaluationContext): number {
  return isLong(ctx) ? ((price - base) / base) * 100 : ((base - price) / base) * 100;
}

export const READERS: Readonly<Record<Watch, Reader>> = {
  price: {
    holds: (c, ctx) => {
      const price = ctx.latestQuote?.price;
      if (price == null || waitsForTheClose(c, ctx)) return false;
      const line = c.variable === "entry" ? (ctx.position?.avgCost ?? null) : c.variable ? variableLevel(c.variable, ctx) : c.value;
      if (line == null || (c.variable === "entry" && line <= 0)) return false;
      return c.is === "above" ? price > line : price < line;
    },
  },

  move: {
    holds: (c, ctx) => {
      const v = c.value;
      const variable = c.variable;
      const price = ctx.latestQuote?.price;
      if (v == null || variable == null || waitsForTheClose(c, ctx)) return false;
      if (c.is === "near") {
        const line = snapshotLevel(variable, ctx);
        if (line == null || line <= 0 || price == null) return false;
        // A high is approached from below: above it counts as on it.
        const off = variable.startsWith("high") ? Math.max(0, ((line - price) / line) * 100) : (Math.abs(price - line) / line) * 100;
        return off <= v;
      }
      if (variable === "entry") {
        const avg = ctx.position?.avgCost;
        // Read at the high since we bought: our best gain since the buy (expert review 1.11-4).
        const at = setting(c, "at") === "peak" ? ctx.position?.peakPrice : price;
        if (avg == null || avg <= 0 || at == null || at <= 0) return false;
        const gain = gainFrom(avg, at, ctx);
        return c.is === "above" ? gain >= v : gain <= -v;
      }
      // Down from the 20-day high: how far under it the price is now (a dip inside a run-up, expert review 1.16).
      if (variable === "high20" && c.is === "below") {
        const high = snapshotLevel(variable, ctx);
        if (high == null || high <= 0 || price == null) return false;
        return ((high - price) / high) * 100 >= v;
      }
      if (variable === "peak") {
        const peak = ctx.position?.peakPrice;
        if (peak == null || peak <= 0 || price == null) return false;
        const trail = trailFireLevel(v, { peak, isLong: isLong(ctx) });
        if (trail == null) return false;
        return isLong(ctx) ? price <= trail : price >= trail;
      }
      const move = MOVE_FROM[variable]?.(ctx) ?? null;
      if (move == null) return false;
      return c.is === "above" ? move >= v : move <= -v;
    },
  },

  market: {
    holds: (c, ctx) => {
      const move = ctx.market?.changePct;
      if (move == null || c.value == null) return false;
      return c.is === "above" ? move >= c.value : move <= -c.value;
    },
  },

  market_turn: {
    // Read on the close: SPY's daily closes, today's close last.
    holds: (c, ctx) => {
      const closes = ctx.market?.closes;
      if (ctx.session === "INTRADAY" || !closes || c.value == null) return false;
      return marketTurned(closes, c.value);
    },
  },

  volume: {
    holds: (c, ctx) => {
      const ratio = ctx.indicators ? volumeRatio(ctx.indicators, ctx.today?.volume, ctx.now) : null;
      return ratio != null && c.value != null && ratio >= c.value;
    },
  },

  strength: {
    holds: (c, ctx) => {
      const window = setting(c, "window");
      const rs = ctx.indicators?.rsVsSpy[window === "1M" || window === "6M" ? window : "3M"];
      return rs != null && c.value != null && rs >= c.value;
    },
  },

  gap: {
    holds: (c, ctx) => {
      const snap = ctx.indicators;
      const minPct = c.value;
      if (!snap || minPct == null) return false;
      const prevClose = ctx.latestQuote?.prevClose;
      const open = ctx.today?.open;
      if (open != null && prevClose != null && prevClose > 0 && ((open - prevClose) / prevClose) * 100 >= minPct) return true;
      return snap.gaps.some((g) => g.sessionsAgo < 1 && g.pct >= minPct);
    },
  },

  trend: {
    // The snapshot's direction over the last month; a snapshot written before it kept one reads false.
    holds: (c, ctx) => {
      const slope = ctx.indicators?.smaSlope?.[c.variable === "sma200" ? 200 : 50];
      return c.is === "above" ? slope === "RISING" : c.is === "below" ? slope === "FALLING" : false;
    },
  },

  higher_low: {
    // The morning chart's higher low, as far above its 60-day low as asked; gone the moment the price trades under it.
    holds: (c, ctx) => {
      const f = ctx.indicators?.flush;
      const hl = f?.higherLow;
      const price = ctx.latestQuote?.price;
      if (!f || !hl || c.value == null || f.low.price <= 0) return false;
      if (price != null && price < hl.price) return false;
      return ((hl.price - f.low.price) / f.low.price) * 100 >= c.value;
    },
  },

  fund: {
    // The fund's price against its own average, read as the stock's own price is against its average (`variableLevel`).
    holds: (c, ctx) => {
      const f = ctx.fund;
      if (!f || waitsForTheClose(c, ctx)) return false;
      const period = c.variable === "sma50" ? 50 : c.variable === "sma200" ? 200 : c.variable === "sma20" ? 20 : null;
      const line = period ? f.snapshot.sma[period] : null;
      const price = f.price ?? f.snapshot.closes.at(-1) ?? null;
      if (line == null || price == null) return false;
      return c.is === "above" ? price > line : c.is === "below" ? price < line : false;
    },
  },

  group_move: {
    // The stock's move on the day (the quote's, the close's on the close pass) less its group fund's, in points.
    holds: (c, ctx) => {
      const against = moveAgainstGroup(ctx);
      if (against == null || c.value == null) return false;
      return c.is === "above" ? against >= c.value : c.is === "below" ? against <= -c.value : false;
    },
  },

  report: {
    holds: (c, ctx) => {
      if (c.value == null) return false;
      if (c.is === "before") {
        // 0 = reports today: a before-open print has happened, an after-close one is tonight.
        const next = ctx.upcomingEarnings;
        // Once per report: a report this trigger has fired for doesn't hold, as a fired filing doesn't.
        if (!next || ctx.firedReports?.includes(next.reportDate)) return false;
        const days = daysUntilReport(next, ctx.now);
        return days >= 0 && days <= c.value;
      }
      const r = ctx.earnings;
      if (!r || r.epsActual == null) return false;
      // Once per report, as the heads-up: one it remembers, or one it fired on since it traded, doesn't hold.
      if (ctx.firedReports?.includes(r.reportDate)) return false;
      if (ctx.firedAt && etDay(ctx.firedAt) >= reactionDay(r)) return false;
      return withinDaysAfterReport(r, c.value, ctx.now);
    },
    readsReport: (c) => c.is === "before",
    oncePerEvent: () => true,
    reportOf: (c, ctx) => (c.is === "before" ? (ctx.upcomingEarnings?.reportDate ?? null) : ctx.earnings?.epsActual != null ? ctx.earnings.reportDate : null),
  },

  filing: {
    // A matching filing this trigger hasn't fired on yet.
    holds: (c, ctx) => {
      const v = c.variable;
      if (!v) return false;
      const rule = v.startsWith("tier:")
        ? { tier: v === "tier:RED" ? ("RED" as const) : ("MATERIAL" as const) }
        : v.startsWith("item:")
          ? { items: [v.slice(5)] }
          : { forms: [v.slice(5)] };
      return unfiredMatches(rule, ctx.filings, ctx.firedFilings).length > 0;
    },
    oncePerEvent: () => true,
  },

  note: {
    // A high note on the stock, written since this trigger last fired: one review per note.
    holds: (_c, ctx) => (ctx.notes ?? []).some((n) => ctx.firedAt == null || n.createdAt.getTime() > ctx.firedAt.getTime()),
    oncePerEvent: () => true,
  },

  insiders: {
    holds: (c, ctx) => {
      const buys = ctx.indicators?.insiderBuys;
      if (!buys || c.value == null) return false;
      return insiderCluster(buys, num(setting(c, "days")) ?? 30, ctx.now).buyers >= c.value;
    },
  },

  repeat: {
    // Counted from the last actual review; a thesis nobody has looked at is due now.
    holds: (c, ctx) => {
      const last = ctx.thesis.lastReviewedAt ?? ctx.thesis.createdAt;
      return c.value != null && (ctx.now.getTime() - last.getTime()) / DAY >= c.value;
    },
  },

  from_date: {
    opens: (c, eventDate) =>
      c.variable === "event" && c.is === "before" && c.value != null ? new Date(eventDate.getTime() - c.value * DAY).toISOString().slice(0, 10) : null,
    holds: (c, ctx) => {
      // A named day: true from that day on in New York, so it fires once.
      const day = namedDayOf(c);
      if (day) return etDay(ctx.now) >= day;
      if (c.value == null) return false;
      if (c.variable === "buy") {
        // Trading days from the fill, the buy's own day 0; a watch can carry it ahead of one. A far end shuts it ("the first 3").
        const opened = ctx.position?.openedAt;
        if (opened == null) return false;
        const sessions = tradingDaysBetween(opened, ctx.now);
        const farEnd = afterBuyUntilOf(c);
        return sessions >= c.value && (farEnd == null || sessions <= farEnd);
      }
      const event = ctx.thesis.catalystDate;
      if (c.variable !== "event" || !event) return false;
      const daysUntil = (event.getTime() - ctx.now.getTime()) / DAY;
      // A near end shuts the window that many days before the day: "70 to 21 days before" is false at 21.
      const until = untilOf(c) ?? 0;
      return c.is === "before" ? daysUntil >= 0 && daysUntil <= c.value && (until === 0 || daysUntil > until) : -daysUntil >= c.value;
    },
  },
};

/**
 * "Up to `value` trading days after the report": counted in sessions from the first one that traded it, the report
 * day before the open, the next session after the close. A report not yet out (no EPS) is none.
 */
export function withinDaysAfterReport(r: Pick<EarningsReport, "reportDate" | "hour" | "epsActual">, value: number, now: Date): boolean {
  if (r.epsActual == null) return false;
  const first = reactionDay(r);
  if (etDay(now) < first) return false;
  return tradingDaysBetween(new Date(`${first}T17:00:00Z`), now) <= value;
}

/** The report a fire of this condition is for, as YYYY-MM-DD: the next one for a heads-up, the last one after it. Null when it reads none. */
export function reportFiredFor(p: When, ctx: EvaluationContext): string | null {
  const w = shapeOf(p);
  if (w == null) return null;
  for (const c of conditionsOf(w)) {
    const date = READERS[c.watch].reportOf?.(c, ctx);
    if (date) return date;
  }
  return null;
}

export function whenHolds(w: When, ctx: EvaluationContext): boolean {
  if (!isGroup(w)) return READERS[w.watch].holds(w, ctx);
  return w.conditions.every((x) => whenHolds(x, ctx));
}

/** The condition shape's answers to `shouldFire`'s two questions, read off the catalog. */
export const SHAPE_CHECKER: Checker = {
  holds: (p, ctx) => {
    const w = shapeOf(p);
    return w != null && whenHolds(w, ctx);
  },
  readsUpcomingReport: (p) => {
    const w = shapeOf(p);
    return w != null && conditionsOf(w).some((c) => READERS[c.watch].readsReport?.(c) === true);
  },
  oncePerEvent: (p) => {
    const w = shapeOf(p);
    return w != null && conditionsOf(w).some((c) => READERS[c.watch].oncePerEvent?.(c) === true);
  },
};
