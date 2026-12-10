import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAccountId } from "@/lib/auth/account";
import { ChatPageClient } from "./ChatPageClient";
import { loadChatThread, listRecentChats } from "@/lib/actions/chat.actions";
import { convertPersistedToUIMessages } from "@/lib/agent/convert-messages";
import { loadRunRequests } from "@/lib/agent/run-requests";
import type { UIMessage } from "ai";
import { getSessionUser } from "@/lib/auth/session";

/**
 * Principal chat — operator co-pilot.
 *
 * Server side loads:
 *   - The analyst list for the scope picker
 *   - The Recent Chats sidebar groups (past PRINCIPAL_CHAT runs grouped
 *     by analyst, most-recent-first)
 *   - The resumed-chat thread when ?resume=<runId> is present in the
 *     URL — server-fetches the RunMessage thread, parses it via the same
 *     convertPersistedToUIMessages helper /runs/[id] uses, and passes
 *     UIMessage[] + runId + analystId into ChatPageClient so AgentChat
 *     opens with full history. Subsequent turns POST with the resumed
 *     runId so the route continues writing to the same chat.
 *
 * Scope itself stays client-state inside ChatPageClient. When resume
 * is active, the page hydrates with the resumed chat's analystId.
 */
interface ChatPageProps {
  searchParams: Promise<{
    resume?: string;
    /**
     * Discovery entry-point param (DISCOVERY_OVERHAUL SOON-2). When set,
     * the chat opens scoped to this analyst and auto-sends the `kickoff`
     * message on first render. Both params must be present for the
     * kickoff to fire. Quietly ignored if the analyst doesn't belong to
     * the account.
     */
    analyst?: string;
    kickoff?: string;
    /** A message put in the composer, not sent: a suggested chat's "Open in chat" (lib/agent/tools/suggest-chat.ts). */
    message?: string;
  }>;
}

export default async function ChatPage({ searchParams }: ChatPageProps) {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");

  const accountId = await getAccountId(user.id);
  if (!accountId) redirect("/sign-in");

  const params = await searchParams;
  const resumeRunId = params.resume?.trim() || null;
  const kickoffAnalystId = params.analyst?.trim() || null;
  const kickoffMessage = params.kickoff?.trim() || null;
  const draftMessage = params.message?.trim() || null;

  // Run these in parallel — they're independent reads.
  const [analysts, recentChats, resumed, requests] = await Promise.all([
    prisma.agentConfig.findMany({
      where: { accountId },
      select: { id: true, name: true, enabled: true },
      orderBy: { createdAt: "asc" },
    }),
    listRecentChats({ userId: user.id, accountId, limit: 30 }),
    resumeRunId ? loadChatThread(resumeRunId, user.id) : Promise.resolve(null),
    // What its newest message sent the model (lib/agent/run-requests.ts), shown only for a chat that loads.
    resumeRunId ? loadRunRequests(resumeRunId).catch(() => []) : Promise.resolve([]),
  ]);

  // If resume was requested but the row was missing / not owned / no
  // thread, silently fall through to a fresh chat. The sidebar should
  // never link to a row the user can't load, but defensive against
  // stale bookmarks.
  let resumedMessages: UIMessage[] | undefined;
  let resumedAnalystId: string | null = null;
  let resumedRunId: string | null = null;

  if (resumed) {
    try {
      const raw = JSON.parse(resumed.threadJson);
      if (Array.isArray(raw) && raw.length > 0) {
        resumedMessages = convertPersistedToUIMessages(raw);
        resumedAnalystId = resumed.analystId;
        resumedRunId = resumed.runId;
      }
    } catch {
      // Malformed thread JSON — fall through to fresh chat.
    }
  }

  // Validate kickoff analyst belongs to this account before threading it
  // through — defensive against URL tampering. If the analyst id is bogus,
  // we silently drop the kickoff and open a regular fresh chat.
  const kickoffAnalystValid =
    kickoffAnalystId &&
      analysts.some((a: { id: string }) => a.id === kickoffAnalystId)
      ? kickoffAnalystId
      : null;
  const initialKickoff =
    kickoffAnalystValid && kickoffMessage ? kickoffMessage : null;

  // Key by resumedRunId so clicking a Recent Chats row remounts the whole
  // client tree. AgentChat's useChat seeds messages from props only on
  // mount — without a remount, switching chats updates the URL but leaves
  // the prior thread visible until a manual refresh. Falls back to a
  // stable "fresh" key for net-new chats so they don't churn on rerender.
  return (
    <ChatPageClient
      key={resumedRunId ?? "fresh"}
      analysts={analysts}
      recentChats={recentChats}
      resumedMessages={resumedMessages}
      resumedRunId={resumedRunId}
      resumedAnalystId={resumedAnalystId}
      requests={resumedRunId ? requests : []}
      kickoffAnalystId={kickoffAnalystValid}
      kickoffMessage={initialKickoff}
      draftMessage={draftMessage}
    />
  );
}
