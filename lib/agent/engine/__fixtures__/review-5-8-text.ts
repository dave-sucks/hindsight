/**
 * Expert review 5.8 (Dec 4, 2026): the market line says what it measures, in
 * plain words, on the line itself (REGIME_WORDS, lib/market-data/market-numbers.ts),
 * so no agent's instructions restate it. Each old text, then the new.
 */
import { REGIME_WORDS } from "@/lib/market-data/market-numbers";

export const REVIEW_5_8_TEXT: ReadonlyArray<readonly [string, string]> = [
  ["as of Tuesday's close, Nov 10.\n- How the S&P", `as of Tuesday's close, Nov 10. ${REGIME_WORDS}\n- How the S&P`],
];

/** The text with the review's rewrites applied. */
export function withReview58(text: string): string {
  return REVIEW_5_8_TEXT.reduce((t, [was, is]) => t.split(was).join(is), text);
}
