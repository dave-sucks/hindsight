/**
 * The Agent work tab's vocabulary, safe to import in the browser: the ranges,
 * the four categories with every situation's place in them, what a run can do
 * with a stock, and the run types' names. ./agent-work counts with these.
 */
import type { SituationCode } from "@/lib/agent/situations";

export const RANGES = [7, 30, 90] as const;
export type RangeDays = (typeof RANGES)[number];

export const CATEGORIES = ["Selling and protection", "Buying and adding", "Upkeep"] as const;
export type Category = (typeof CATEGORIES)[number];

/** Every situation's category: the one map to change when codes are cut or merged. */
export const SITUATION_CATEGORY: Record<SituationCode, Category> = {
  SALE_FIRED: "Selling and protection", PROTECTION: "Selling and protection",
  BUY_FIRED: "Buying and adding", ADD_FIRED: "Buying and adding",
  REVIEW_DUE: "Upkeep", REPORT_AHEAD: "Upkeep", REPORT: "Upkeep", FILING: "Upkeep", NEWS: "Upkeep", SOLD_ONE_REVIEW: "Upkeep", PROMOTED_AWAITING: "Upkeep",
};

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
  PORTFOLIO_MANAGER: "Portfolio Manager", DISCOVERY: "Discovery",
};

/** How a proposal can stand or end, as the Order's status: the Proposals by stock columns, in order. */
export const PROPOSAL_ENDS = [
  ["Expired", "EXPIRED"], ["Filled", "FILLED"], ["Declined", "REJECTED"], ["Withdrawn", "WITHDRAWN"], ["Waiting", "AWAITING_APPROVAL"],
] as const;
