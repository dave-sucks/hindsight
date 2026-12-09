"use client";

/**
 * Principal Chat — operator co-pilot.
 *
 * Page defaults to UNSCOPED. To pin a scope, the user opens the
 * composer's Settings2 dropdown and picks an analyst from the Scope
 * submenu. A muted badge with an X then appears at the top of the
 * input; clicking the X unscopes.
 *
 * Recent Chats sidebar (added 2026-05-23): a left-side Sheet listing
 * past PRINCIPAL_CHAT runs by recency. Clicking a chat navigates
 * to /chat?resume=<runId>, which the server component hydrates with
 * the persisted thread + runId + analystId — all passed in via the
 * `resumed*` props. When those props are set, AgentChat opens with
 * the full history and subsequent turns POST with the resumed runId
 * so the route continues writing to the same chat.
 */

import { useCallback, useMemo, useState } from "react";
import type { UIMessage } from "ai";
import { PanelRightOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AgentChat } from "@/components/agent/AgentChat";
import { RunContext } from "@/components/agent/RunContext";
import type { CallView } from "@/lib/agent/run-requests";
import {
  RecentChatsSidebar,
  RecentChatsTrigger,
} from "@/components/chat/recent-chats-sidebar";
import type { ChatHistoryItem } from "@/lib/actions/chat.actions";

interface Props {
  analysts: Array<{ id: string; name: string; enabled: boolean }>;
  recentChats: ChatHistoryItem[];
  /** Server-loaded message history when ?resume=<runId> is present. */
  resumedMessages?: UIMessage[];
  /** The resumed ResearchRun id — threaded into AgentChat's body so the
   *  route continues writing the same chat instead of minting a new one. */
  resumedRunId?: string | null;
  /** Analyst the resumed chat was scoped to — sets the initial scope. */
  resumedAnalystId?: string | null;
  /** What the resumed chat's newest message sent the model (lib/agent/run-requests.ts), behind the Context button. */
  requests?: CallView[];
  /**
   * Discovery entry-point kickoff (DISCOVERY_OVERHAUL SOON-2). When both
   * are set, the chat opens scoped to `kickoffAnalystId` and auto-sends
   * `kickoffMessage` via AgentChat's `initialPrompt`. Both must be
   * server-validated before reaching this component.
   */
  kickoffAnalystId?: string | null;
  kickoffMessage?: string | null;
  /** ?message=: put in the composer of a fresh chat, not sent (a suggested chat's "Open in chat"). */
  draftMessage?: string | null;
}

export function ChatPageClient({
  analysts,
  recentChats,
  resumedMessages,
  resumedRunId,
  resumedAnalystId,
  requests = [],
  kickoffAnalystId,
  kickoffMessage,
  draftMessage,
}: Props) {
  // Initial scope precedence: resume > kickoff entry-point > unscoped.
  const [scopedAnalystId, setScopedAnalystId] = useState<string | null>(
    resumedAnalystId ?? kickoffAnalystId ?? null,
  );
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);

  const handleChange = useCallback((analystId: string | null) => {
    setScopedAnalystId(analystId);
  }, []);

  const principalScope = useMemo(
    () => ({
      current: scopedAnalystId
        ? (() => {
            const a = analysts.find((x) => x.id === scopedAnalystId);
            return a ? { id: a.id, name: a.name } : null;
          })()
        : null,
      options: analysts,
      onChange: handleChange,
    }),
    [scopedAnalystId, analysts, handleChange],
  );

  // The Context panel opens beside the conversation and pushes it left, as on a run's page.
  return (
    <div className="flex h-[calc(100dvh-3rem)]">
      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Trigger button — floats top-left so it's reachable without
            stealing chat real-estate. Opens the Recent Chats Sheet.
            Wrapper carries the same px-4 gutter as the app header above so
            this button lines up with the sidebar toggle. */}
        <div className="absolute left-0 top-4 z-10 px-4">
          <RecentChatsTrigger onClick={() => setIsHistoryOpen(true)} />
        </div>
        {requests.length > 0 && (
          <div className="absolute right-0 top-4 z-10 px-4">
            <Button variant={contextOpen ? "secondary" : "ghost"} size="sm" onClick={() => setContextOpen((o) => !o)}>
              <PanelRightOpen /> Context
            </Button>
          </div>
        )}

        <AgentChat
          mode="principal"
          analystId={scopedAnalystId ?? undefined}
          principalScope={principalScope}
          // Resume support: when these are set, AgentChat hydrates the
          // thread and threads the runId through to every POST so the
          // route continues writing to the same chat.
          messages={resumedMessages}
          runId={resumedRunId ?? undefined}
          // Discovery entry-point kickoff (DISCOVERY_OVERHAUL SOON-2). When
          // set on a FRESH chat (no resume), AgentChat's useAutoSend fires
          // this as the first message. On a resumed chat the kickoff is
          // ignored — the resumed thread is the user's intent.
          initialPrompt={
            !resumedMessages && kickoffMessage ? kickoffMessage : undefined
          }
          // A suggested chat: its message waits in the box for the owner to send.
          initialDraft={!resumedMessages && draftMessage ? draftMessage : undefined}
        />

        <RecentChatsSidebar
          open={isHistoryOpen}
          onOpenChange={setIsHistoryOpen}
          chats={recentChats}
          // Highlight the chat we're currently resuming so the user has
          // a visual anchor when they reopen the sidebar.
          currentRunId={resumedRunId ?? null}
        />
      </div>
      <RunContext calls={requests} open={contextOpen} onOpenChange={setContextOpen} />
    </div>
  );
}
