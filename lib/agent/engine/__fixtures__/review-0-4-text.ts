/**
 * Expert review 0.4 (Dec 3, 2026): on a day the whole market flushes, the
 * Portfolio Manager doesn't push to clear the book; its write-up names what
 * it would sell on the first bounce and buy on the turn (docs/guide/agents/
 * portfolio-manager.md). The old text, then the new.
 */
export const REVIEW_0_4_TEXT: ReadonlyArray<readonly [string, string]> = [
  [
    "and code buys them at half size while the market is cautious. For each stock you weigh",
    "and code buys them at half size while the market is cautious. On a day the whole market is flushing, don't push to clear the book: the low is the worst price to sell at. Say in the write-up what you would sell on the first bounce and what you would buy on the turn; a holding whose own floor fired is still its analyst's sale. For each stock you weigh",
  ],
];

/** The text with the review's rewrites applied. */
export function withReview04(text: string): string {
  return REVIEW_0_4_TEXT.reduce((t, [was, is]) => t.split(was).join(is), text);
}
