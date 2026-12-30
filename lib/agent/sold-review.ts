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
 * The sale's own facts are the stock's row's: its last sale and who or what sold it (`lastSales`,
 * lib/agent/stock-table-load.ts), and its move and the S&P's since (`sinceStarts`, there too).
 *
 * Pure: no DB, no clock.
 */

import { isNotelessEdit } from "@/lib/agent/no-note";

/**
 * How recently a sale has to be to still be this run's question. Also the
 * window `record_thesis` uses to chain a re-mint to its prior exit — one
 * definition of "recently sold", not two.
 */
export const RECENTLY_SOLD_WINDOW_DAYS = 14;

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
