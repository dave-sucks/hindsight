/**
 * The Performance page's vocabulary for the agents' work, safe to import in
 * the browser: the date ranges, what a run can do with a stock, the run types'
 * names, and the codes a saved morning read may carry under an older name.
 */
import type { SituationCode } from "@/lib/agent/situations";

export const RANGES = [7, 30, 90] as const;
export type RangeDays = (typeof RANGES)[number];

/** A code saved by a morning read before situations were merged (2026-11-15), as the one it is now; a report and a filing are their own again (2026-11-19); the three fired situations are named for what fired (2026-12-02). */
export const MERGED_CODE: Readonly<Record<string, SituationCode>> = {
  BUY_BLOCKED_FULL: "BUY_FIRED",
  PROTECTIVE_SALE: "SALE_FIRED", BUY_ARRIVES: "BUY_FIRED", ADD_OR_WINNER: "ADD_FIRED",
  EARNINGS: "REPORT", QUIET_WATCH_WOKE: "REVIEW_DUE", FIRST_RESEARCH: "REVIEW_DUE",
};

export const OUTCOMES = ["trade", "refused", "plan", "research", "note", "nothing"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const OUTCOME_LABEL: Record<Outcome | "pending", string> = {
  trade: "Proposal or trade", refused: "Trade refused", plan: "Level or trigger change",
  research: "Research rewrite", note: "Note only", nothing: "Nothing", pending: "Not answered yet",
};

export const MODE_LABEL: Record<string, string> = {
  MORNING_PLAN: "Morning", INTRADAY_TACTICAL: "Trigger", THESIS_WRITER: "Writer", PRINCIPAL_CHAT: "Chat",
  PORTFOLIO_DIGEST: "Portfolio Digest", MARKET_REVIEWER: "Market Reviewer", AFTER_BUY: "After the buy",
  PORTFOLIO_MANAGER: "Portfolio Manager", LOOK_BACK: "Look back", DESK_REVIEW: "Desk review", DISCOVERY: "Discovery",
};

/** A run that finished, and a failed run from before reasons were kept (December 2026), as the run's ending reads. */
export const COMPLETED = "Completed";
export const NO_REASON = "Failed, reason not kept";
