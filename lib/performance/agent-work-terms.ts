/** The Performance page's words for a run, safe to import in the browser: each run type's name, and how a run that finished, or failed with no reason kept, reads. */
export const MODE_LABEL: Record<string, string> = {
  MORNING_PLAN: "Morning", INTRADAY_TACTICAL: "Trigger", THESIS_WRITER: "Writer", PRINCIPAL_CHAT: "Chat",
  PORTFOLIO_DIGEST: "Portfolio Digest", MARKET_REVIEWER: "Market Reviewer", AFTER_BUY: "After the buy",
  PORTFOLIO_MANAGER: "Portfolio Manager", LOOK_BACK: "Look back", DESK_REVIEW: "Desk review", DISCOVERY: "Discovery",
};

/** A run that finished, and a failed run from before reasons were kept (December 2026), as the run's ending reads. */
export const COMPLETED = "Completed";
export const NO_REASON = "Failed, reason not kept";
