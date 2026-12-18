/**
 * agent-scheduler — the one scheduler. Its triggers are the times of the
 * agents that are on in the schedule (lib/agent/engine/schedule.ts). When one
 * fires, it runs each agent due at that time, once per traded book, once
 * per enabled analyst, or once per enabled analyst it feeds (a discovery
 * agent on Trial or On, the owner's settings), through the agent runner
 * (runAgentAsRun), which opens
 * the run and keeps its books. An agent that skips market holidays runs
 * nothing on one. A change to the schedule's times needs an Inngest sync
 * after the deploy.
 *
 * It also starts the Portfolio Manager when an account's market trigger fires
 * (lib/agent/triggers/market.ts): one run per traded book of that account,
 * told the move that fired it. Here, so it never overlaps a scheduled run:
 * the function runs one at a time.
 */
import { inngest } from "@/lib/inngest/client";
import { prisma } from "@/lib/prisma";
import { getOwnerUserId } from "@/lib/auth/account";
import { isTradingDay } from "@/lib/market-hours";
import { tradedBooks } from "@/lib/inngest/functions/market-reviewer";
import { runAgentAsRun, type AgentToRun, type RunFor } from "@/lib/agent/engine/run";
import { dueAt, firedMinute, scheduleTriggers, type ScheduledAgent } from "@/lib/agent/engine/schedule";
import type { AgentId } from "@/lib/agent/engine/types";
import { PORTFOLIO_MANAGER_RUN, accountAgentRun } from "@/lib/agent/portfolio-manager/run";
import { LOOK_BACK } from "@/lib/agent/engine/agents/look-back";
import { DESK_REVIEW } from "@/lib/agent/engine/agents/desk-review";
import { DISCOVERY_RUNS } from "@/lib/agent/discovery/run";
import { discoverySettingsOn } from "@/lib/agent/discovery/settings";
import { MARKET_TRIGGER_FIRED, type MarketFire } from "@/lib/agent/triggers/market";

/** How each scheduled agent runs on its own: its record, its run's mode, its reads and tools, its own save. Every discovery agent runs by the one discovery run. */
export const SCHEDULED_RUNS: Partial<Record<AgentId, AgentToRun>> = {
  portfolio_manager: PORTFOLIO_MANAGER_RUN,
  look_back: accountAgentRun(LOOK_BACK),
  desk_review: accountAgentRun(DESK_REVIEW),
  ...DISCOVERY_RUNS,
};

/**
 * Who each run is for: every traded book with an owner, every enabled
 * analyst in its own book, or, for a discovery agent ("feeds"), each enabled
 * analyst the owner has it feed in an account where it is on Trial or On.
 */
export async function targetsFor(per: ScheduledAgent["per"], agent?: AgentId): Promise<RunFor[]> {
  if (per === "feeds") {
    if (!agent) return [];
    const out: RunFor[] = [];
    for (const s of await discoverySettingsOn(agent)) {
      if (s.analystIds.length === 0) continue;
      const analysts = await prisma.agentConfig.findMany({
        where: { id: { in: s.analystIds }, accountId: s.accountId, enabled: true },
        select: { id: true, userId: true, accountId: true, tradingEnvironment: true },
        orderBy: { createdAt: "asc" },
      });
      out.push(...analysts.map((a): RunFor => ({ userId: a.userId, accountId: a.accountId, environment: a.tradingEnvironment === "LIVE" ? "LIVE" : "PAPER", analystId: a.id })));
    }
    return out;
  }
  if (per === "analyst") {
    const analysts = await prisma.agentConfig.findMany({ where: { enabled: true }, select: { id: true, userId: true, accountId: true, tradingEnvironment: true }, orderBy: { createdAt: "asc" } });
    return analysts.map((a) => ({ userId: a.userId, accountId: a.accountId, environment: a.tradingEnvironment === "LIVE" ? "LIVE" : "PAPER", analystId: a.id }));
  }
  const out: RunFor[] = [];
  for (const b of await tradedBooks()) {
    const userId = await getOwnerUserId(b.accountId);
    if (userId) out.push({ ...b, userId });
  }
  return out;
}

export const agentScheduler = inngest.createFunction(
  { id: "agent-scheduler", name: "Agent scheduler", retries: 0, concurrency: { limit: 1 } },
  [...scheduleTriggers(), { event: MARKET_TRIGGER_FIRED }],
  async ({ event, step }) => {
    if (event.name === MARKET_TRIGGER_FIRED) {
      const fire = event.data as MarketFire;
      const books = (await step.run("targets-market-trigger", () => targetsFor("book"))).filter((t) => t.accountId === fire.accountId);
      const done: Array<{ agent: string; for: string; run: string; status: string }> = [];
      for (const t of books) {
        const key = `${t.accountId}-${t.environment}`;
        // One step a run, as below: a retry would start a second run.
        const out = await step.run(`portfolio_manager-${key}`, async () => {
          const run = await runAgentAsRun(PORTFOLIO_MANAGER_RUN, t, fire.message);
          return { runId: run.runId, status: run.status };
        });
        done.push({ agent: "portfolio_manager", for: key, run: out.runId, status: out.status });
      }
      console.log(`[agent-scheduler] market trigger ${fire.triggerId}: ${done.map((d) => `${d.for} ${d.status}`).join("; ") || "no book is traded"}`);
      return { done };
    }
    // The same on every replay of the steps below.
    const sent = event.ts ?? (await step.run("fired-at", () => Date.now()));
    const at = firedMinute(String((event.data as { cron?: string })?.cron ?? ""), new Date(sent));
    const due = dueAt(at);
    const done: Array<{ agent: string; for: string; run: string; status: string }> = [];
    for (const s of due) {
      const id = s.agent;
      const agent = SCHEDULED_RUNS[id];
      if (!agent) {
        console.error(`[agent-scheduler] ${id} is on the schedule with no way to run it`);
        continue;
      }
      if (s.marketDaysOnly && !isTradingDay(at)) {
        console.log(`[agent-scheduler] ${id}: the market is closed today`);
        continue;
      }
      const targets = await step.run(`targets-${id}`, () => targetsFor(s.per, id));
      for (const t of targets) {
        const key = t.analystId ?? `${t.accountId}-${t.environment}`;
        // One step a run: a retry would start a second run and could propose its trades twice.
        const out = await step.run(`${id}-${key}`, async () => {
          const run = await runAgentAsRun(agent, t, s.message);
          return { runId: run.runId, status: run.status };
        });
        done.push({ agent: id, for: key, run: out.runId, status: out.status });
      }
    }
    console.log(`[agent-scheduler] ${done.map((d) => `${d.agent} ${d.for} ${d.status}`).join("; ") || "nothing due"}`);
    return { done };
  },
);
