"use server";

/**
 * earlier-calls.actions.ts — the calls before the ones the run page shows of a
 * connected app's day (lib/runs/app-run.ts), as the page replays them. Only
 * for the run's own user, as the page checks. Read-only.
 */
import type { UIMessage } from "ai";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth/session";
import { convertPersistedToUIMessages } from "@/lib/agent/convert-messages";
import { loadThreadPage, type ThreadCursor } from "@/lib/agent/run-thread";
import { isAppRun } from "@/lib/runs/app-run";

export async function getEarlierCalls(runId: string, before: ThreadCursor): Promise<{ messages: UIMessage[]; earlier: ThreadCursor | null }> {
  const user = await getSessionUser();
  if (!user) throw new Error("Sign in to see this run.");
  const run = isAppRun(runId) ? await prisma.researchRun.findFirst({ where: { id: runId, userId: user.id }, select: { id: true } }) : null;
  if (!run) throw new Error("No such run.");
  const page = await loadThreadPage(run.id, before);
  return { messages: convertPersistedToUIMessages(page.messages), earlier: page.earlier };
}
