/**
 * old-lookups.ts — the chat never reads an old lookup as today's numbers.
 *
 * A chat is one long thread. On 2026-11-04 the owner came back to a chat
 * begun Oct 27, and it told him MU was $932.24 (+2.28%) and up on his cost.
 * That was its Oct 27 get_portfolio_context result, read back word for word;
 * MU was at $808, down 11% on the cost. Nothing told the model what day it
 * was or when a lookup ran.
 *
 * So: every message from the owner reaches the model with the time on it, and a
 * lookup older than LOOKUP_SHELF_LIFE_MS reaches it as one line saying it worked,
 * when it ran, and to look again. Not as an error: on Dec 21 the chat read
 * hidden Dec 18 lookups as failures and took back numbers that were true. A change the chat made (a trade, an edit, a note)
 * keeps its result, so the chat never redoes one it already made.
 */
import type { ModelMessage, UIMessage } from "ai";

export const LOOKUP_SHELF_LIFE_MS = 15 * 60_000;

/** Tools that change something. Their results are the record of what was done. */
const CHANGES = new Set([
  "record_thesis",
  "pass_on_stock",
  "update_thesis",
  "edit_triggers",
  "set_conviction",
  "set_catalyst_date",
  "stop_watching",
  "watch_again",
  "place_trade",
  "sell",
  "add",
  // Their names until 2026-11-18, on older chats.
  "manage_position",
  "close_position",
  "write_note",
  "dispatch_thesis_research",
  "ask_question",
  "suggest_config",
]);

export const ET = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", ...opts });
export const whenET = (d: Date) => `${ET({ month: "short", day: "numeric" }).format(d)}, ${ET({ hour: "numeric", minute: "2-digit" }).format(d)} ET`;

function howLongAgo(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 120) return `${min} minutes`;
  const hours = Math.round(min / 60);
  if (hours < 48) return `${hours} hours`;
  return `${Math.round(hours / 24)} days`;
}

/** The earlier turns with every old lookup replaced by when it ran and "look again". */
export function hideOldLookups<M extends Omit<UIMessage, "id">>(messages: M[], now: Date): M[] {
  return messages.map((m) => {
    let changed = false;
    const parts = m.parts.map((part) => {
      const p = part as { type: string; state?: string; output?: unknown; providerExecuted?: boolean };
      if (!p.type.startsWith("tool-") || p.state !== "output-available") return part;
      // The model's own web search: its provider takes the result back only in its own shape, and refuses the call without it.
      if (p.providerExecuted) return part;
      const tool = p.type.slice("tool-".length);
      if (CHANGES.has(tool)) return part;
      const at = (p.output as { at?: unknown } | null)?.at;
      const ran = typeof at === "string" ? new Date(at) : null;
      if (ran && !Number.isNaN(ran.getTime()) && now.getTime() - ran.getTime() <= LOOKUP_SHELF_LIFE_MS) return part;
      changed = true;
      const when = ran
        ? `This ${tool} lookup worked. It ran ${whenET(ran)}, ${howLongAgo(now.getTime() - ran.getTime())} ago.`
        : `This ${tool} lookup worked. It ran in an earlier session.`;
      return { ...part, output: `${when} Its numbers are out of date, so they are hidden here. Call ${tool} again for current ones.` } as typeof part;
    });
    return changed ? { ...m, parts } : m;
  });
}

/**
 * The newest owner message with what rides on it in front: the date line (the
 * chat's record, `newest`, lib/agent/engine/agents/chat.ts). It rides on the
 * newest message, not the system prompt, so the system prompt and the history
 * before it stay cached between messages.
 */
export function withNewestParts(messages: ModelMessage[], texts: readonly string[]): ModelMessage[] {
  const i = messages.findLastIndex((m) => m.role === "user");
  if (i < 0) return messages;
  const m = messages[i] as Extract<ModelMessage, { role: "user" }>;
  const content = typeof m.content === "string" ? [{ type: "text" as const, text: m.content }] : m.content;
  const out = [...messages];
  out[i] = { ...m, content: [...texts.map((text) => ({ type: "text" as const, text })), ...content] };
  return out;
}

/**
 * The conversation with its first message as the agent's record writes it
 * (the morning run's facts and the start of the day), in place of what the
 * page sent to start it (the Run button's "Run"). With up-front calls, the
 * first message is the calls and the text (lib/agent/engine/calls.ts, firstMessages).
 */
export function withFirstMessage(messages: ModelMessage[], first: string | ModelMessage[]): ModelMessage[] {
  const i = messages.findIndex((m) => m.role === "user");
  if (i < 0) return messages;
  const out = [...messages];
  out.splice(i, 1, ...(typeof first === "string" ? [{ role: "user" as const, content: [{ type: "text" as const, text: first }] }] : first));
  return out;
}
