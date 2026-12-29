/**
 * owners-yes.ts — the owner's yes in his chat: the AI SDK's tool approval.
 *
 * Some moves are the owner's by his own setting: with "Agents can only tighten a stop or a Stop watching line" on,
 * only he loosens or removes one (lib/agent/triggers/ratchet.ts). In every run an agent's call that makes one is
 * refused with the reason. In his chat he is there to answer, so the same call pauses and asks him, the way Claude
 * Code asks before a command its permissions keep for the person: Approve runs the call on his word, Deny tells the
 * agent no, with his reason when he types one. The rule is the same in every run; the chat is where he can say yes.
 *
 * The SDK carries the approval itself: `needsApproval` on the tool (define-tool.ts), the part's `approval-requested`
 * state, `addToolApprovalResponse` on the page (components/chat/chat-runtime.tsx), and the approved call run on the
 * next request. What the SDK has no place for is the question in words, which only the server can write (the stock,
 * the trigger's sentence, the agent's reason): it goes to the page as a data part keyed by the call's id
 * (`data-owners-ask`), and onto the saved thread's approval request, so a reload asks the same question.
 *
 * Pure: types from the SDK only, so the page reads the same helpers.
 */
import type { ModelMessage, UIMessage, UIMessageChunk } from "ai";

/** The question the owner answers: what the call does, as a question, and the agent's reason for it. */
export interface OwnersAsk {
  ask: string;
  why?: string;
}

/** The data part that carries a call's question to the page (`data-owners-ask`), keyed by the call's id. */
export const ASK_PART = "owners-ask";

/** The one run the owner is there to answer in: his chat. Every other run keeps the tool's own refusal. */
export const ownerIsThere = (ctx: { runMode?: string }): boolean => ctx.runMode === "PRINCIPAL_CHAT";

/** The owner's Deny, as the agent reads it: nothing ran, and he said no. */
export const SAID_NO = "The owner said no: nothing was changed.";

/** An approval left waiting when the owner wrote a new message instead: the agent reads it as a no, for this reason. */
export const NOT_ANSWERED = "Not answered: the owner wrote a new message instead.";

/**
 * Whether the owner approved this call: the SDK's own record of it, the approval response in the messages the SDK
 * hands the call it runs. A call that needed no yes has none, so it never runs as the owner's.
 */
export function yesGiven(messages: readonly ModelMessage[] | undefined, toolCallId: string | undefined): boolean {
  if (!messages || !toolCallId) return false;
  const asked = new Set<string>();
  for (const m of messages) {
    if (m.role !== "assistant" || !Array.isArray(m.content)) continue;
    for (const p of m.content) if (p.type === "tool-approval-request" && p.toolCallId === toolCallId) asked.add(p.approvalId);
  }
  return messages.some((m) => m.role === "tool" && m.content.some((p) => p.type === "tool-approval-response" && p.approved && asked.has(p.approvalId)));
}

/** The record `yesGiven` reads, for a call the owner approved outside the page: an app he connected asked him (lib/mcp/ask.ts). */
export function yesRecord(toolCallId: string): ModelMessage[] {
  const approvalId = `ask-${toolCallId}`;
  return [
    { role: "assistant", content: [{ type: "tool-approval-request", approvalId, toolCallId }] },
    { role: "tool", content: [{ type: "tool-approval-response", approvalId, approved: true }] },
  ];
}

/** The question's data part, keyed by the call's id. */
export function askPart(toolCallId: string, ask: OwnersAsk): { type: `data-${typeof ASK_PART}`; id: string; data: OwnersAsk & { toolCallId: string } } {
  return { type: `data-${ASK_PART}`, id: toolCallId, data: { toolCallId, ...ask } };
}

/** What each call of this request asked, by its id: every tool that asks (`ownersAsk`, define-tool.ts) keeps its own. */
export function asksOf(tools: Record<string, unknown>): (toolCallId: string) => OwnersAsk | undefined {
  return (toolCallId) => {
    for (const t of Object.values(tools)) {
      const ask = (t as { ownersAsk?: (id: string) => OwnersAsk | undefined } | null)?.ownersAsk?.(toolCallId);
      if (ask) return ask;
    }
    return undefined;
  };
}

/** The stream with each approval request followed by its question, for the page to draw. */
export function withAsks(stream: ReadableStream<UIMessageChunk>, askOf: (toolCallId: string) => OwnersAsk | undefined): ReadableStream<UIMessageChunk> {
  return stream.pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      transform(chunk, controller) {
        controller.enqueue(chunk);
        if (chunk.type !== "tool-approval-request") return;
        const ask = askOf(chunk.toolCallId);
        if (ask) controller.enqueue(askPart(chunk.toolCallId, ask) as UIMessageChunk);
      },
    }),
  );
}

/** A turn's messages as saved: each approval request carries its question (`ask`), so a reload asks the same one. */
export function asksSaved(messages: readonly unknown[], askOf: (toolCallId: string) => OwnersAsk | undefined): unknown[] {
  return messages.map((raw) => {
    const m = raw as { role?: unknown; content?: unknown };
    if (m?.role !== "assistant" || !Array.isArray(m.content)) return raw;
    let changed = false;
    const content = (m.content as Array<{ type?: unknown; toolCallId?: unknown }>).map((p) => {
      if (p?.type !== "tool-approval-request" || typeof p.toolCallId !== "string") return p;
      const ask = askOf(p.toolCallId);
      if (!ask) return p;
      changed = true;
      return { ...p, ask };
    });
    return changed ? { ...m, content } : raw;
  });
}

/** The questions on a message as the page holds it (assistant-ui's `data` parts), by call id. */
export function asksIn(content: readonly unknown[] | undefined): Map<string, OwnersAsk> {
  const out = new Map<string, OwnersAsk>();
  for (const raw of content ?? []) {
    const p = raw as { type?: unknown; name?: unknown; data?: { toolCallId?: unknown; ask?: unknown; why?: unknown } };
    if (p?.type !== "data" || p.name !== ASK_PART || typeof p.data?.toolCallId !== "string" || typeof p.data.ask !== "string") continue;
    out.set(p.data.toolCallId, { ask: p.data.ask, ...(typeof p.data.why === "string" && p.data.why ? { why: p.data.why } : {}) });
  }
  return out;
}

type ToolPartView = { type: string; state?: string; approval?: { id: string; approved?: boolean; reason?: string } };
const isToolPart = (p: unknown): p is ToolPartView => typeof (p as { type?: unknown })?.type === "string" && (p as { type: string }).type.startsWith("tool-");

/**
 * The thread with every approval the owner left waiting before his newest message closed as a no (`NOT_ANSWERED`).
 * The model reads each call's answer: a call with no result before a message of his breaks the request.
 */
export function unansweredAsDenied<M extends Pick<UIMessage, "role" | "parts">>(messages: M[]): M[] {
  const lastFromHim = messages.findLastIndex((m) => m.role === "user");
  return messages.map((m, i) => {
    if (i > lastFromHim || m.role !== "assistant") return m;
    let changed = false;
    const parts = m.parts.map((p) => {
      if (!isToolPart(p) || p.state !== "approval-requested" || !p.approval) return p;
      changed = true;
      return { ...p, state: "output-denied", approval: { id: p.approval.id, approved: false, reason: NOT_ANSWERED } } as unknown as typeof p;
    });
    return changed ? { ...m, parts } : m;
  });
}

/** The owner's answers on the page's last message: each approval he answered, by its approval id. */
export function answersOn(m: Pick<UIMessage, "role" | "parts"> | undefined): Map<string, { approved: boolean; reason?: string }> {
  const out = new Map<string, { approved: boolean; reason?: string }>();
  if (m?.role !== "assistant") return out;
  for (const p of m.parts) {
    if (!isToolPart(p) || p.state !== "approval-responded" || typeof p.approval?.approved !== "boolean") continue;
    out.set(p.approval.id, { approved: p.approval.approved, ...(p.approval.reason ? { reason: p.approval.reason } : {}) });
  }
  return out;
}

/** The thread with the owner's answers on the approvals it waits on; null when none of them is one it waits on. */
export function withAnswers<M extends Pick<UIMessage, "role" | "parts">>(messages: M[], answers: Map<string, { approved: boolean; reason?: string }>): M[] | null {
  if (answers.size === 0) return null;
  let answered = false;
  const out = messages.map((m) => {
    if (m.role !== "assistant") return m;
    let changed = false;
    const parts = m.parts.map((p) => {
      const a = isToolPart(p) && p.state === "approval-requested" && p.approval ? answers.get(p.approval.id) : undefined;
      if (!a) return p;
      changed = answered = true;
      return { ...p, state: "approval-responded", approval: { id: (p as ToolPartView).approval!.id, ...a } } as unknown as typeof p;
    });
    return changed ? { ...m, parts } : m;
  });
  return answered ? out : null;
}
