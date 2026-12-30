"use client";

/**
 * ChatRuntime — the single source of truth for chat transport setup.
 *
 * Every chat surface in this app (analyst builder, editor, agent runs,
 * entry composers) renders this instead of constructing their own
 * DefaultChatTransport + useChat + AssistantRuntimeProvider.
 *
 * api and body are treated as mount-time values (captured via ref).
 * The transport is created once and never recreated — this matches the
 * intended lifecycle: a chat session is tied to the page it was opened on.
 *
 * The AI SDK's chat is made here (`useChat`) and handed to assistant-ui
 * (`useAISDKRuntime`), so the page can answer a tool call that waits for the
 * owner's yes (lib/agent/owners-yes.ts): `useOwnersAnswer` gives the card the
 * SDK's `addToolApprovalResponse`, and his answer goes back on its own
 * (`lastAssistantMessageIsCompleteWithApprovalResponses`), where the server
 * runs the call he approved or tells the agent no. `useAddEarlier` puts
 * messages above the ones it holds (an app's day, read a page at a time).
 */

import { createContext, useContext, useRef, useMemo, type ReactNode } from "react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from "ai";
import type { UIMessage, UIDataTypes, DataUIPart } from "ai";
import { useChat } from "@ai-sdk/react";
import { useAISDKRuntime } from "@assistant-ui/react-ai-sdk";
import { AssistantRuntimeProvider } from "@assistant-ui/react";
import { joinCutSentences } from "@/lib/agent/join-text";

export interface ChatRuntimeProps {
  /** API route this chat posts to */
  api: string;
  /** Extra context sent with every message (runId, analystId, config, etc.) */
  body?: Record<string, unknown>;
  /** Pre-loaded messages for replay — pass for completed runs */
  messages?: UIMessage[];
  /** A data part the stream sends beside the messages (a run's book, `data-book`). */
  onData?: (part: DataUIPart<UIDataTypes>) => void;
  children: ReactNode;
}

/** The owner's answer to a call that waits for his yes: its approval id, Approve or Deny, and his reason if he typed one. */
export type OwnersAnswer = (answer: { id: string; approved: boolean; reason?: string }) => void;

const OwnersAnswerContext = createContext<OwnersAnswer | null>(null);

/** How the page answers a call that waits for the owner's yes; null outside a chat. */
export function useOwnersAnswer(): OwnersAnswer | null {
  return useContext(OwnersAnswerContext);
}

const AddEarlierContext = createContext<((earlier: UIMessage[]) => void) | null>(null);

/** How the page adds messages above the ones it has; null outside a chat. */
export function useAddEarlier(): ((earlier: UIMessage[]) => void) | null {
  return useContext(AddEarlierContext);
}

export function ChatRuntime({ api, body, messages, onData, children }: ChatRuntimeProps) {
  // api and initial messages are captured at mount (session-scoped)
  const apiRef = useRef(api);
  const messagesRef = useRef(messages);

  // Body proxy — same object reference, mutated on every render so the
  // transport picks up dynamic changes (e.g. model switches) on next send.
  const bodyProxyRef = useRef<Record<string, unknown>>({});
  // Sync: add/update keys from current body, remove keys no longer present
  const currentBody = body ?? {};
  for (const k of Object.keys(bodyProxyRef.current)) {
    if (!(k in currentBody)) delete bodyProxyRef.current[k];
  }
  Object.assign(bodyProxyRef.current, currentBody);

  // The latest handler, read when a part arrives, so the chat isn't rebuilt for a new one.
  const onDataRef = useRef(onData);
  onDataRef.current = onData;

  const chat = useChat({
    transport: useMemo(
      () => new DefaultChatTransport({ api: apiRef.current, body: bodyProxyRef.current }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [],
    ),
    ...(messagesRef.current?.length ? { messages: messagesRef.current } : {}),
    onData: (part) => onDataRef.current?.(part),
    // The owner's Approve or Deny goes back to the server as soon as every call waiting on him has his answer.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  });
  const drawn = useMemo(() => joinCutSentences(chat.messages), [chat.messages]);
  const runtime = useAISDKRuntime({ ...chat, messages: drawn });
  const { addToolApprovalResponse, setMessages } = chat;
  const answer = useMemo<OwnersAnswer>(() => (a) => void addToolApprovalResponse(a), [addToolApprovalResponse]);
  const addEarlier = useMemo(
    () => (earlier: UIMessage[]) =>
      // Each page numbers its messages from zero, so they are told apart by how many were here before them.
      setMessages((now) => [...earlier.map((m) => ({ ...m, id: `${now.length}-${m.id}` })), ...now]),
    [setMessages],
  );

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <OwnersAnswerContext.Provider value={answer}>
        <AddEarlierContext.Provider value={addEarlier}>{children}</AddEarlierContext.Provider>
      </OwnersAnswerContext.Provider>
    </AssistantRuntimeProvider>
  );
}
