"use server";

/**
 * A discovery agent's controls on the Agents page (expert review 5.9-9): the owner's switch (Off, Trial,
 * On), limit and analysts for each discovery agent, one row per account and
 * agent (lib/agent/discovery/settings.ts). OWNER-only. A change takes effect
 * from the agent's next run.
 */

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getAccountId, getUserRole } from "@/lib/auth/account";
import { getSessionUser } from "@/lib/auth/session";
import { DISCOVERY_AGENTS } from "@/lib/agent/discovery/agents";
import { discoverySettingFor, sendsPerRunProblem, type DiscoveryMode, type DiscoverySetting } from "@/lib/agent/discovery/settings";

const MODES: readonly DiscoveryMode[] = ["OFF", "TRIAL", "ON"];

export async function setDiscoverySetting(input: {
  agent: string;
  mode?: DiscoveryMode;
  sendsPerRun?: number;
  analystIds?: string[];
}): Promise<{ ok: true; setting: DiscoverySetting } | { ok: false; error: string }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Unauthorized" };
  const accountId = await getAccountId(user.id);
  if (!accountId) return { ok: false, error: "No account" };
  if ((await getUserRole(user.id, accountId)) !== "OWNER") return { ok: false, error: "Only the account owner can change this." };
  if (!DISCOVERY_AGENTS.some((r) => r.id === input.agent)) return { ok: false, error: "No such discovery agent." };
  if (input.mode !== undefined && !MODES.includes(input.mode)) return { ok: false, error: "Off, Trial or On." };
  if (input.sendsPerRun !== undefined) {
    const problem = sendsPerRunProblem(input.sendsPerRun);
    if (problem) return { ok: false, error: problem };
  }
  let analystIds = input.analystIds;
  if (analystIds !== undefined) {
    // Only this account's analysts; an id no longer here (a deleted analyst) is dropped.
    const ids = [...new Set(analystIds)];
    const mine = new Set((await prisma.agentConfig.findMany({ where: { id: { in: ids }, accountId }, select: { id: true } })).map((a) => a.id));
    analystIds = ids.filter((id) => mine.has(id));
  }
  const data = {
    ...(input.mode !== undefined ? { mode: input.mode } : {}),
    ...(input.sendsPerRun !== undefined ? { sendsPerRun: input.sendsPerRun } : {}),
    ...(analystIds !== undefined ? { analystIds } : {}),
  };
  try {
    await prisma.discoveryAgentSetting.upsert({
      where: { accountId_agent: { accountId, agent: input.agent } },
      create: { accountId, agent: input.agent, ...data },
      update: data,
    });
    revalidatePath("/how-it-works/agents");
    return { ok: true, setting: await discoverySettingFor(accountId, input.agent) };
  } catch (err) {
    console.error("[discovery-settings] save failed:", err instanceof Error ? err.message : err);
    return { ok: false, error: "Couldn't save the setting. Try again." };
  }
}
