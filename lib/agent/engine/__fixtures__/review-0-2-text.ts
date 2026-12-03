/**
 * Expert review 0.2 (Dec 2, 2026): at a turn up in the market, the watches
 * near their 52-week high and ahead of the S&P over the month are the first
 * buys, at the half size a cautious market gets (docs/guide/agents/
 * portfolio-manager.md and morning-runs.md). The Portfolio Manager reads them
 * next; the morning run buys one whose buy fires once the market turns up.
 * Each old text, then the new.
 */
export const REVIEW_0_2_TEXT: ReadonlyArray<readonly [string, string]> = [
  [
    "Read the stocks in a situation first, then the top and the bottom of the table by the day's move. For each stock you weigh",
    "Read the stocks in a situation first, then the top and the bottom of the table by the day's move. When the S&P is under its 50-day average, or a rise in the S&P woke this run, read next the watches near their 52-week high and ahead of the S&P over the month: the stocks that held up through the fall are the ones that lead the turn, so they are the first buys, and code buys them at half size while the market is cautious. For each stock you weigh",
  ],
  [
    "breakout setups are not for this market — say so on the row rather than buying one.",
    "breakout setups are not for this market, outside a turn up (below) — say so on the row rather than buying one.",
  ],
  [
    "\n- **Cash duty.**",
    "\n- **A turn up.** A watch whose buy fires near its 52-week high and ahead of the S&P over the month held up through the fall, and stocks like it lead the market out. Once the market turns up, buy it at the half size place_trade gives a cautious market, breakout or not; don't wait for the market to read risk-on.\n- **Cash duty.**",
  ],
];

/** The text with the review's rewrites applied. */
export function withReview02(text: string): string {
  return REVIEW_0_2_TEXT.reduce((t, [was, is]) => t.split(was).join(is), text);
}
