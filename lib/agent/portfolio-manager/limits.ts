/**
 * The account runs' budgets (the Portfolio Manager and the look back, the
 * runs whose record's subject is the account), held in code like the five web
 * searches every run has: how much they read and research in a run, never
 * what they may decide (expert review 5.7, gap g-pm-caps).
 *
 *   - get_theses: any holding, and WATCHES_A_RUN other stocks a run, read as
 *     a row or in full (`watchBudget`), counted as before the one schema: any
 *     stock asked for by name that we don't hold. Lines are not counted. The
 *     owner's to keep, change or delete (ER-127).
 *   - NEW_STOCKS_A_RUN stocks nobody covers sent to research a run (each is
 *     a Writer run; ER-129).
 *
 * Their trades have no count of their own: the owner's settings (each
 * analyst's trade size, most in one stock, stocks held at once), the cash
 * and the owner's approval switch are their limits, as for every agent (5.7-9).
 * They may write a note on any stock (5.7-6).
 */

/** Watched stocks an account run may read as a row or in full, a run (ER-127). */
export const WATCHES_A_RUN = 8;
/** Stocks no analyst holds or watches that a run may send to research. */
export const NEW_STOCKS_A_RUN = 3;

/** A run across the whole account with no analyst of its own: its record's subject is the account (the Portfolio Manager, the look back). */
export const isAccountRun = (ctx: { subject?: string }) => ctx.subject === "account";

const asked = new WeakMap<object, Set<string>>();

/**
 * The stocks of this read the run's budget leaves room for, as before the one
 * schema (`managerPick`): every stock held, every one already read this run,
 * and any other while fewer than WATCHES_A_RUN have been. Any stock not held
 * counts, watched or not. `note` names the ones left out; `refused` is the
 * answer when none came back.
 */
export function watchBudget(
  ctx: object,
  tickers: readonly string[],
  held: ReadonlySet<string>,
): { kept: string[]; left: string[]; note?: string; refused?: string } {
  const seen = asked.get(ctx) ?? new Set<string>();
  asked.set(ctx, seen);
  const want = [...new Set(tickers.map((t) => t.trim().toUpperCase()).filter(Boolean))];
  const kept = want.filter((t) => held.has(t) || seen.has(t) || (seen.size < WATCHES_A_RUN && !!seen.add(t)));
  const left = want.filter((t) => !kept.includes(t));
  if (left.length === 0) return { kept, left };
  if (kept.length === 0) return { kept, left, refused: `Not returned: ${left.join(", ")}. You have asked about your ${WATCHES_A_RUN} watched stocks for this run. Decide from what you have.` };
  return { kept, left, note: `Not returned: ${left.join(", ")}. The limit is ${WATCHES_A_RUN} watched stocks a run.` };
}

/** Why a run that has sent `sent` can't send one more stock nobody covers to research, or null. dispatch_thesis_research asks, with the new stocks this run's Writers were sent. */
export function newStockRefusal(sent: string[], ticker: string): string | null {
  return sent.length >= NEW_STOCKS_A_RUN && !sent.includes(ticker)
    ? `You have sent ${NEW_STOCKS_A_RUN} new stocks to research this run, the most a run may (${sent.join(", ")}). Name $${ticker} under "What the account needs" in your write-up.`
    : null;
}
