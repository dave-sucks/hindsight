/**
 * prompt-cache.ts — Anthropic's prompt cache, turned on where the app calls
 * Claude.
 *
 * OpenAI caches a repeated prefix by itself. Anthropic caches only up to a
 * point the request marks, and the app never marked one: every chat step and
 * every writer step paid full price for the same system prompt and tool
 * definitions (two chat turns on 2026-10-06: 1,294,838 input tokens, 0 read
 * from the cache). Anthropic reads tools first, then the system prompt, then
 * the messages, so one mark after the last tool, one after the system prompt
 * and one on each step's last message cache everything that repeats.
 *
 * A request to any other provider is returned unchanged.
 *
 * OpenAI caches by itself, but routes by a key: a request lands on a cache
 * that holds its prefix only when it carries the key the last one did. The
 * key is the agent and the analyst it works for (the book, for an agent of
 * the whole account), never the run, so a trigger run reads the prefix the
 * same analyst's last trigger run left, and the cache keeps it 24 hours
 * (docs/plans/TOOLS.md, PR 0). It changes no text sent.
 */
import { convertToModelMessages, type ModelMessage, type SystemModelMessage, type ToolSet, type UIMessage } from "ai";
import { withoutBookCard } from "@/lib/agent/book-card";

const EPHEMERAL = { anthropic: { cacheControl: { type: "ephemeral" as const } } };

/** OpenAI's cache options for an agent working for one analyst, or for one book when it works for none: the same key on every run, kept 24 hours. */
export function openaiCache(agent: string, workingFor: string): { promptCacheKey: string; promptCacheRetention: "24h" } {
  return { promptCacheKey: `${agent}:${workingFor}`, promptCacheRetention: "24h" };
}

/** The system prompt, marked as the end of a cached prefix on Anthropic. */
export function cachedSystem(provider: string, text: string): string | SystemModelMessage {
  return provider === "anthropic" ? { role: "system", content: text, providerOptions: EPHEMERAL } : text;
}

/** The tool set with its last tool marked, so every definition before it is cached on Anthropic. */
export function cachedTools<T extends Record<string, unknown>>(provider: string, tools: T): T {
  const names = Object.keys(tools);
  const last = names[names.length - 1];
  if (provider !== "anthropic" || last === undefined) return tools;
  return { ...tools, [last]: { ...(tools[last] as object), providerOptions: EPHEMERAL } };
}

/** The step's messages with the last one marked, so the next step reads the conversation so far from the cache. */
export function cachedMessages(provider: string, messages: ModelMessage[]): ModelMessage[] {
  const last = messages[messages.length - 1];
  if (provider !== "anthropic" || !last) return messages;
  return [...messages.slice(0, -1), { ...last, providerOptions: { ...last.providerOptions, ...EPHEMERAL } } as ModelMessage];
}

/** A tool merged into another: a turn saved before the merge reads its calls through the tool it became. */
export const MERGED_TOOLS: Readonly<Record<string, string>> = { get_theses: "get_stocks" };

/** The tools a saved turn's results read through: the run's own, and each merged name as the tool it became. */
export function toolsForHistory<T>(tools: Record<string, T>): Record<string, T> {
  const merged = Object.entries(MERGED_TOOLS).filter(([, to]) => tools[to]).map(([from, to]) => [from, tools[to]] as const);
  return { ...Object.fromEntries(merged), ...tools };
}

/** Earlier turns as the model reads them: each tool result through its tool's own view (forModel), not the UI copy; never the book's card. */
export function historyForModel(messages: Array<Omit<UIMessage, "id">>, tools: ToolSet): Promise<ModelMessage[]> {
  return convertToModelMessages(withoutBookCard(messages), { tools: toolsForHistory(tools) as ToolSet });
}
