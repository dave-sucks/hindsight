/**
 * Expert review 1.11 and 1.12 (Dec 3, 2026): a working floor only moves up,
 * while a stop the owner declined or let expire is replaced (1.11-7, 1.11-8);
 * a stock's own earnings trigger is a trade, never a second look (1.11-5).
 * Each old text, then the new.
 *
 * The owner, Dec 4: a stop he declined the sale of stays where it is, and
 * only he lowers one, so the morning run's "a working one" is back to "one".
 */
export const REVIEW_1_11_MORNING: ReadonlyArray<readonly [string, string]> = [];

export const REVIEW_1_11_RESEARCH: ReadonlyArray<readonly [string, string]> = [
  [
    "The account rules already give every stock a heads-up before each report and a review the day after it, so most theses need neither. Write one only when the report is the thesis: a dated trade built on the report wants a tighter bar (a beat of 5% or more as a review, or the miss as a sale on a stock we hold); a long-dated compounder may want a wider heads-up (7 days before).",
    "The account already looks at every stock before each report and the day after it, so a stock's own earnings trigger is a trade the report decides, such as a sale on a miss on a stock we hold, never a second look: one look per report is how a desk reads it. A long-dated compounder may want a wider heads-up (7 days before).",
  ],
];

function apply(pairs: ReadonlyArray<readonly [string, string]>, text: string): string {
  return pairs.reduce((t, [was, is]) => {
    if (!t.includes(was)) throw new Error(`the text has no "${was.slice(0, 40)}"`);
    return t.split(was).join(is);
  }, text);
}

/** The morning run's own text with the review's rewrites applied. */
export const withReview111Morning = (text: string) => apply(REVIEW_1_11_MORNING, text);
/** The research rules with the review's rewrites applied. */
export const withReview111Research = (text: string) => apply(REVIEW_1_11_RESEARCH, text);
