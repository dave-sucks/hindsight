/**
 * Expert review 1.14 (Dec 5, 2026). 1.14-10: the market numbers call the
 * sectors by their GICS names, from the one table (lib/universe/gics.ts), the
 * same words as the funds board and the stock's own place. 1.14-4: the
 * portfolio snapshot adds the holdings by sector and industry after the
 * holdings; the stand-in's two stocks are not classified. The old text, then
 * the new.
 */
export const REVIEW_114_TEXT: ReadonlyArray<readonly [string, string]> = [
  ["XLU utilities ", "XLU Utilities "],
  ["XLE energy ", "XLE Energy "],
  ["XLV health care ", "XLV Health Care "],
  ["XLP staples ", "XLP Consumer Staples "],
  ["XLRE real estate ", "XLRE Real Estate "],
  ["XLB materials ", "XLB Materials "],
  ["XLI industrials ", "XLI Industrials "],
  ["XLF financials ", "XLF Financials "],
  ["XLC communications ", "XLC Communication Services "],
  ["XLY discretionary ", "XLY Consumer Discretionary "],
  ["XLK tech ", "XLK Information Technology "],
  ["\n\nBought or sold on Wed, Nov 11:", "\n\nBy sector and industry (GICS), largest first:\n- Not classified yet: AAA, BBB\n\nBought or sold on Wed, Nov 11:"],
];

/** The text with the change applied. */
export function withSectorNames(text: string): string {
  return REVIEW_114_TEXT.reduce((t, [was, is]) => t.split(was).join(is), text);
}

/**
 * Expert review 1.14-6 (Dec 5, 2026): the Portfolio Manager talks about
 * industries, sectors and stocks that move together, not "bets" (the bet
 * label is deleted, 1.14-1). The old text, then the new.
 */
export const REVIEW_114_MANAGER: ReadonlyArray<readonly [string, string]> = [
  [
    "1. The bet is too big for how sure we are: one stock, or several that rise and fall together. That is a trim.",
    "1. One stock, or several that rise and fall together, has grown too big for how sure we are. That is a trim.",
  ],
  [
    "the most you would keep in its biggest bet. When the account is far from either, your proposals close the gap: the best-ranked ready watch outside that bet, or a trim of the weakest stock in it.",
    "the most you would keep in one industry. When the account is far from either, your proposals close the gap: the best-ranked ready watch outside that industry, or a trim of the weakest stock in it.",
  ],
  [
    "- **Where the money is**: the bets the account is making and their share of it, in plain words; then how much of the account you would have in stocks in this market, and the most you would keep in the biggest bet, each with why. A bet that grew past what it was meant to be is trimmed.",
    "- **Where the money is**: the industries and sectors the money is in and their shares, from the portfolio snapshot; then, in your own words, which stocks in different industries you think will rise and fall together, and why (CEG and GEV ride the same power demand as the chips); then how much of the account you would have in stocks in this market, and the most you would keep in one industry, each with why. Stocks that grew past what they were meant to be are trimmed.",
  ],
];

/** The Portfolio Manager's instructions with the change applied. */
export function withReview114Manager(text: string): string {
  return REVIEW_114_MANAGER.reduce((t, [was, is]) => t.split(was).join(is), text);
}
