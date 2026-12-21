/**
 * model.ts — the one place an agent gets its model.
 *
 * The provider is built with a fetch that keeps the call's first request on
 * its run, exactly as it went over the wire (run-requests.ts), and passes
 * every request through untouched. The run page's Context panel shows it. A
 * call of many steps keeps only its first request: each later step adds to a
 * conversation the run's thread already holds.
 */
import { createOpenAI, openai } from "@ai-sdk/openai";
import { anthropic, createAnthropic } from "@ai-sdk/anthropic";
import type { LanguageModel } from "ai";
import { saveRequestRecord } from "@/lib/agent/run-requests";
import type { AgentId, SentPartManifest } from "@/lib/agent/engine/types";

export interface ModelUse {
  /** The run that keeps the request. With none, nothing is kept. */
  runId?: string | null;
  /** Which call of the run ("Main"). */
  call: string;
  /** The code that makes it. */
  source: string;
  /** OpenAI's Chat Completions API instead of Responses. A claude-* model always goes to Anthropic. */
  api?: "chat" | "responses";
  /** The run keeps only the newest record of this call (a chat keeps one, not one per message). */
  replace?: boolean;
  /** Which part of the request is which, from the agent engine; the run keeps it with the request. */
  parts?: SentPartManifest[];
  /** The agent whose record built the request, from the agent engine; kept with it. */
  agent?: AgentId;
}

/** The name every tool list gives the model's own web search (ER-132). */
export const WEB_SEARCH = "web_search";

/**
 * A run's tools by name: the one place a list of names (an agent's record, a
 * mode's allowlist) becomes the tools its model is given. `web_search` is the
 * model's own web search, Anthropic's (capped at `searches` a call when given)
 * or OpenAI's on the Responses API; it comes first, so on Anthropic the cache
 * mark goes on one of ours. A toolset that holds its own `web_search` (a
 * replay's stand-in) gives that one. Every other name is the toolset's; one it
 * lacks is left out. Dave, Dec 10: every agent searches the way you ask GPT or
 * Claude a question; our Perplexity tool and its five a run are deleted.
 */
export function toolsByName(modelId: string, names: readonly string[], toolset: Record<string, unknown>, searches?: number): Record<string, unknown> {
  const search = names.includes(WEB_SEARCH)
    ? (toolset[WEB_SEARCH] ?? (modelId.startsWith("claude") ? anthropic.tools.webSearch_20250305(searches ? { maxUses: searches } : {}) : openai.tools.webSearch({})))
    : undefined;
  const own = names.filter((n) => n !== WEB_SEARCH && toolset[n] != null).map((n) => [n, toolset[n]] as const);
  return { ...(search ? { [WEB_SEARCH]: search } : {}), ...Object.fromEntries(own) };
}

/**
 * The tools as the model's API should get them. OpenAI's Responses API holds a tool to its schema
 * strictly unless the tool says otherwise, and strictly every optional field is required, so the
 * model makes one up: every trigger run's filing search sent a made-up filing number in `read`
 * and read nothing instead of searching (Nov 2026). There each function tool says `strict: false`.
 * Chat Completions and Anthropic already leave an optional field out and get the tools as they are.
 */
export function toolsForModel<T extends Record<string, unknown>>(modelId: string, api: ModelUse["api"], tools: T): T {
  if (modelId.startsWith("claude") || api === "chat") return tools;
  return Object.fromEntries(
    Object.entries(tools).map(([name, t]) => [name, (t as { type?: string }).type === "provider" ? t : { ...(t as object), strict: false }]),
  ) as T;
}

/**
 * A Claude model's thinking: it decides how much, up to `effort`; its summary is the thinking the chat shows. An
 * edited or reloaded message changes the conversation its earlier thinking came from, which Claude can refuse: that
 * thinking is dropped instead.
 */
export function anthropicThinking(effort: "low" | "medium" | "high") {
  return { anthropic: { thinking: { type: "adaptive" as const, display: "summarized" as const, blockBinding: { prefixMismatchBehavior: "drop_block" as const } }, effort } };
}

/** The model for `modelId`, the same one each call site built before, keeping its call's first request on the run. */
export function modelFor(modelId: string, use: ModelUse): LanguageModel {
  let kept = false;
  const fetch: typeof globalThis.fetch = async (input, init) => {
    let saving: Promise<void> | undefined;
    if (!kept && use.runId && typeof init?.body === "string") {
      kept = true;
      saving = keep(use.runId, modelId, use, init.body);
    }
    // The save runs beside the request and is done before the reply is handed back.
    const res = await globalThis.fetch(input, init);
    await saving;
    return res;
  };
  if (modelId.startsWith("claude")) return createAnthropic({ fetch })(modelId);
  const openai = createOpenAI({ fetch });
  return use.api === "chat" ? openai.chat(modelId) : openai(modelId);
}

/** Save the request on the run. saveRequestRecord logs a failed save and never throws. */
async function keep(runId: string, model: string, use: ModelUse, body: string): Promise<void> {
  let sent: unknown = body;
  try {
    sent = JSON.parse(body);
  } catch {
    // Not JSON: kept as the text it was.
  }
  const at = new Date().toISOString();
  await saveRequestRecord(runId, { v: 1, call: use.call, ...(use.agent ? { agent: use.agent } : {}), source: use.source, model, startedAt: at, endedAt: at, requests: [sent], ...(use.parts ? { parts: use.parts } : {}) }, { replace: use.replace });
}
