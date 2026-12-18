/**
 * Which runs are an agent's: each agent record's run mode (ResearchRun.mode).
 * Two agents can share one mode (the Writer and the holding refresh are both
 * THESIS_WRITER runs; the trigger run and the Auto write-up both
 * INTRADAY_TACTICAL; every discovery agent a DISCOVERY run), so a mode's
 * runs are those agents' together. Client-safe: the Agents page reads it.
 */

import type { AgentId } from "@/lib/agent/engine/types";

const BY_AGENT: Partial<Record<AgentId, string>> = {
  portfolio_manager: "PORTFOLIO_MANAGER",
  market_reviewer: "MARKET_REVIEWER",
  portfolio_digest: "PORTFOLIO_DIGEST",
  writer: "THESIS_WRITER",
  holding_refresh: "THESIS_WRITER",
  trigger_run: "INTRADAY_TACTICAL",
  post_trade_writeup: "INTRADAY_TACTICAL",
  morning_run: "MORNING_PLAN",
  chat: "PRINCIPAL_CHAT",
  after_buy: "AFTER_BUY",
  look_back: "LOOK_BACK",
  desk_review: "DESK_REVIEW",
};

/** The run mode an agent's runs are saved under. */
export function runModeOf(agent: AgentId): string {
  return BY_AGENT[agent] ?? (agent.startsWith("discovery") ? "DISCOVERY" : "MORNING_PLAN");
}

/** What an agent's runs look like in the account: its last run and how many in the last 30 days, by run mode. */
export interface RunStats {
  last: string | null;
  count30d: number;
}

/** "just now", "4m ago", "2h ago", "3d ago", then the date. */
export function relativeTime(iso: string | Date, now: Date = new Date()): string {
  const diffSec = Math.floor((now.getTime() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
