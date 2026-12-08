import type { Metadata } from "next";
import { AgentsPage, type BuiltTool } from "@/components/docs/agents/agents-page";
import { AGENTS } from "@/lib/agent/engine/agents";
import { createResearchTools } from "@/lib/agent/tools";
import { podcastOnlyTools } from "@/lib/docs/tool-catalog";
import type { DiscoveryView } from "@/components/docs/agents/agent-grid";
import { getAccountId, getUserRole } from "@/lib/auth/account";
import { getSessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { DISCOVERY_AGENTS } from "@/lib/agent/discovery/agents";
import { discoverySettings } from "@/lib/agent/discovery/settings";
import { loadPickGrades } from "@/lib/discovery/pick-grades-load";

export const metadata: Metadata = { title: "Agents · How it works · Hindsight" };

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

/** The owner's settings for each discovery agent in the signed-in account, its analysts and its graded picks; null with no account. */
async function discoveryView(): Promise<DiscoveryView> {
  try {
    const user = await getSessionUser();
    const accountId = user ? await getAccountId(user.id) : null;
    if (!user || !accountId) return null;
    const [role, settings, analysts, grades] = await Promise.all([
      getUserRole(user.id, accountId),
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

export default async function DocsAgentsPage() {
  return <AgentsPage agents={AGENTS} tools={allTools()} discovery={await discoveryView()} />;
}
