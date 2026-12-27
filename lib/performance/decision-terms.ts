/** Each decision in the app's words, the ones a stock's Activity titles it with. Safe in the browser. */
import type { ReviewDecision } from "@/lib/agent/review-decision";

export const DECISION_WORDS: Readonly<Record<ReviewDecision, string>> = {
  BUY: "Buy", ADD: "Add", TRIM: "Trim", SELL: "Sell", HOLD: "Hold", KEEP_WATCHING: "Keep watching", PASS: "Pass", STOP_WATCHING: "Stop watching",
};
