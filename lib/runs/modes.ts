/**
 * Run mode catalog — shared between the Agents page's run filter (client)
 * and the page itself (for searchParam validation). Lives outside the
 * "use client" file so the server can iterate it at module load. Each mode
 * is named by the agent whose runs it holds (lib/runs/agent-runs.ts).
 */

export const RUNS_MODE_OPTIONS: { value: string; label: string }[] = [
  { value: "MORNING_PLAN", label: "Morning run" },
  { value: "INTRADAY_TACTICAL", label: "Trigger run" },
  { value: "THESIS_WRITER", label: "The Writer" },
  { value: "AFTER_BUY", label: "After the buy" },
  { value: "DISCOVERY", label: "Discovery" },
  { value: "MARKET_REVIEWER", label: "Market Reviewer" },
  { value: "PORTFOLIO_DIGEST", label: "Portfolio Digest" },
  { value: "PORTFOLIO_MANAGER", label: "Portfolio Manager" },
  { value: "LOOK_BACK", label: "Look back" },
  { value: "DESK_REVIEW", label: "Desk review" },
];

/** Runs made for the whole account rather than an analyst, by mode: the name their page and card show. */
export const ACCOUNT_RUN_NAMES: Record<string, string> = { PORTFOLIO_DIGEST: "Portfolio Digest", MARKET_REVIEWER: "Market Reviewer", PORTFOLIO_MANAGER: "Portfolio Manager", LOOK_BACK: "Look back", DESK_REVIEW: "Desk review" };

/**
 * Runs that take no messages. They run on the server (the scheduled agents
 * among them, lib/agent/engine/schedule.ts), so their page starts no agent
 * and has no composer, and the agent route refuses a message on one: it
 * would start a second agent on the run, with the full trade tools.
 */
export const READ_ONLY_RUN_MODES: ReadonlySet<string> = new Set(["PORTFOLIO_DIGEST", "MARKET_REVIEWER", "PORTFOLIO_MANAGER", "LOOK_BACK", "DESK_REVIEW", "DISCOVERY", "AFTER_BUY"]);
