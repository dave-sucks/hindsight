/**
 * The agent engine's shapes (docs/plans/AGENT_ENGINE.md). Client-safe: the
 * Agents page and the Context panel read them.
 *
 * An agent is three things: its instructions, its context and its tools.
 * - Instructions: one markdown file (./agents/<agent>.md), the same on every
 *   run; it imports the files it shares with other agents ("@rules.md",
 *   "@research-rules.md").
 * - Context: its up-front calls (`calls`), reads of the registry's tools made
 *   before the model starts and sent as earlier calls and their replies (./calls.ts).
 * - Tools: the tools it may call.
 * The run's task is the message, written by whoever starts the run. Every first
 * message opens with one line the engine writes: the date and time in ET, and
 * the account.
 */

import type { ToolResultPart, ToolSet } from "ai";

export type SubjectKind = "thesis" | "analyst" | "account" | "chat";

/** The book a run is in: the account and whether it is paper or live. */
export interface InBook {
  userId: string;
  accountId: string;
  environment: "PAPER" | "LIVE";
}

/** What a run is about: its up-front calls take their ids from it (`fromRun`). */
export type Subject =
  | (InBook & { kind: "account" })
  | (InBook & { kind: "analyst"; analystId: string })
  /** A stock one analyst covers: its thesis, or none yet when the Writer writes a stock for the first time. */
  | (InBook & { kind: "thesis"; analystId: string; ticker: string; thesisId: string | null })
  /** The owner's chat: pinned to one analyst, or at the portfolio level. */
  | (InBook & { kind: "chat"; analystId: string | null });

export type SubjectOf<K extends SubjectKind> = Extract<Subject, { kind: K }>;

/** A run, as its up-front calls are made for it. */
export interface UpFrontRun<S extends Subject = Subject> {
  subject: S;
  now: Date;
  /** The run's tools: every up-front call runs through them. */
  toolset?: ToolSet;
  /** The record's up-front calls, made by the runner that needed them first (./calls.ts): not made again. */
  calls?: MadeCall[];
}

/** An instruction file: one markdown file in ./agents/. */
export type InstructionFile = `${string}.md`;



export type AgentId = "portfolio_manager" | "look_back" | "desk_review" | "writer" | "holding_refresh" | "trigger_run" | "post_trade_writeup" | "after_buy" | "morning_run" | "chat" | "market_reviewer" | "portfolio_digest" | DiscoveryAgentId;

/** A discovery agent's id: "discovery", or "discovery_" and its name. One kind, run by one run (lib/agent/discovery/run.ts); a new one needs no code of its own. */
export type DiscoveryAgentId = `discovery${string}`;


/** A value an up-front call takes from what the run is about: its stock, its thesis, its analyst, its account, or paper or live. Null when the run has none (the Writer's first look has no thesis yet). */
export interface FromRun {
  fromRun: "ticker" | "thesisId" | "analystId" | "accountId" | "environment";
}

/** An argument of an up-front call: a value as written, or one the run fills. */
export type CallArg = string | number | boolean | null | FromRun | readonly CallArg[] | { readonly [key: string]: CallArg };

/** A read the engine makes before the model starts: a tool from the registry, called with these arguments. */
export interface UpFrontCall {
  tool: string;
  input: { readonly [key: string]: CallArg };
}

/** An up-front call once the engine has made it. */
export interface MadeCall {
  toolCallId: string;
  tool: string;
  /** The arguments it ran with: the record's, the run's values filled in, as the tool's schema read them. */
  input: unknown;
  /** What the tool returned, as the screen gets it. */
  output: unknown;
  /** What the model reads of it: the AI SDK's own conversion of the result (the tool's toModelOutput when it has one). */
  forModel: ToolResultPart["output"];
  /** When it was made, ISO. */
  at: string;
}

/** What a run hands the engine about itself. */
export interface AgentInput {
  now: Date;
  environment: "PAPER" | "LIVE";
  /** The run's task, written by whoever starts it; last in the first message. None in a conversation: there it is your message. */
  message?: string | null;
  /** The stocks this run's book holds and watches, for a reply that may name only those (the Market Reviewer's notes). */
  stocks?: readonly string[];
}

export interface AgentRecord {
  id: AgentId;
  name: string;
  /** What it decides, in a sentence. */
  does: string;
  /** When it runs, for an agent an event starts. A scheduled agent's time is its line in the schedule (whenItRuns, ./schedule.ts), never a second copy here; one an event also starts names only the event. */
  runsWhen?: string;
  /** Who writes its message: a person, another agent, the trigger check or the schedule. */
  messageFrom: string;
  /** What its run is about: the account, an analyst, a thesis, or the chat. Its up-front calls take their ids from it. */
  subject: SubjectKind;
  model: string;
  maxSteps: number;
  /** How long its model call may run before it is stopped, in milliseconds. The agent runner (./run.ts) runs only a record that names one. */
  timeoutMs?: number;
  /** Its instructions: its one instruction file (the files it imports inside it). */
  instructions: readonly InstructionFile[];
  /**
   * Its reads up front, each a real call of a tool in the registry, made by
   * the engine before the model starts and sent as an earlier call and its
   * reply (./calls.ts), before the first message. A tool here need not be on
   * `tools`, which lists what the agent may call itself. Never chosen by a
   * stock's state.
   */
  calls?: readonly UpFrontCall[];
  /** A conversation (the chat): its first message is yours, and the date line and its up-front calls ride on each new one. */
  conversation?: true;
  /** The tools it may call, by name (lib/agent/tools). */
  tools: readonly string[];
  /** The most web searches one call makes (Anthropic's search; OpenAI's takes no cap). */
  searchesPerCall?: number;
  /** OpenAI's Chat Completions API instead of Responses. */
  api?: "chat" | "responses";
  /** How hard its model thinks before each reply. Left out: the model's own default, which on gpt-5.4 is no thinking. Read by the agent runner (./run.ts) and the trigger run's job (lib/inngest/functions/tactical-run.ts); the chat's is its mode's (lib/agent/modes.ts). */
  effort?: "low" | "medium" | "high";
  /** The reply's budget, its thinking counted; a reply cut off there fails the run. */
  maxOutputTokens?: number;
  /** A reply that is data: its name, and its JSON schema, made from the run's input only. */
  reply?: { name: string; schema: (input: AgentInput) => Record<string, unknown> };
  /** Its reply is its write-up, which the runner keeps under its name for the account's agents and the home page to read (lib/agent/writeups.ts); when the reply is data, the field that is the write-up. */
  writeup?: { field?: string };
  /** What it hands back. */
  output: string;
}

/** A record the agent runner (./run.ts) can run: one that names its time limit. */
export type RunnableRecord = AgentRecord & { timeoutMs: number };

/** Where a part of a request went: the instructions, the first message, or the newest message of a conversation. */
export type Where = "instructions" | "message" | "newest";

/**
 * What a part of a request is: the agent's instruction file (its imports
 * inside it), the date line, or the run's task (the message). "shared" is a
 * rules file, and "context" a fact block, in a run saved before ER-189.
 */
export type PartKind = "own" | "shared" | "line" | "context" | "message";

/** One part of a built request, as the run keeps it (lib/agent/run-requests.ts). */
export interface SentPartManifest {
  /** An instruction file's name, "line" or "message" (a fact's id in a run saved before ER-189). */
  id: string;
  title: string;
  kind: PartKind;
  where: Where;
  /** The file the text comes from. */
  source: string;
  chars: number;
  /** An instruction file's parts, in order: its own words and each file it imports, where each starts. */
  sections?: Array<{ label: string; chars: number }>;
  /** What was sent before it ("" for the first part). */
  sep?: string;
}

export interface BuiltRequest {
  /** The record it was built from: the run keeps it with what it sent (RequestRecord.agent). */
  agent: AgentId;
  instructions: string;
  message: string;
  /** Every part, in order: its instructions first, then its first message. */
  parts: SentPartManifest[];
  tools: readonly string[];
  /** Its up-front calls, made, in the record's order; none when its record lists none. Sent with the first message (./calls.ts, firstTurn). */
  calls?: MadeCall[];
}

/** What rides on a conversation's newest message: the date line, and the record's up-front calls made for it. */
export interface BuiltNewest {
  /** The record it was built from. */
  agent: AgentId;
  texts: string[];
  parts: SentPartManifest[];
  /** Its up-front calls, made for this message, sent before it (./calls.ts, withNewestCalls). */
  calls?: MadeCall[];
}

/** An agent's own instruction file: its one document. */
export const ownFile = (r: Pick<AgentRecord, "instructions">): InstructionFile | null => r.instructions[0] ?? null;

/** The model's own web search, when its record lists `web_search`, named for the page: whose, and its cap (lib/agent/model.ts `toolsByName`). */
export const providerToolNames = (r: Pick<AgentRecord, "model" | "tools" | "searchesPerCall">): string[] =>
  r.tools.includes("web_search") ? [`${r.model.startsWith("claude") ? "Anthropic" : "OpenAI"}'s web search${r.searchesPerCall ? `, up to ${r.searchesPerCall} searches` : ""}`] : [];

/** An up-front call as the page names it: the tool, and each argument, one the run fills by what it takes. */
export function callInWords(tool: string, input: Readonly<Record<string, unknown>>): string {
  const word = (v: unknown): string =>
    v && typeof v === "object" && !Array.isArray(v) && typeof (v as FromRun).fromRun === "string"
      ? `the run's ${(v as FromRun).fromRun}`
      : Array.isArray(v)
        ? `[${(v.length > 4 ? [...v.slice(0, 3).map(word), `${v.length - 3} more`] : v.map(word)).join(", ")}]`
        : v && typeof v === "object"
          ? JSON.stringify(v)
          : String(v);
  return `${tool}(${Object.entries(input).map(([k, v]) => `${k}: ${word(v)}`).join(", ")})`;
}
