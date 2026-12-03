/**
 * Expert review 4.1 (Dec 3, 2026): a risk-off market halves a buy as a cautious
 * one does, and open risk is a fact with no cap named (docs/guide/deep-dives/
 * sizing-and-limits.md). Each old text in the morning run's instructions, then the new.
 */
export const REVIEW_4_1_TEXT: ReadonlyArray<readonly [string, string]> = [
  ["the account's open risk against the 6% cap — read both before any buy.", "the account's open risk — read both before any buy."],
  [
    "**Risk-off** (SPY more than 1% under its 200-day): only event-driven",
    "**Risk-off** (SPY more than 1% under its 200-day): place_trade halves the size here too; only event-driven",
  ],
];

/** The text with the review's rewrites applied. */
export function withReview41(text: string): string {
  return REVIEW_4_1_TEXT.reduce((t, [was, is]) => {
    if (!t.includes(was)) throw new Error(`the morning run's text has no "${was.slice(0, 40)}"`);
    return t.split(was).join(is);
  }, text);
}
