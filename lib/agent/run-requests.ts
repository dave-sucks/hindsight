/**
 * run-requests.ts — what a run's model call was sent, kept exactly and shown
 * on the run's page.
 *
 * A record is one RunMessage row (role "request") beside the run's thread
 * (role "thread", lib/agent/run-thread.ts): each request the call made, as
 * the JSON body that went to the provider. The run page's Context panel shows
 * it as the agent is made: its instructions (its own text and each shared
 * text, named), its context (each read, named), its message, and its tools,
 * then the raw request.
 * The 8 PM Portfolio Digest and the Market Reviewer keep their own; every
 * other agent's is kept by the model it gets from modelFor (model.ts).
 */
import { prisma } from "@/lib/prisma";
import { swatchOf, type PartId } from "@/components/docs/framework/swatch";
import type { AgentId, ContextId, SentPartManifest, Where } from "@/lib/agent/engine/types";
import { GROUP_HEADINGS } from "@/lib/agent/engine/parts";

export const REQUEST_ROLE = "request";

export interface RequestRecord {
  v: 1;
  /** Which call of the run ("Main"). */
  call: string;
  /** The agent whose record built it (lib/agent/engine/agents), when the agent engine did. Saved right after `call`, so a reader finds it in the row's first characters. */
  agent?: AgentId;
  /** The code that made it. */
  source: string;
  model: string;
  startedAt: string;
  endedAt: string;
  /** Each request the call sent, as the JSON body that went to the provider. */
  requests: unknown[];
  /** Why the call failed, when it did. */
  error?: string;
  /** Which part of the request is which, in order, when the agent engine built it. */
  parts?: SentPartManifest[];
}

/**
 * Keep a call's record on its run. A failed save is logged, never thrown.
 * `replace`: the run keeps only its newest record of this call (a chat
 * message resends the whole conversation, so one per message would pile up).
 */
export async function saveRequestRecord(runId: string, record: RequestRecord, opts: { replace?: boolean } = {}): Promise<void> {
  try {
    const content = JSON.stringify(record);
    if (opts.replace) await prisma.runMessage.deleteMany({ where: { runId, role: REQUEST_ROLE, content: { startsWith: `{"v":1,"call":${JSON.stringify(record.call)},` } } });
    await prisma.runMessage.create({ data: { runId, role: REQUEST_ROLE, content } });
  } catch (err) {
    console.error(`[${record.source}] couldn't keep what run ${runId} sent the model:`, err instanceof Error ? err.message : err);
  }
}

export interface SentPart {
  label: string;
  chars: number;
  text: string;
}

/** Which of an agent's parts a part of a request is: its instructions, its context, its message (or the conversation), its tools. */
export type SentGroup = "Instructions" | "Context" | "Message" | "Conversation" | "Tools";

/** One part of a request, in the order it was sent. */
export interface SentCategory {
  name: string;
  group: SentGroup;
  /** Its color on the Framework page (components/docs/framework/swatch.ts); null when it has none. */
  part: PartId | null;
  chars: number;
  /** Its text: whole, or for the tool menu, each tool. */
  sections: SentPart[];
  /** The file its text comes from, for a part the agent engine named. */
  source?: string;
  /** Where a fact was sent: with the instructions (where its record places it: the analyst, the playbook, the stock's situations), in the first message, or on the newest message of a conversation. Listed under Context wherever it went. */
  sentIn?: "instructions" | "first message" | "newest message";
}

export interface CallView {
  call: string;
  model: string;
  error: string | null;
  categories: SentCategory[];
  /** Characters of text sent: the categories together. */
  chars: number;
  /** The request exactly as sent, and its size as JSON. */
  raw: unknown;
  rawChars: number;
}

/** What a call's first message is, by the code that made it. */
const FIRST_MESSAGE: Record<string, string> = { "portfolio-digest": "Portfolio snapshot", "market-reviewer": "Market numbers, portfolio, the book, notes and last digest" };

/** A message's content as text: a string as is, a list of parts by their text (any other part, a tool call or its result, as JSON). */
function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return JSON.stringify(content);
  return content.map((p) => (typeof p?.text === "string" ? p.text : JSON.stringify(p))).join("\n\n");
}

const listOf = (x: unknown): Array<Record<string, unknown>> => (Array.isArray(x) ? x : []);

/**
 * One record as the run page shows it: its instructions, its first message,
 * and on a longer request (a chat message, the Writer's tailoring) the conversation since and
 * the newest message. Reads the three bodies the agents send: Chat Completions
 * (`messages`), Responses (`input`) and Anthropic (`system` and `messages`).
 */
export function viewOfRecord(r: RequestRecord): CallView {
  const body = (r.requests[r.requests.length - 1] ?? null) as Record<string, unknown> | null;
  const items = [...(body?.system !== undefined ? [{ role: "system", content: body.system }] : []), ...listOf(body?.messages), ...listOf(body?.input)];
  // An item with no content (a Responses tool call or its output) is shown whole.
  const said = (m: Record<string, unknown>) => (m.content !== undefined ? textOf(m.content) : JSON.stringify(m));
  const isSystem = (m: Record<string, unknown>) => m.role === "system" || m.role === "developer";
  // A tool result rides on a user turn in Anthropic's body; the first message is the first user turn that isn't one.
  const isToolResult = (m: Record<string, unknown>) => Array.isArray(m.content) && m.content.length > 0 && (m.content as Array<{ type?: string }>).every((p) => p?.type === "tool_result");
  // Anthropic's body merges the up-front reads' results and the first message into one user turn: split them.
  const split = (m: Record<string, unknown>) => {
    const n = m.role === "user" && Array.isArray(m.content) ? (m.content as Array<{ type?: string }>).findIndex((p) => p?.type !== "tool_result") : -1;
    return n > 0 ? [{ ...m, content: (m.content as unknown[]).slice(0, n) }, { ...m, content: (m.content as unknown[]).slice(n) }] : [m];
  };
  const talk = items.filter((m) => !isSystem(m)).flatMap(split);
  // The record's up-front reads (lib/agent/engine/calls.ts) go before its first message: each call and its reply.
  const opening = talk.findIndex((m) => m.role === "user" && !isToolResult(m));
  const reads = opening > 0 ? talk.slice(0, opening) : [];
  const rest = talk.slice(reads.length);
  const categories: SentCategory[] = [];
  const whole = (name: string, group: SentGroup, part: SentCategory["part"], text: string) => categories.push({ name, group, part, chars: text.length, sections: [{ label: name, chars: text.length, text }] });
  const named = (where: Where) => (r.parts ?? []).filter((p) => p.where === where);
  /** A text by the parts the engine named in it: the parts, then what follows them (the person's words) as `after`. Whole when they don't add up. */
  const show = (where: Where, text: string, name: string, after?: string) => {
    const cut = byParts(named(where), text);
    if (!cut || (cut.after && !after)) return void whole(name, where === "instructions" ? "Instructions" : "Message", "read", text);
    // The instructions are its files; the facts sent with them are listed after them, under Context.
    categories.push(...cut.parts.filter((c) => c.sentIn !== "instructions"), ...cut.parts.filter((c) => c.sentIn === "instructions"));
    if (cut.after) whole(after!, "Message", "message", cut.after);
  };
  const instructions = items.filter(isSystem).map(said).join("\n\n");
  if (instructions) show("instructions", instructions, "Instructions");
  if (reads.length) whole("Its reads before it starts", "Context", "read", reads.map(said).join("\n\n"));
  const first = FIRST_MESSAGE[r.source] ?? "First message";
  if (rest.length) {
    // A conversation's only message carries what rides on its newest one.
    if (named("message").length) show("message", said(rest[0]), first);
    else if (rest.length === 1 && named("newest").length) show("newest", said(rest[0]), first, first);
    else whole(first, "Message", "read", said(rest[0]));
  }
  if (rest.length > 2) whole("The conversation so far", "Conversation", null, rest.slice(1, -1).map(said).join("\n\n"));
  if (rest.length > 1) {
    const newest = said(rest[rest.length - 1]);
    if (named("newest").length) show("newest", newest, "Newest message", "Newest message");
    else whole("Newest message", "Conversation", null, newest);
  }
  // The tools it was offered: an agent's menu, counted as sent and shown spaced out.
  // A function tool by its name, a provider's own (OpenAI's web search) by its type.
  const tools = (listOf(body?.tools) as Array<{ function?: { name?: string }; name?: string; type?: string }>).map((t) => ({
    label: t.function?.name ?? t.name ?? t.type ?? "tool",
    chars: JSON.stringify(t).length,
    text: JSON.stringify(t, null, 2),
  }));
  if (tools.length) categories.push({ name: "Tool menu", group: "Tools", part: "tools", chars: tools.reduce((n, t) => n + t.chars, 0), sections: tools });
  return {
    call: r.call,
    model: r.model,
    error: r.error ?? null,
    categories,
    chars: categories.reduce((n, c) => n + c.chars, 0),
    raw: body,
    rawChars: JSON.stringify(body).length,
  };
}

/**
 * The engine's parts, one row each, cut from the front of what was sent by
 * their sizes and the separator before each; what follows the last part
 * (the person's words on a chat message) is `after`. Null when there are no
 * parts or the text doesn't add up to them (a request changed after it was
 * built). A part with no text this run is not shown.
 */
export function byParts(parts: SentPartManifest[], text: string): { parts: SentCategory[]; after: string } | null {
  const cut = cutByParts(parts, text);
  if (!cut) return null;
  return {
    parts: parts.flatMap((p, i) =>
      p.chars > 0
        ? [{ name: p.title, group: groupOf(p), part: swatchOf(p), chars: p.chars, sections: sectionsOf(p, cut.texts[i]), source: p.source, ...(p.kind === "context" || p.kind === "line" ? { sentIn: SENT_IN[p.where] } : {}) }]
        : [],
    ),
    after: cut.after,
  };
}

/** A text cut into the engine's parts, as `byParts` reads it: each part's text in order, and what follows them. */
function cutByParts(parts: SentPartManifest[], text: string): { texts: string[]; after: string } | null {
  if (!parts.length) return null;
  let at = 0;
  const texts: string[] = [];
  parts.forEach((p, i) => {
    at += i === 0 ? 0 : (p.sep ?? "\n\n").length;
    texts.push(text.slice(at, at + p.chars));
    at += p.chars;
  });
  if (parts.map((p, i) => (i === 0 ? "" : (p.sep ?? "\n\n")) + texts[i]).join("") !== text.slice(0, at)) return null;
  // After the parts, a blank line and the rest of the message.
  const tail = text.slice(at);
  if (tail && !tail.startsWith("\n\n")) return null;
  return { texts, after: tail.slice(2) };
}

/**
 * The facts a call sent in its first message, each by its id and word for
 * word as it went that day. Null when the record names no parts (one saved
 * before 2026-11-18) or its first message doesn't add up to them. A replay
 * sends them in place of the facts as they are when it runs
 * (lib/agent/yardstick/day-facts.ts).
 */
export function factsSentFirst(r: RequestRecord): Partial<Record<ContextId, string>> | null {
  const body = (r.requests[0] ?? null) as Record<string, unknown> | null;
  const first = [...listOf(body?.messages), ...listOf(body?.input)].find((m) => m.role !== "system" && m.role !== "developer");
  return first?.content !== undefined ? factsInMessage(r.parts ?? [], textOf(first.content)) : null;
}

/**
 * A first message's facts by their ids, cut by its named parts, a group's
 * heading taken off (the engine prints it), a part kept under an id that is
 * a call today (the market numbers) too. Null when the text doesn't add up
 * to the parts.
 */
export function factsInMessage(parts: SentPartManifest[], text: string): Partial<Record<ContextId, string>> | null {
  const named = parts.filter((p) => p.where === "message");
  const cut = cutByParts(named, text);
  if (!cut) return null;
  const facts: Partial<Record<ContextId, string>> = {};
  named.forEach((p, i) => {
    if (p.kind !== "context") return;
    const heading = Object.values(GROUP_HEADINGS).map((h) => `${h}\n\n`).find((h) => cut.texts[i].startsWith(h));
    facts[p.id as ContextId] = heading ? cut.texts[i].slice(heading.length) : cut.texts[i];
  });
  return facts;
}

const SENT_IN = { instructions: "instructions", message: "first message", newest: "newest message" } as const;

/** A part's text in its sections: an instruction file's own words and each import, where each starts; one section when it names none or they don't add up. */
function sectionsOf(p: SentPartManifest, text: string): SentPart[] {
  const whole = [{ label: p.title, chars: text.length, text }];
  if (!p.sections?.length || p.sections.reduce((n, s) => n + s.chars, 0) !== text.length) return whole;
  let at = 0;
  return p.sections.map((s) => {
    const part = { label: s.label, chars: s.chars, text: text.slice(at, at + s.chars) };
    at += s.chars;
    return part;
  });
}

/**
 * A named part's group: its instruction files are its instructions; every
 * fact is its context, the ones sent with the instructions too (the analyst,
 * the playbook, the stock's situations); the date line is context; the
 * message its message. A part kept before the three parts (kind "block")
 * reads by where it went.
 */
const groupOf = (p: SentPartManifest): SentGroup =>
  p.kind === "line" || p.kind === "context" ? "Context"
  : p.where === "instructions" ? "Instructions"
  : p.kind === "message" ? "Message"
  // Kept before the three parts: an agent's own words in its first message were its ask.
  : p.kind === "own" ? "Message"
  : "Context";

/** A run's records, oldest first, as its page shows them. */
export async function loadRunRequests(runId: string): Promise<CallView[]> {
  const rows = await prisma.runMessage.findMany({ where: { runId, role: REQUEST_ROLE }, orderBy: { createdAt: "asc" }, select: { content: true } });
  return rows.flatMap((row) => {
    try {
      const r = JSON.parse(row.content) as RequestRecord;
      return r?.v === 1 && Array.isArray(r.requests) ? [viewOfRecord(r)] : [];
    } catch {
      return [];
    }
  });
}
