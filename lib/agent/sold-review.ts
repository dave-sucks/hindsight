/**
 * sold-review.ts — a stock we sold gets looked at once more (DAV-240).
 *
 * Dave's shape, 2026-09-22: *"post-selling, the stock should be reviewed in
 * the following daily run to decide what to do with it — keep watching, keep
 * watching with some triggers, etc."*
 *
 * So: a sale joins the next daily run's work list with the sale's own facts,
 * and the run answers with the verbs it already has (SOLD_ONE_REVIEW's
 * guidance, lib/agent/situations.ts). Keep watching with a
 * re-entry level; keep watching on a review cadence; keep watching with
 * nothing (legal, and it costs nothing); or let it go. Every one of those is
 * an ordinary `update_thesis` — no new predicate, no new quoting job, no
 * account-level "since sale" rules, and nothing here refuses anything.
 *
 * Why it is needed at all: every sale retires the thesis as SOLD
 * (`closeThesisForPosition`, lib/proposals/thesis-flips.ts), and code never
 * puts a sold stock back on watch itself, so this review is the one place that
 * decides. Before it, 163 stocks had been sold and 9 had ever come back.
 *
 * SMMT is the case. Sold 2026-09-21 at $16.92 for +$1,157.94 (+17.9%) on a
 * protective stop, eight weeks before the November 14 PDUFA it was bought
 * for. Its catalyst is still ahead. Nothing watches it.
 *
 * The line says the sale plainly (expert review 3.5-7): the day, the price,
 * the result, who or what sold it in words ("its floor sold it", "you sold
 * it"), and what the stock and the S&P have done since, from the stored daily
 * closes (no new quote). KEYS, Dec 3: "Sold 3 days ago … on a manual" told
 * the analyst neither who sold it nor whether the sale had been right.
 *
 * The sale itself (its shares, day, price and what the position made, trims
 * included) is the position's writer's (soldPositionWords,
 * lib/agent/position-line.ts), the same words get_stocks' history says it in.
 *
 * Pure: the sale's own numbers and the closes it is handed, no DB, no clock
 * beyond `now`.
 */

import { soldPositionWords, type SoldFacts } from "@/lib/agent/position-line";
import { isNotelessEdit } from "@/lib/agent/no-note";

/**
 * How recently a sale has to be to still be this run's question. Also the
 * window `record_thesis` uses to chain a re-mint to its prior exit — one
 * definition of "recently sold", not two.
 */
export const RECENTLY_SOLD_WINDOW_DAYS = 14;

export interface SoldReview {
  /** The sale in plain words: when, at what price, the result, why, a catalyst still ahead. */
  text: string;
  /** YYYY-MM-DD of the exit. */
  soldOn: string;
  daysAgo: number;
}

/** The daily closes a since-the-sale line reads (an IndicatorSnapshot's). */
export interface SoldCloses {
  /** YYYY-MM-DD of the newest close. */
  asOf: string;
  /** Oldest first. */
  closes: number[];
  /** Each close's session date, same order; absent on old snapshots. */
  dates?: string[];
}

/** "YYYY-MM-DD" of an instant, Eastern. */
const etDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
/** "Nov 30" from "2026-11-30". */
const shortDay = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const signedPct = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}%`;

/**
 * Who or what sold it, in words: the close's reason and who sent the sale
 * (Order.closeSource: "user", "agent", "price_monitor").
 */
export function soldByWords(closeReason: string | null, closeSource: string | null | undefined): string | null {
  if (closeSource === "user") return "you sold it";
  if (closeReason === "STOP") return "its floor sold it";
  if (closeReason === "TARGET") return "a sale trigger took the profit";
  if (closeReason === "TIME") return "its time limit sold it";
  if (closeSource === "agent") return "the analyst sold it";
  return null;
}

/**
 * "Since: the stock +3.6% from the sale price, the S&P +0.8% from its Nov 27
 * close (to the Dec 2 close)." Null when no session has closed since the sale
 * or the closes are missing. The S&P is measured from its last close before
 * the sale's day, so the market's move on that day counts too.
 */
export function sinceSaleLine(input: { soldAt: Date; exitPrice: number | null; stock?: SoldCloses | null; spy?: SoldCloses | null }): string | null {
  const { stock, spy, exitPrice } = input;
  const saleDay = etDay(input.soldAt);
  if (!stock || !stock.closes.length || !(stock.asOf > saleDay) || exitPrice == null || !(exitPrice > 0)) return null;
  const parts = [`the stock ${signedPct((stock.closes[stock.closes.length - 1] / exitPrice - 1) * 100)} from the sale price`];
  if (spy?.dates && spy.dates.length === spy.closes.length && spy.closes.length) {
    let from = -1;
    for (let i = 0; i < spy.dates.length; i++) if (spy.dates[i] < saleDay) from = i;
    const to = spy.closes.length - 1;
    if (from >= 0 && from < to) parts.push(`the S&P ${signedPct((spy.closes[to] / spy.closes[from] - 1) * 100)} from its ${shortDay(spy.dates[from])} close`);
  }
  return `Since: ${parts.join(", ")} (to the ${shortDay(stock.asOf)} close).`;
}

/**
 * Whether a run has answered a sale, from the thesis's Activity rows newest first (UPDATED, REVIEWED, STATUS_CHANGED):
 * one written after the close. The close's own bookkeeping lands in the same second as the close; an Auto trade's
 * write-up (tactical-run.ts) can land after the sale fills, and it describes the sale, so it is not the look back; a
 * change saved with no note is no answer either.
 */
export function saleAnswered(
  closedAt: Date | null,
  updates: ReadonlyArray<{ timestamp: Date; fieldChanges?: unknown; run?: { parameters?: unknown } | null }>,
): boolean {
  const last = updates.find((u) => (u.run?.parameters as { autoTrade?: unknown } | null | undefined)?.autoTrade !== true && !isNotelessEdit(u.fieldChanges));
  return !!(last && closedAt && new Date(last.timestamp).getTime() > closedAt.getTime() + 5_000);
}

export function soldReview(input: {
  ticker: string;
  status: string;
  retiredReason: string | null;
  closedAt: Date | null;
  /** Why the sale happened — STOP, TARGET, MANUAL, … */
  closeReason: string | null;
  /** Who sent the sale: "user", "agent" or "price_monitor" (the closing order's closeSource). */
  closeSource?: string | null;
  /** The stock's and the S&P's daily closes, for what each has done since. */
  stockCloses?: SoldCloses | null;
  spyCloses?: SoldCloses | null;
  /** The sold position, the one its orders name; null when none is linked. Said by the position's writer (position-line.ts). */
  sale: SoldFacts | null;
  /** The event the thesis was bought for, when it had one. */
  catalystDate: Date | null;
  /**
   * True once a run has answered — any UPDATED / REVIEWED / STATUS_CHANGED
   * row after the close. The close's own bookkeeping (CLOSED,
   * PROPOSAL_APPROVED) lands in the same second and is not an answer.
   */
  answered: boolean;
  now: Date;
  windowDays?: number;
}): SoldReview | null {
  if (input.status !== "RETIRED" || input.retiredReason !== "SOLD") return null;
  if (!input.closedAt || input.answered) return null;

  const ms = input.now.getTime() - input.closedAt.getTime();
  if (ms < 0) return null;
  const daysAgo = Math.floor(ms / 86_400_000);
  if (daysAgo > (input.windowDays ?? RECENTLY_SOLD_WINDOW_DAYS)) return null;

  // The sale in the position's words (soldPositionWords): its shares, day, price and what the position made.
  const sold = input.sale ? soldPositionWords(input.sale) : `sold ${shortDay(etDay(input.closedAt))}`;
  const by = soldByWords(input.closeReason, input.closeSource);
  const why = by ? `; ${by}` : "";
  const since = sinceSaleLine({ soldAt: input.closedAt, exitPrice: input.sale?.closePrice ?? null, stock: input.stockCloses, spy: input.spyCloses });
  const catalyst =
    input.catalystDate && input.catalystDate.getTime() > input.now.getTime()
      ? ` Its catalyst is still ahead — ${input.catalystDate.toISOString().slice(0, 10)}.`
      : "";

  return {
    soldOn: input.closedAt.toISOString().slice(0, 10),
    daysAgo,
    text: `${sold.charAt(0).toUpperCase()}${sold.slice(1)}${why}.${since ? ` ${since}` : ""}${catalyst}`,
  };
}
