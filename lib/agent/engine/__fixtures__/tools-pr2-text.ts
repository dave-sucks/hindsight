/**
 * docs/plans/TOOLS.md, PR 2 (2026-12-10): ER-129, three new stocks a run; and the portfolio's waiting trade says
 * its reason by its first sentence; a read of the stock in full has it whole.
 */
const TOOLS_PR2_TEXT: Array<[string, string]> = [
  [
    'I proposed selling all 50 shares. Nothing new broke at the company today."',
    'I proposed selling all 50 shares."',
  ],
];

/** ER-129 (the owner's answer, Dec 10): the Portfolio Manager sends three new stocks a run, not one. */
export function withThreeNewStocks(text: string): string {
  return text.split("One new stock a run: the rest of what is missing").join("Three new stocks a run: the rest of what is missing");
}

/** The text with the waiting trades' reasons cut to their first sentence. */
export function withWaitingFirstSentence(text: string): string {
  return TOOLS_PR2_TEXT.reduce((t, [was, is]) => t.split(was).join(is), text);
}
