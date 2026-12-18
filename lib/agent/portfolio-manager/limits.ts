/**
 * The account runs' budget (the Portfolio Manager, the look back and the desk review, the
 * runs whose record's subject is the account): how much they send to research
 * in a run, never what they may decide (expert review 5.7, gap g-pm-caps).
 *
 *   - NEW_STOCKS_A_RUN stocks nobody covers sent to research a run (each is
 *     a Writer run; ER-129).
 *
 * They read every stock, held or watched, as any agent does: the cap of 8
 * watched stocks a run was deleted on the owner's call (ER-127, Dec 10, 2026).
 *
 * Their trades have no count of their own: the owner's settings (each
 * analyst's trade size, most in one stock, stocks held at once), the cash
 * and the owner's approval switch are their limits, as for every agent (5.7-9).
 * They may write a note on any stock (5.7-6).
 */

/** Stocks no analyst holds or watches that a run may send to research. */
export const NEW_STOCKS_A_RUN = 3;

/** A run across the whole account with no analyst of its own: its record's subject is the account (the Portfolio Manager, the look back, the desk review). */
export const isAccountRun = (ctx: { subject?: string }) => ctx.subject === "account";

/** Why a run that has sent `sent` can't send one more stock nobody covers to research, or null. dispatch_thesis_research asks, with the new stocks this run's Writers were sent. */
export function newStockRefusal(sent: string[], ticker: string): string | null {
  return sent.length >= NEW_STOCKS_A_RUN && !sent.includes(ticker)
    ? `You have sent ${NEW_STOCKS_A_RUN} new stocks to research this run, the most a run may (${sent.join(", ")}). Name $${ticker} in your write-up, for your next run.`
    : null;
}
