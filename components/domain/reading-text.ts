/**
 * The two styles a stock's tabs are read in (the owner, 2026-12-04: one
 * style for the large text, one for everything else). Their review lives here
 * and nowhere else, as the section label's does, so the sheet, the trade page
 * and the stock page cannot drift apart.
 *
 * - `lead`: the one large paragraph of a tab: the opinion's first paragraph
 *   on Thesis, the company on Company.
 * - `body`: every other paragraph and bullet: the rest of the opinion, the
 *   core belief, the KPIs, the conviction, the playbook, bull and bear, and
 *   each Activity note (Agent insights draws the same rows).
 */
export const READING_TEXT = {
  lead: "text-lg text-foreground leading-relaxed",
  body: "text-sm text-foreground leading-relaxed",
} as const;
