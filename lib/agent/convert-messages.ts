/**
 * Convert persisted messages (mixed UIMessage + ModelMessage) back to
 * UIMessage[] for replaying completed agent runs via useChatRuntime.
 *
 * The agent route's onFinish saves [...clientUIMessages, ...responseModelMessages].
 * UIMessages have `parts` arrays; ModelMessages have `content` arrays with
 * `role: "assistant"` or `role: "tool"`.
 *
 * Output uses AI SDK v6 UIMessage format where tool parts are:
 *   { type: "tool-{toolName}", toolCallId, state: "output-available", input, output }
 *
 * The tool name is encoded in the `type` field (e.g. "tool-get_market_overview"),
 * NOT as a separate `toolName` prop. assistant-ui's runtime extracts the name via
 * getStaticToolName() which does: type.split("-").slice(1).join("-").
 *
 * A call that waited for the owner's yes (lib/agent/owners-yes.ts) replays as it
 * stands: still asking (`approval-requested`, its question beside it as a
 * `data-owners-ask` part), approved (its result, `approval.approved: true`), or
 * denied (`output-denied`). One he left waiting to write a new message reads as
 * a no.
 */

import type { UIMessage } from "ai";
import { ASK_PART, askPart, unansweredAsDenied, type OwnersAsk } from "@/lib/agent/owners-yes";

/**
 * Ids for the messages the writer never gave one to.
 *
 * A minted id cannot reuse one already in the payload, because **a minted id
 * comes back**: the agent route persists `[...clientUIMessages,
 * ...responseModelMessages]`, and the client's messages carry whatever ids
 * this file minted when the thread was last hydrated. So the stored thread
 * accumulates real `replay-N` ids, and a counter restarting at zero on the
 * next hydration hands `replay-0` to a NEW id-less message while an OLD one
 * still holds it. assistant-ui then refuses the whole thread — "a message
 * with the same id already exists in the parent tree" — and the chat renders
 * an error instead of the conversation.
 *
 * Seen live 2026-09-21 on a resumed chat: messages 1–3 were stored carrying
 * `replay-0`, `replay-1`, `replay-2` from an earlier hydration, and the last
 * three turns had been appended as raw ModelMessages with no ids at all.
 * Every reload reproduced it.
 *
 * Minting against the ids actually present fixes threads already in that
 * state, which is why it happens here rather than only at the write path.
 */
function makeIdMinter(raw: unknown[]): () => string {
  const taken = new Set<string>();
  for (const rawMsg of raw) {
    if (!rawMsg || typeof rawMsg !== "object") continue;
    const msg = rawMsg as Record<string, unknown>;
    if (typeof msg.id === "string") taken.add(msg.id);
    // Tool call ids are minted from the same well and collide the same way.
    const parts = Array.isArray(msg.parts) ? msg.parts : Array.isArray(msg.content) ? msg.content : [];
    for (const part of parts as Record<string, unknown>[]) {
      if (part && typeof part.toolCallId === "string") taken.add(part.toolCallId);
    }
  }
  let n = 0;
  return () => {
    let id = `replay-${n++}`;
    while (taken.has(id)) id = `replay-${n++}`;
    taken.add(id);
    return id;
  };
}

/**
 * Detect whether a raw message object is a UIMessage (has `parts`) or a
 * ModelMessage (has `content` as array with typed parts).
 */
function isUIMessage(msg: Record<string, unknown>): boolean {
  return Array.isArray(msg.parts);
}

/**
 * Unwrap a ToolResultOutput (from ModelMessage) to the raw tool result value.
 * ModelMessage tool-result parts store output as { type: "json"|"text", value: ... }.
 * UIMessage tool parts just store the raw value directly.
 */
function unwrapToolOutput(output: unknown): unknown {
  if (output && typeof output === "object" && "type" in output && "value" in output) {
    const wrapped = output as { type: string; value: unknown };
    if (wrapped.type === "json" || wrapped.type === "text") {
      return wrapped.value;
    }
  }
  // Already unwrapped or unknown format — return as-is
  return output;
}

/**
 * Build a v6 tool part with the correct type format.
 * AI SDK v6 uses `type: "tool-{toolName}"` (not "tool-invocation").
 */
function makeToolPart(opts: {
  toolName: string;
  toolCallId: string;
  input: unknown;
  output?: unknown;
  state: string;
  providerExecuted?: boolean;
}): UIMessage["parts"][number] {
  return {
    type: `tool-${opts.toolName}`,
    toolCallId: opts.toolCallId,
    state: opts.state,
    input: opts.input,
    ...(opts.output !== undefined ? { output: opts.output } : {}),
    // The model's own web search: its result rides in the assistant message, and without this flag it is sent back as a call with no result.
    ...(opts.providerExecuted ? { providerExecuted: true } : {}),
  } as unknown as UIMessage["parts"][number];
}

/**
 * Convert the raw persisted JSON array into UIMessage[] that useChatRuntime
 * can accept as initialMessages with proper tool parts.
 */
/** When a saved message was said (run-thread.ts `stamped`), kept for the page's timestamp; nothing when it has none. */
function timeOf(msg: Record<string, unknown>): { metadata?: { createdAt: string } } {
  const meta = msg.metadata;
  const at = meta && typeof meta === "object" ? (meta as { createdAt?: unknown }).createdAt : undefined;
  return typeof at === "string" ? { metadata: { createdAt: at } } : {};
}

export function convertPersistedToUIMessages(raw: unknown[]): UIMessage[] {
  const genId = makeIdMinter(raw);
  const result: UIMessage[] = [];
  // Track the current assistant UIMessage being built so we can attach
  // tool results from subsequent "tool" ModelMessages.
  let currentAssistant: UIMessage | null = null;

  for (const rawMsg of raw) {
    const msg = rawMsg as Record<string, unknown>;

    // ── Already a UIMessage (from the client input) ──────────────────
    if (isUIMessage(msg)) {
      currentAssistant = null;
      const rawParts = msg.parts as Record<string, unknown>[];
      const parts: UIMessage["parts"] = [];
      for (const p of rawParts) {
        if (p.type === "text") {
          parts.push({ type: "text", text: p.text as string });
        } else if (p.type === "tool-invocation") {
          // Legacy v5 format — convert to v6 "tool-{name}" format
          const toolName = p.toolName as string;
          parts.push(
            makeToolPart({
              toolName,
              toolCallId: (p.toolCallId as string) || genId(),
              input: p.args ?? p.input ?? {},
              output: p.result ?? p.output,
              state: p.state === "result" ? "output-available" : (p.state as string) ?? "output-available",
            }),
          );
        } else if (
          typeof p.type === "string" &&
          (p.type as string).startsWith("tool-")
        ) {
          // Already v6 format (type: "tool-{name}") — pass through with normalization
          parts.push({
            type: p.type,
            toolCallId: (p.toolCallId as string) || genId(),
            state: p.state ?? "output-available",
            input: p.input ?? p.args ?? {},
            ...(p.output !== undefined ? { output: p.output } : {}),
            ...(p.result !== undefined && p.output === undefined ? { output: p.result } : {}),
            ...(typeof p.errorText === "string" ? { errorText: p.errorText } : {}),
            ...(p.providerExecuted === true ? { providerExecuted: true } : {}),
            // The owner's yes: the approval it waits on or the answer he gave.
            ...(p.approval && typeof p.approval === "object" ? { approval: p.approval } : {}),
          } as unknown as UIMessage["parts"][number]);
        } else if (p.type === `data-${ASK_PART}`) {
          // The question a call asked the owner, beside it.
          parts.push(p as unknown as UIMessage["parts"][number]);
        }
      }
      result.push({
        id: (msg.id as string) || genId(),
        role: msg.role as UIMessage["role"],
        parts,
        ...timeOf(msg),
      });
      continue;
    }

    const role = msg.role as string;
    const content = msg.content as unknown;

    // ── User ModelMessage ────────────────────────────────────────────
    if (role === "user") {
      currentAssistant = null;
      const parts: UIMessage["parts"] = [];
      if (typeof content === "string") {
        parts.push({ type: "text", text: content });
      } else if (Array.isArray(content)) {
        for (const c of content) {
          const p = c as Record<string, unknown>;
          if (p.type === "text") {
            parts.push({ type: "text", text: p.text as string });
          }
        }
      }
      result.push({ id: genId(), role: "user", parts, ...timeOf(msg) });
      continue;
    }

    // ── Assistant ModelMessage ────────────────────────────────────────
    if (role === "assistant") {
      const uiMsg: UIMessage = {
        id: genId(),
        role: "assistant",
        parts: [],
        ...timeOf(msg),
      };

      if (Array.isArray(content)) {
        for (const c of content) {
          const p = c as Record<string, unknown>;
          if (p.type === "text" && (p.text as string)?.length > 0) {
            uiMsg.parts.push({ type: "text", text: p.text as string });
          } else if (p.type === "tool-call") {
            // ModelMessage tool-call: { type: "tool-call", toolCallId, toolName, input }
            // Convert to UIMessage: { type: "tool-{toolName}", toolCallId, state, input }
            // State starts as "input-available" — will be upgraded to "output-available"
            // when the corresponding tool-result ModelMessage is processed.
            uiMsg.parts.push(
              makeToolPart({
                toolName: p.toolName as string,
                toolCallId: p.toolCallId as string,
                input: p.input ?? p.args ?? {},
                state: "input-available",
                providerExecuted: p.providerExecuted === true,
              }),
            );
          } else if (p.type === "tool-result") {
            // The model's own web search answers inside an assistant message, not in a tool message: this one, or the
            // next when it called one of our tools beside the search.
            const toolPart = toolPartOf([uiMsg], p.toolCallId) ?? toolPartOf(result, p.toolCallId);
            if (toolPart) {
              toolPart.state = "output-available";
              toolPart.output = unwrapToolOutput(p.output ?? p.result);
            }
          } else if (p.type === "tool-approval-request") {
            // The call waits for the owner's yes: asking, until a result answers it. Its question goes beside it.
            const toolPart = toolPartOf([uiMsg], p.toolCallId);
            if (toolPart) {
              toolPart.state = "approval-requested";
              toolPart.approval = { id: p.approvalId as string };
            }
            const ask = p.ask as OwnersAsk | undefined;
            if (typeof ask?.ask === "string" && typeof p.toolCallId === "string") {
              uiMsg.parts.push(askPart(p.toolCallId, ask) as unknown as UIMessage["parts"][number]);
            }
          }
        }
      }

      currentAssistant = uiMsg;
      result.push(uiMsg);
      continue;
    }

    // ── Tool ModelMessage (results) ──────────────────────────────────
    if (role === "tool") {
      if (!Array.isArray(content)) continue;

      for (const c of content) {
        const p = c as Record<string, unknown>;
        if (p.type === "tool-result") {
          // ModelMessage tool-result: { type: "tool-result", toolCallId, toolName, output }
          // output is ToolResultOutput: { type: "json"|"text", value: ... }
          // Need to unwrap to raw value for UIMessage format. A call the owner
          // answered has its result in the next turn, after the page's own
          // copy of the message that asked: it is found wherever it is.
          const toolPart = toolPartOf(currentAssistant ? [currentAssistant] : [], p.toolCallId) ?? toolPartOf(result, p.toolCallId);

          if (toolPart) {
            const output = (p.output ?? p.result) as { type?: unknown; reason?: unknown } | undefined;
            const approval = toolPart.approval as { id: string } | undefined;
            if (output?.type === "execution-denied") {
              // The owner said no.
              toolPart.state = "output-denied";
              toolPart.approval = { id: approval?.id ?? genId(), approved: false, ...(typeof output.reason === "string" ? { reason: output.reason } : {}) };
            } else {
              toolPart.state = "output-available";
              toolPart.output = unwrapToolOutput(output);
              if (approval) toolPart.approval = { id: approval.id, approved: true };
            }
          }
        }
      }
      continue;
    }
  }

  return unansweredAsDenied(result);
}

/** The tool part of this call, the latest message first. */
function toolPartOf(messages: UIMessage[], toolCallId: unknown): Record<string, unknown> | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const found = messages[i].parts.find((part) => {
      const raw = part as Record<string, unknown>;
      return typeof raw.type === "string" && raw.type.startsWith("tool-") && raw.toolCallId === toolCallId;
    });
    if (found) return found as Record<string, unknown>;
  }
  return undefined;
}
