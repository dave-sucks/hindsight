/**
 * One fact per agent that keeps a write-up: its newest in the run's book,
 * written by the run's now, with the day it was written (lib/agent/writeups.ts,
 * the one read; get_writeups reads older ones the same way). A record ticks the
 * write-ups its agent reads on every run: the Portfolio Manager its own and the
 * look back's, the look back its own and the Portfolio Manager's, the Market
 * Reviewer its own, whole, links included, since it carries the dates ahead
 * over. The other agents read the market digest and the evening summary in the
 * Market and portfolio reads (`market_digest`, `portfolio_digest`).
 */
import type { AgentId } from "@/lib/agent/engine/types";
import { runModeOf } from "@/lib/runs/agent-runs";
import type { Fact } from "./fact";

function newestOf(agent: AgentId): Fact {
  return {
    account: async (run) => {
      // An account with no owner has no account agents.
      if (!run.subject.accountId) return null;
      const [{ AGENTS }, { newestWriteup, writeupForAgent }] = await Promise.all([import("@/lib/agent/engine/agents"), import("@/lib/agent/writeups")]);
      const name = AGENTS.find((r) => r.id === agent)?.name ?? agent;
      const last = await newestWriteup(run.subject, runModeOf(agent), { now: run.now });
      return last ? writeupForAgent(name, last) : `## ${name}'s write-up\nNone written yet.`;
    },
  };
}

export const managerWriteup = newestOf("portfolio_manager");
export const lookBackWriteup = newestOf("look_back");
export const reviewerWriteup = newestOf("market_reviewer");
