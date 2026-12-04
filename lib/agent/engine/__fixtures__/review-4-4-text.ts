/**
 * Expert review 4.4, the read tools (built Dec 4, 2026). get_stock_data no
 * longer carries news (the web search does), so the morning run's research
 * line asks it for the quote alone. The old text, then the new.
 */

export const REVIEW_44_MORNING: ReadonlyArray<readonly [string, string]> = [
  [
    "**call `get_stock_data` on the ticker** for the news and a fresh quote, then act.",
    "**call `get_stock_data` on the ticker** for a fresh quote, then act; the stock's news is the web search you make before its note.",
  ],
];

const apply = (pairs: ReadonlyArray<readonly [string, string]>) => (text: string) => pairs.reduce((t, [was, is]) => t.split(was).join(is), text);

/** The morning run's own text as it reads since 4.4. */
export const withReview44Morning = apply(REVIEW_44_MORNING);
