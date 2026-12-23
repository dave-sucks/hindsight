/**
 * The Decisions tab's words and arithmetic, safe in the browser: each
 * decision's name (the one a stock's Activity titles it with), and what a
 * group of decisions did against the S&P.
 */
import type { ReviewDecision } from "@/lib/agent/review-decision";
import { summarize, type HorizonSummary } from "@/lib/discovery/pick-grades";
import { median } from "@/lib/market-replay/report";
import type { DecisionFact } from "@/lib/performance/decisions";

/** Each decision in the app's words, in the order the table lists them. */
export const DECISION_WORDS: Readonly<Record<ReviewDecision, string>> = {
  BUY: "Buy", ADD: "Add", TRIM: "Trim", SELL: "Sell", HOLD: "Hold", KEEP_WATCHING: "Keep watching", PASS: "Pass", STOP_WATCHING: "Stop watching",
};

/** How long a decision is followed, in trading days. */
export const DECISION_DAYS = [21, 42] as const;
export type DecisionDays = (typeof DECISION_DAYS)[number];

/** Fewer results than this and the average is left out: one stock would move it by points. */
export const ENOUGH = 10;

export interface DecisionResult extends HorizonSummary {
  /** The middle result against the S&P, a fraction; null with none. */
  middle: number | null;
  /** There are enough results to show the average and the middle. */
  enough: boolean;
}

/** What a group of decisions did against the S&P, at each length. */
export function resultsOf(rows: readonly DecisionFact[]): Record<DecisionDays, DecisionResult> {
  const sums = summarize(rows.map((r) => r.grade), DECISION_DAYS);
  const at = (d: DecisionDays): DecisionResult => {
    // In percent, since the shared median rounds to one decimal.
    const mid = median(rows.flatMap((r) => { const g = r.grade.horizons[d]; return g.status === "graded" ? [100 * g.excess] : []; }));
    return { ...sums[d], middle: mid == null ? null : mid / 100, enough: sums[d].graded >= ENOUGH };
  };
  return { 21: at(21), 42: at(42) };
}
