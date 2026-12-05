/**
 * Expert review 1.14-10 (Dec 5, 2026): the market numbers call the sectors by
 * their GICS names, from the one table (lib/universe/gics.ts), the same words
 * as the funds board and the stock's own place. The old text, then the new.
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
];

/** The text with the change applied. */
export function withSectorNames(text: string): string {
  return REVIEW_114_TEXT.reduce((t, [was, is]) => t.split(was).join(is), text);
}
