import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAccountId, getUserRole } from "@/lib/auth/account";
import { getSessionUser } from "@/lib/auth/session";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { RunShowcaseTrigger, RunShowcaseButton } from "@/components/domain/run-showcase-trigger";
import { SkeletonCardStack } from "@/components/domain/skeleton-card";
import { RunsFilterBar } from "@/components/runs/RunsFilterBar";
import { RunCard } from "@/components/runs/RunCard";
import { AgentsTabs, type AgentsTab } from "@/components/agents/AgentsTabs";
import { AgentTable } from "@/components/agents/AgentTable";
import { catalogs, viewOf, type BuiltTool } from "@/components/agents/agent-views";
import type { DiscoveryView } from "@/components/agents/types";
import { fetchRunCardRuns } from "@/lib/actions/run-cards";
import { agentRunStats } from "@/lib/actions/agent-run-stats";
import { RUNS_MODE_OPTIONS } from "@/lib/runs/modes";
import { AGENTS } from "@/lib/agent/engine/agents";
import { createResearchTools } from "@/lib/agent/tools";
import { podcastOnlyTools } from "@/lib/docs/tool-catalog";
import { DISCOVERY_AGENTS } from "@/lib/agent/discovery/agents";
import { discoverySettings } from "@/lib/agent/discovery/settings";
import { loadPickGrades } from "@/lib/discovery/pick-grades-load";

export const metadata: Metadata = { title: "Agents · Hindsight" };

const VALID_MODES = new Set(RUNS_MODE_OPTIONS.map((o) => o.value));
const TABS = new Set<AgentsTab>(["runs", "agents", "activity"]);

/** Every tool an agent can be given, read from the tool set itself (as lib/docs/framework.ts does); the podcast feature's stay off, as on the tool catalog. */
function allTools(): Record<string, BuiltTool> {
  const all = createResearchTools({ runId: "docs", userId: "u", accountId: "a", analystId: "an", runMode: "DOCS", runEnvironment: "PAPER" } as never) as unknown as Record<string, BuiltTool>;
  const podcast = podcastOnlyTools();
  return Object.fromEntries(Object.entries(all).filter(([name]) => !podcast.has(name)));
}

/** Every discovery agent's picks in the account, graded; an error of their own, so the settings still show. */
async function gradesOf(accountId: string) {
  try {
    return await loadPickGrades(accountId);
  } catch (err) {
    console.error("[agents page] discovery picks:", err instanceof Error ? err.message : err);
    return { error: "Try reloading the page." };
  }
}

/** The owner's settings for each discovery agent in the account, its analysts and its graded picks. */
async function discoveryView(userId: string, accountId: string): Promise<DiscoveryView> {
  try {
    const [role, settings, analysts, grades] = await Promise.all([
      getUserRole(userId, accountId),
      discoverySettings(accountId, DISCOVERY_AGENTS.map((r) => r.id)),
      prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true, enabled: true }, orderBy: { createdAt: "asc" } }),
      gradesOf(accountId),
    ]);
    return { settings, analysts, canEdit: role === "OWNER", grades };
  } catch (err) {
    console.error("[agents page] discovery settings:", err instanceof Error ? err.message : err);
    return { error: "Try reloading the page." };
  }
}

/**
 * /agents: the runs, every agent, and the book's Activity, one tab each
 * (components/agents/AgentsTabs.tsx). The Runs tab is the run feed with its
 * analyst and agent filters; the Agents tab every agent as the engine runs it
 * (components/agents/agent-views.ts), each opening its sheet.
 */
export default async function AgentsPage({ searchParams }: { searchParams: Promise<{ analyst?: string; mode?: string; tab?: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  const accountId = await getAccountId(user.id);
  if (!accountId) redirect("/sign-in");
  const environment = await getCurrentEnvironment();

  const sp = await searchParams;
  const tab: AgentsTab = sp.tab && TABS.has(sp.tab as AgentsTab) ? (sp.tab as AgentsTab) : "runs";
  const analystFilter = sp.analyst && sp.analyst !== "all" ? sp.analyst : null;
  const modeFilter = sp.mode && VALID_MODES.has(sp.mode) ? sp.mode : null;

  const [runs, analysts, stats, discovery] = await Promise.all([
    fetchRunCardRuns({ accountId, environment, agentConfigId: analystFilter ?? undefined, mode: modeFilter ?? undefined }),
    prisma.agentConfig.findMany({ where: { accountId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    agentRunStats(accountId, environment),
    discoveryView(user.id, accountId),
  ]);
  const hasActiveFilter = analystFilter != null || modeFilter != null;
  const { context, tools } = catalogs(AGENTS, allTools());

  return (
    <div className="mx-auto max-w-5xl space-y-3 px-4 py-6 sm:px-6">
      <AgentsTabs
        // Keyed on the address: a link into a tab (the sheet's History) lands on it.
        key={`${tab}-${analystFilter ?? ""}-${modeFilter ?? ""}`}
        initialTab={tab}
        header={
          <div className="flex items-center justify-between gap-4 pt-3 pb-1">
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold">Agents</h1>
              <RunShowcaseButton />
            </div>
            {runs.length === 0 && !hasActiveFilter && tab === "runs" && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Link href="/analysts" className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow hover:bg-primary/90">
                        Create an Analyst
                      </Link>
                    }
                  />
                  <TooltipContent side="bottom">
                    <p className="text-xs">Create an analyst to start running research sessions</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
          </div>
        }
        runsFilters={<RunsFilterBar analysts={analysts} selectedAnalystId={analystFilter} selectedMode={modeFilter} />}
        runs={
          <div className="space-y-3">
            {runs.length === 0 ? (
              hasActiveFilter ? (
                <div className="rounded-xl border bg-card p-8 text-center">
                  <p className="text-sm text-muted-foreground">No runs match the current filters.</p>
                </div>
              ) : (
                <div className="pt-8">
                  <RunShowcaseTrigger />
                  <SkeletonCardStack count={3} title="No runs yet" subtitle="You'll see runs from your analysts here once they run." />
                </div>
              )
            ) : (
              runs.map((run) => <RunCard key={run.id} run={run} />)
            )}
          </div>
        }
        agents={<AgentTable agents={AGENTS.map((a) => viewOf(a, stats))} context={context} tools={tools} discovery={discovery} />}
      />
    </div>
  );
}
