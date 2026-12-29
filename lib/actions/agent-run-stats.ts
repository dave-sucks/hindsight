import { prisma } from "@/lib/prisma";
import { APP_RUNS } from "@/lib/runs/app-run";
import type { RunStats } from "@/lib/runs/agent-runs";

const DAYS_30 = 30 * 24 * 60 * 60 * 1000;

/**
 * Each run mode's last run and its count over the last 30 days, in one
 * account and environment: what the Agents table shows beside each agent
 * (lib/runs/agent-runs.ts says which mode is whose). Two small group-bys.
 */
export async function agentRunStats(accountId: string, environment: "PAPER" | "LIVE", now: Date = new Date()): Promise<Record<string, RunStats>> {
  // A connected app's day is a chat run that isn't our chat's.
  const where = { accountId, environment, NOT: APP_RUNS };
  const [last, recent] = await Promise.all([
    prisma.researchRun.groupBy({ by: ["mode"], where, _max: { startedAt: true } }),
    prisma.researchRun.groupBy({ by: ["mode"], where: { ...where, startedAt: { gte: new Date(now.getTime() - DAYS_30) } }, _count: { _all: true } }),
  ]);
  const stats: Record<string, RunStats> = {};
  for (const row of last) stats[row.mode] = { last: row._max.startedAt?.toISOString() ?? null, count30d: 0 };
  for (const row of recent) stats[row.mode] = { last: stats[row.mode]?.last ?? null, count30d: row._count._all };
  return stats;
}
