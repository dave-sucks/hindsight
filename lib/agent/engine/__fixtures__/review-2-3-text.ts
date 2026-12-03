/**
 * Expert review 2.3 (Dec 3, 2026): what every agent is told about the market.
 * The market line keeps the reading, how far SPY is from each average and
 * what the app does to a buy's size, with no advice; two lines join it, how
 * the S&P has traded since its low and how many sector funds are over their
 * 50-day (docs/guide/agents/market-reviewer.md, "The market numbers"). On the stand-in
 * book (lib/agent/__fixtures__/market-numbers-standin.ts) SPY's row is one
 * undated close and no sector fund has a snapshot, so both new lines say they
 * couldn't be read. Each old text, then the new.
 */
export const REVIEW_2_3_TEXT: ReadonlyArray<readonly [string, string]> = [
  [
    "- Market risk-on: SPY $603.00, above its 50-day ($590.00) and above its 200-day ($560.00), so full size (as of Tuesday's close, Nov 10).",
    "- Market risk-on: SPY $603.00 is 2.2% over its 50-day ($590.00) and 7.7% over its 200-day ($560.00), as of Tuesday's close, Nov 10.\n- How the S&P has traded since its low couldn't be read: the morning chart snapshot has no dated closes for SPY yet.",
  ],
  [
    "\n- VIXY, a fund of VIX futures",
    "\n- The sector funds against their 50-day average couldn't be read: none is in the morning chart snapshot.\n- VIXY, a fund of VIX futures",
  ],
];

/** The text with the review's rewrites applied. */
export function withReview23(text: string): string {
  return REVIEW_2_3_TEXT.reduce((t, [was, is]) => t.split(was).join(is), text);
}
