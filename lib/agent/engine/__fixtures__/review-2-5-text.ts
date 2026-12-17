/**
 * Expert review 2.5 (Dec 4, 2026): the rest of the facts. On the stand-in
 * book (lib/agent/__fixtures__/portfolio-snapshot-standin.ts), a trade
 * waiting for the owner reads in the stock row's words, with when and at
 * what price it was placed and the move since; a sale also the first sale
 * proposed on the holding (2.5-8). Each old text, then the new.
 */
export const REVIEW_2_5_TEXT: ReadonlyArray<readonly [string, string]> = [
  [
    '- Sell 50 shares of BBB, proposed 9 times since Tue, Oct 20 · Analyst Two. Its reason:',
    "- BBB: sell 50 sh, placed Nov 11 09:40 ET at $305.00: -1.6% since, $250 less on these shares; first proposed Oct 20 at $340.00, 9 sales proposed since: -11.8% since, $2,000 less on these shares · Analyst Two. Its reason:",
  ],
  [
    "- Buy 10 shares of CCC, proposed Wed, Nov 11 · Analyst One. Its reason:",
    "- CCC: buy 10 sh, placed Nov 11 09:35 ET at $120.40: +0.5% since, $6 more on these shares · Analyst One. Its reason:",
  ],
];

/** The text with the review's rewrites applied. */
export function withReview25(text: string): string {
  return REVIEW_2_5_TEXT.reduce((t, [was, is]) => t.split(was).join(is), text);
}
