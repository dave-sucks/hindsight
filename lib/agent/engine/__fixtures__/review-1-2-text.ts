/**
 * Expert review 1.2 (built Dec 4, 2026): the earnings-result measure is
 * deleted, so the research rules no longer teach it (1.2-7), and a trigger
 * reads in the words a trader says (1.2-3). Each old text, then the new.
 */
import { inTodaysWords } from "@/lib/replay";

export const REVIEW_12_RESEARCH: ReadonlyArray<readonly [string, string]> = [
  ["\n- `{ watch: \"surprise\", is: \"beat\" | \"miss\", value: % (0 = any) }` — reported EPS against the estimate, at the first open after it.", ""],
];

export const withReview12Research = (text: string) => REVIEW_12_RESEARCH.reduce((t, [was, is]) => t.split(was).join(is), text);

/** A stock's row as it reads now: each trigger's sentence in today's words. */
export const withReview12Words = (text: string) => inTodaysWords(text);
