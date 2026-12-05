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
