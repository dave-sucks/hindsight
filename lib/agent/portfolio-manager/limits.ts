/**
 * The Portfolio Manager's budgets, held in code like the five web searches
 * every run has: how much it reads and researches in a run, never what it
 * may decide (expert review 5.7, gap g-pm-caps).
 *
 *   - get_theses: any holding, and WATCHES_A_RUN watched stocks a run.
 *   - NEW_STOCKS_A_RUN stocks nobody covers sent to research a run (each is
 *     a Writer run).
 *   - Its trades always wait for the owner (`isManagerRun` at each trade
 *     tool's approval check), whatever the account's switches say: change
 *     5.7-10, the owner's call, decides whether that stays.
 *
 * Its trades have no count of their own: the owner's settings (each
 * analyst's trade size, most in one stock, stocks held at once), the cash
 * and the owner's approval are its limits, as for every agent (5.7-9). It
 * may write a note on any stock (5.7-6).
 */
import { z } from "zod";

export const WATCHES_A_RUN = 8;
/** Stocks no analyst holds or watches that a run may send to research. */
export const NEW_STOCKS_A_RUN = 1;

export const isManagerRun = (ctx: { runMode?: string }) => ctx.runMode === "PORTFOLIO_MANAGER";

export const managerReadSchema = z.object({
  tickers: z.array(z.string()).describe(`The stocks to get the thesis on. Any stock we own; ${WATCHES_A_RUN} watched stocks a run at most, so name the watches you are weighing a buy on.`),
});

const asked = new WeakMap<object, Set<string>>();

/** The tickers this call gets: every holding asked for, and watches counted against the run. `note` names the ones left out, `refused` says none came back. */
export function managerPick(ctx: object, input: { tickers?: string[] }, held: ReadonlySet<string>): { tickers: string[]; note?: string; refused?: string } {
  const seen = asked.get(ctx) ?? new Set<string>();
  asked.set(ctx, seen);
  const want = [...new Set((input.tickers ?? []).map((t) => t.trim().toUpperCase()).filter(Boolean))];
  if (want.length === 0) return { tickers: [], refused: "Name the stocks by ticker. Every stock we hold and watch is in the stock table above." };
  const tickers = want.filter((t) => held.has(t) || seen.has(t) || (seen.size < WATCHES_A_RUN && seen.add(t)));
  const left = want.filter((t) => !tickers.includes(t));
  if (tickers.length === 0) return { tickers, refused: `Not returned: ${left.join(", ")}. You have asked about your ${WATCHES_A_RUN} watched stocks for this run. Decide from what you have.` };
  return { tickers, ...(left.length ? { note: `Not returned: ${left.join(", ")}. The limit is ${WATCHES_A_RUN} watched stocks a run.` } : {}) };
}

/** Why a run that has sent `sent` can't send one more stock nobody covers to research, or null. dispatch_thesis_research asks, with the new stocks this run's Writers were sent. */
export function newStockRefusal(sent: string[], ticker: string): string | null {
  return sent.length >= NEW_STOCKS_A_RUN && !sent.includes(ticker)
    ? `You have sent your ${NEW_STOCKS_A_RUN} new stock to research for this run (${sent.join(", ")}). Name $${ticker} under "What the account needs" in your write-up.`
    : null;
}
