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
 * puts a sold stock back on watch itself, so this look is the one place that
 * decides. Before it, 163 stocks had been sold and 9 had ever come back.
 *
 * SMMT is the case. Sold 2026-09-21 at $16.92 for +$1,157.94 (+17.9%) on a
 * protective stop, eight weeks before the November 14 PDUFA it was bought
 * for. Its catalyst is still ahead. Nothing watches it.
 *
 * Pure: the sale's own numbers, no DB, no clock beyond `now`.
 */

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

const fmt = (n: number) =>
  `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const money = (n: number) =>
  `${n >= 0 ? "+" : "−"}$${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

export function soldReview(input: {
  ticker: string;
  status: string;
  retiredReason: string | null;
  closedAt: Date | null;
  /** Why the sale happened — STOP, TARGET, MANUAL, … */
  closeReason: string | null;
  exitPrice: number | null;
  realizedPnl: number | null;
  realizedPnlPct: number | null;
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

  const when = daysAgo === 0 ? "today" : daysAgo === 1 ? "yesterday" : `${daysAgo} days ago`;
  const at = input.exitPrice != null ? ` at ${fmt(input.exitPrice)}` : "";
  const pnl =
    input.realizedPnl != null
      ? ` for ${money(input.realizedPnl)}${input.realizedPnlPct != null ? ` (${input.realizedPnlPct >= 0 ? "+" : "−"}${Math.abs(input.realizedPnlPct).toFixed(1)}%)` : ""}`
      : "";
  const why = input.closeReason ? ` on a ${input.closeReason.toLowerCase()}` : "";
  const catalyst =
    input.catalystDate && input.catalystDate.getTime() > input.now.getTime()
      ? ` Its catalyst is still ahead — ${input.catalystDate.toISOString().slice(0, 10)}.`
      : "";

  return {
    soldOn: input.closedAt.toISOString().slice(0, 10),
    daysAgo,
    text: `Sold ${when}${at}${pnl}${why}.${catalyst}`,
  };
}
