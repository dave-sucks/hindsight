/**
 * periods.ts — the account's day, week, month, year and whole life, worked out
 * one way for every reader: the dashboard header (components/dashboard/
 * DashboardClient.tsx) and the portfolio snapshot every agent reads
 * (snapshot.ts) both call `periodChange` on the curves `accountCurves` builds.
 * Before, the header worked the week, month and year out in the page and the
 * snapshot had none of them.
 *
 * The P&L is net of deposits (contributions.ts): a window's dollars are the
 * deposit-adjusted curve's last point less its first, so money put in or taken
 * out inside the window never reads as a gain or a loss. A window that reaches
 * back to the account's first day is the whole account (inception.ts): its
 * dollars are value − net contributed, the same as "since the start".
 *
 * Pure: the page and the server import it alike.
 */
import { alignFundingToEquity, depositAdjustedPnlCurve, type FundingEvent } from "@/lib/portfolio/contributions";
import { windowReachesInception } from "@/lib/portfolio/inception";
import { oneDayWindow } from "@/lib/portfolio/one-day-window";
import { etDateOf, etInstant } from "@/lib/market-data/intraday-window";

export const PERIODS = ["1D", "1W", "1M", "1Y", "Max"] as const;
export type Period = (typeof PERIODS)[number];

/** How far back each period reaches, in days. */
export const PERIOD_DAYS: Record<Period, number> = { "1D": 1, "1W": 7, "1M": 30, "1Y": 365, Max: 99999 };

type Point = { date: string; value: number };

/** The broker's record of the account's value, daily over its life and every 15 minutes over the last week, and its deposits and withdrawals. */
export interface AccountHistory {
  daily: { date: string; equity: number }[];
  intraday: { date: string; equity: number }[];
  /** Deposits and withdrawals (Alpaca's CSD and CSW); none on a paper account. */
  funding: FundingEvent[];
}

/** The account's value and its P&L net of deposits, daily and at 15 minutes. A curve with fewer than two points is empty. */
export interface AccountCurves {
  equity: Point[];
  pnl: Point[];
  intradayEquity: Point[];
  intradayPnl: Point[];
}

/** The history with its newest point at the snapshot's value, so the curves end at the header's Balance. */
function endingAt<T extends { equity: number }>(history: T[], value: number | null | undefined): T[] {
  if (value == null || history.length === 0) return history;
  return [...history.slice(0, -1), { ...history[history.length - 1], equity: value }];
}

/**
 * The 1D chart's "Prev": the point it measures the day from (oneDayWindow's
 * first, the prior session's close), set to the curve's last point less the
 * snapshot's day. So Prev is the account at the prior close at the app's
 * prices, not the broker's mark, and the line moves by exactly the header's
 * 1D: a deposit or withdrawal posted today is in the last point and not in
 * the day, so it never shows as a move. Only when the curve's newest day is
 * the snapshot's day and the day is known.
 */
function prevAtTheClose(curve: Point[], day: string | null | undefined, change: number | null | undefined): Point[] {
  if (day == null || change == null || curve.length < 2) return curve;
  const [prior] = oneDayWindow(curve);
  const last = curve[curve.length - 1];
  if (etDateOf(last.date) !== day || etDateOf(prior.date) === day) return curve;
  return curve.map((p) => (p === prior ? { ...p, value: last.value - change } : p));
}

/**
 * The curves every period reads, from the broker's history, ending at the
 * snapshot's value and measuring the day from the prior close at the app's
 * prices. `depositAdjustedPnlCurve` reads the date out of each key, so a
 * 15-minute point's ISO timestamp works unchanged: a deposit lands on its day.
 */
export function accountCurves(
  history: AccountHistory,
  snapshot: { value?: number | null; day?: string | null; dayChange?: number | null } = {},
): AccountCurves {
  const daily = endingAt(history.daily, snapshot.value);
  const intraday = endingAt(history.intraday, snapshot.value);
  // Each deposit dated by the day it shows in the daily curve, which reaches back far enough to see it land. The
  // 15-minute curve starts a week ago: a deposit made before its first point would count from the day it was made.
  const funding = alignFundingToEquity(daily, history.funding);
  const values = (h: { date: string; equity: number }[]) => h.map((p) => ({ date: p.date, value: p.equity }));
  return {
    equity: daily.length >= 2 ? values(daily) : [],
    pnl: daily.length >= 2 ? depositAdjustedPnlCurve(daily, funding) : [],
    intradayEquity: prevAtTheClose(intraday.length >= 2 ? values(intraday) : [], snapshot.day, snapshot.dayChange),
    intradayPnl: prevAtTheClose(intraday.length >= 2 ? depositAdjustedPnlCurve(intraday, funding) : [], snapshot.day, snapshot.dayChange),
  };
}

/**
 * The points a period covers. 1D runs from the previous session's close to
 * now (oneDayWindow), not the last 24 hours; every other period is the points
 * in the last N days. A bare date (the daily series) counts from noon in New
 * York, the same in the browser and on the server, worked out once for the
 * cutoff's day. Fewer than two leaves the curve's last two, so a sparse curve
 * still has a start and an end.
 */
export function inPeriod<T extends { date: string }>(data: T[], period: Period, now: number = Date.now()): T[] {
  if (period === "1D" && data.length > 0) {
    const session = oneDayWindow(data);
    if (session.length > 1) return session;
  }
  const cutoff = now - PERIOD_DAYS[period] * 86_400_000;
  const day = etDateOf(new Date(cutoff));
  const dayIn = etInstant(day, 12 * 60).getTime() >= cutoff;
  const kept = data.filter((d) => (d.date.length <= 10 ? d.date > day || (d.date === day && dayIn) : new Date(d.date).getTime() >= cutoff));
  return kept.length > 1 ? kept : data.slice(-2);
}

/** The curves a period reads: 1D and 1W the 15-minute ones when there are any (Alpaca refuses intraday past about a week), longer periods the daily ones. */
export function curvesFor(period: Period, curves: AccountCurves): { equity: Point[]; pnl: Point[] } {
  const intraday = period === "1D" || period === "1W";
  const equity = intraday && curves.intradayEquity.length > 0 ? curves.intradayEquity : curves.equity;
  const pnl = intraday && curves.intradayPnl.length > 0 ? curves.intradayPnl : curves.pnl.length > 0 ? curves.pnl : equity;
  return { equity, pnl };
}

export interface PeriodChange {
  dollars: number;
  /** The dollars against the account's value at the period's start; against the money put in for the whole account. */
  pct: number;
  /** The period's first point. */
  from: string | null;
  /** The period reaches back to the account's first day: its numbers are the whole account's, the same as since the start. */
  sinceStart: boolean;
  /** The numbers are the whole account's: it reaches the first day, or the curve had fewer than two points. */
  wholeAccount: boolean;
}

/**
 * What the account made over a period, net of deposits. The whole account
 * (a period that reaches back to its first day) is value − net contributed,
 * never the curve's last point less its first: the curve's first point is
 * only zero if every opening dollar has a matching deposit record, and one
 * mis-dated deposit turned that into −$1,592 on a +$6,406 account. Whether a
 * period reaches the first day is measured against the full daily curve,
 * never the 15-minute one, which only reaches back a week.
 */
export function periodChange(
  period: Period,
  curves: AccountCurves,
  account: { totalPnl: number; netContributed: number },
  now: number = Date.now(),
): PeriodChange {
  const { equity, pnl } = curvesFor(period, curves);
  const pnlWindow = inPeriod(pnl, period, now);
  const equityWindow = inPeriod(equity, period, now);
  const sinceStart = windowReachesInception(pnlWindow, curves.pnl.length > 0 ? curves.pnl : pnl);
  const wholeAccount = sinceStart || pnlWindow.length < 2;
  const dollars = wholeAccount ? account.totalPnl : pnlWindow[pnlWindow.length - 1].value - pnlWindow[0].value;
  // The whole account against the money put in; a shorter period against the account's value at its start.
  const base =
    sinceStart || period === "Max"
      ? account.netContributed > 0
        ? account.netContributed
        : (equityWindow[0]?.value ?? 0)
      : (equityWindow[0]?.value ?? account.netContributed);
  return { dollars, pct: base > 0 ? (dollars / base) * 100 : 0, from: pnlWindow[0]?.date ?? null, sinceStart, wholeAccount };
}
