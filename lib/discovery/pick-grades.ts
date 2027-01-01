/**
 * How a discovery agent's picks did (expert review 5.9-11): each pick's
 * return held 5, 20 and 60 trading days, against the S&P (SPY) held the same
 * days. The way Danelfin proves its score: every pick against the market
 * after a fixed time. Pure; read from the stored daily prices (`DailyPrice`)
 * by ./pick-grades-load.ts.
 *
 * - **Bought at:** the open of the first session that opens after the pick,
 *   the first price we could have paid (a 9:00 AM pick buys that day's
 *   9:30 open; a pick during or after the session, the next day's).
 * - **Sold at:** the close of the h-th session held, the buy's day counted
 *   (5 days held: the buy's open to the close 4 sessions later).
 * - **The S&P:** SPY over the same sessions. Its dates are the market's
 *   calendar, so a session SPY hasn't stored yet is "not yet".
 *
 * The stocks an agent looked at and turned down are graded the same way, kept
 * apart from its picks. Each grade is also taken against the stock's industry
 * fund over the same sessions (`gradeAgainstFund`).
 *
 * The same bars say how a stock and the S&P moved since a day or a pass
 * (`lastCloseAt`, `moveSince`, `moveBetween`): from the last close the moment
 * could have known. A move that starts from an actual price takes the S&P's at
 * the same minute instead (`loadSpyAt`, lib/market-data/spy-at.ts).
 */
import { etDateOf, etMinutesOf } from "@/lib/market-data/intraday-window";
import { sessionCloseHour } from "@/lib/market-hours";

export const GRADE_HORIZONS = [5, 20, 60] as const;
export type Horizon = (typeof GRADE_HORIZONS)[number];

/** One stored daily bar. */
export interface DayBar {
  date: string; // YYYY-MM-DD, New York
  open: number;
  close: number;
}

/** A pick's result at one horizon. Returns are fractions (0.05 = +5%). */
export type HorizonGrade =
  | { status: "graded"; ret: number; spy: number; excess: number; soldOn: string }
  | { status: "not_yet"; dueOn: string | null }
  | { status: "no_price" };

/** A result against the stock's industry fund: graded as against the S&P (`spy` holds the fund's return), or which of the two it needs is missing. */
export type FundHorizonGrade = HorizonGrade | { status: "no_fund"; missing: "classification" | "bars" };

export interface PickGrade<H extends number = Horizon> {
  /** The session it was bought at, or null when that session hasn't come or has no price. */
  boughtOn: string | null;
  horizons: Record<H, HorizonGrade>;
}

const OPEN_MINUTES = 9 * 60 + 30;

/** The last close a moment could have known: the newest stored session whose bell had rung by then (1:00 PM ET on a half day); null with none. */
export function lastCloseAt(bars: readonly DayBar[], at: Date): DayBar | null {
  const day = etDateOf(at);
  const closed = etMinutesOf(at) >= sessionCloseHour(day) * 60;
  for (let i = bars.length - 1; i >= 0; i--) if (bars[i].date < day || (closed && bars[i].date === day)) return bars[i];
  return null;
}

/** The move from one price to another, a fraction (0.05 = +5%); null without both. */
export function moveFrom(then: number | null | undefined, now: number | null | undefined): number | null {
  return then != null && then > 0 && now != null && now > 0 ? now / then - 1 : null;
}

/** How bars moved from the last close a moment knew to a price now, a fraction; null without both. */
export function moveSince(bars: readonly DayBar[], from: Date, now: number | null | undefined): number | null {
  return moveFrom(lastCloseAt(bars, from)?.close, now);
}

/** How bars moved from the last close one moment knew to the last close another knew, a fraction (0.05 = +5%); null without both. */
export function moveBetween(bars: readonly DayBar[], from: Date, to: Date): number | null {
  return moveSince(bars, from, lastCloseAt(bars, to)?.close);
}

/** The first session whose open is at or after the pick, from the market's calendar (SPY's dates, ascending); -1 when it hasn't come. */
export function entryIndex(pickedAt: Date, calendar: readonly string[]): number {
  const day = etDateOf(pickedAt);
  const beforeOpen = etMinutesOf(pickedAt) < OPEN_MINUTES;
  return calendar.findIndex((d) => (beforeOpen ? d >= day : d > day));
}

/** The calendar day before a date (YYYY-MM-DD). */
function dayBefore(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** A weekday guess at the session h−1 after a date, for "not yet" when the calendar runs out (holidays aside). */
function weekdaysAfter(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  let left = n;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) left--;
  }
  return d.toISOString().slice(0, 10);
}

/**
 * One pick's grade at every horizon (5, 20 and 60 days unless the caller names
 * its own). `stock` and `spy` are the stored bars, ascending by date. A stock with no bar on the buy's day has no price; one
 * missing the sell's day (a halt, a delisting) is sold at its last close
 * before it.
 */
export function gradePick(pickedAt: Date, stock: readonly DayBar[], spy: readonly DayBar[]): PickGrade;
export function gradePick<H extends number>(pickedAt: Date, stock: readonly DayBar[], spy: readonly DayBar[], days: readonly H[]): PickGrade<H>;
export function gradePick(pickedAt: Date, stock: readonly DayBar[], spy: readonly DayBar[], days: readonly number[] = GRADE_HORIZONS): PickGrade<number> {
  const calendar = spy.map((b) => b.date);
  const i = entryIndex(pickedAt, calendar);
  const horizons = {} as Record<number, HorizonGrade>;
  if (i < 0) {
    // The buy's session hasn't come: due dates counted from its weekday (the pick's day before the open, if a weekday; else the next one).
    const day = etDateOf(pickedAt);
    const next = weekdaysAfter(etMinutesOf(pickedAt) < OPEN_MINUTES ? dayBefore(day) : day, 1);
    for (const h of days) horizons[h] = { status: "not_yet", dueOn: weekdaysAfter(next, h - 1) };
    return { boughtOn: null, horizons };
  }
  const boughtOn = calendar[i];
  const buy = stock.find((b) => b.date === boughtOn);
  for (const h of days) {
    const j = i + h - 1;
    if (j >= calendar.length) {
      const last = calendar[calendar.length - 1];
      horizons[h] = { status: "not_yet", dueOn: weekdaysAfter(last, j - (calendar.length - 1)) };
      continue;
    }
    const soldOn = calendar[j];
    const sell = [...stock].reverse().find((b) => b.date <= soldOn && b.date >= boughtOn);
    if (!buy || !sell || !(buy.open > 0) || !(spy[i].open > 0)) {
      horizons[h] = { status: "no_price" };
      continue;
    }
    const ret = sell.close / buy.open - 1;
    const spyRet = spy[j].close / spy[i].open - 1;
    horizons[h] = { status: "graded", ret, spy: spyRet, excess: ret - spyRet, soldOn };
  }
  return { boughtOn: buy ? boughtOn : null, horizons };
}

/**
 * A grade taken again against the stock's industry fund, bought and sold the
 * same sessions. `fund` is the fund's stored bars, null for a stock with no
 * classification; a fund missing either session's bar is not graded, and the
 * S&P never stands in for it. A horizon not graded yet stays as it is.
 */
export function gradeAgainstFund<H extends number>(grade: PickGrade<H>, fund: readonly DayBar[] | null): Record<H, FundHorizonGrade> {
  const out = {} as Record<H, FundHorizonGrade>;
  for (const h of Object.keys(grade.horizons).map(Number) as H[]) {
    const g: HorizonGrade = grade.horizons[h];
    if (g.status !== "graded") {
      out[h] = g;
      continue;
    }
    const buy = fund?.find((b) => b.date === grade.boughtOn);
    const sell = fund?.find((b) => b.date === g.soldOn);
    if (!fund) out[h] = { status: "no_fund", missing: "classification" };
    else if (!buy || !sell || !(buy.open > 0)) out[h] = { status: "no_fund", missing: "bars" };
    else {
      const fundRet = sell.close / buy.open - 1;
      out[h] = { status: "graded", ret: g.ret, spy: fundRet, excess: g.ret - fundRet, soldOn: g.soldOn };
    }
  }
  return out;
}

/** An agent's picks at one horizon: how many are graded, how many beat the S&P, the average excess and return. */
export interface HorizonSummary {
  graded: number;
  beat: number;
  /** Mean of (pick − S&P), a fraction; null with none graded. */
  avgExcess: number | null;
  avgReturn: number | null;
}

export function summarize(grades: readonly { horizons: Record<Horizon, FundHorizonGrade> }[]): Record<Horizon, HorizonSummary>;
export function summarize<H extends number>(grades: readonly { horizons: Record<H, FundHorizonGrade> }[], days: readonly H[]): Record<H, HorizonSummary>;
export function summarize(grades: readonly { horizons: Record<number, FundHorizonGrade> }[], days: readonly number[] = GRADE_HORIZONS): Record<number, HorizonSummary> {
  const out = {} as Record<number, HorizonSummary>;
  for (const h of days) {
    const done = grades.map((g) => g.horizons[h]).filter((x): x is Extract<HorizonGrade, { status: "graded" }> => x.status === "graded");
    const n = done.length;
    out[h] = {
      graded: n,
      beat: done.filter((x) => x.excess > 0).length,
      avgExcess: n ? done.reduce((s, x) => s + x.excess, 0) / n : null,
      avgReturn: n ? done.reduce((s, x) => s + x.ret, 0) / n : null,
    };
  }
  return out;
}

const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`;

/** The line over an agent's picks: per horizon, how many beat the S&P (or the benchmark named) of those graded, and the average by how much. Its sheet on the Agents page says it. */
export function summaryLine(count: number, summary: Record<Horizon, HorizonSummary>, against = "the S&P", nouns: readonly [string, string] = ["pick", "picks"]): string {
  const parts = GRADE_HORIZONS.map((h) => {
    const s = summary[h];
    if (!s.graded) return `${h} days: none graded yet`;
    return `${h} days: ${s.beat} of ${s.graded} beat it, ${pct(s.avgExcess ?? 0)} on average`;
  });
  return `${count} ${nouns[count === 1 ? 0 : 1]} against ${against} · ${parts.join(" · ")}`;
}
