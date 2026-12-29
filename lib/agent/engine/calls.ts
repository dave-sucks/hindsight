/**
 * An agent's up-front calls: the reads its record lists (`calls`), made by
 * the engine before the model starts and sent as real earlier calls, the way
 * Claude Code shows a file as its Read tool's result. Each goes through the
 * tool's own code, from the run's full registry, whether or not the tool is
 * on the agent's list (the list says what the agent may call later), and the
 * model reads its reply exactly as it would had it made the call itself.
 * The run page draws them with the tool rows it already has (callsThread).
 */
import { asSchema, type ModelMessage, type ToolResultPart } from "ai";
import type { OwnersAsk } from "@/lib/agent/owners-yes";
import type { AgentRecord, BuiltRequest, CallArg, FromRun, MadeCall, Subject, UpFrontRun } from "./types";

type Output = ToolResultPart["output"];

/** A tool as the AI SDK holds it: its schema, its code, and its own view of a result. */
interface ToolLike {
  inputSchema?: unknown;
  execute?: (input: unknown, options: { toolCallId: string; messages: ModelMessage[] }) => unknown;
  /** Whether the call waits for the owner's yes, and the question it puts to him (define-tool.ts). */
  needsApproval?: (input: unknown, options: { toolCallId: string }) => Promise<boolean>;
  ownersAsk?: (toolCallId: string) => OwnersAsk | undefined;
  toModelOutput?: (o: { toolCallId: string; input: unknown; output: unknown }) => Output | PromiseLike<Output>;
}

const isFromRun = (v: unknown): v is FromRun => !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && typeof (v as FromRun).fromRun === "string";

/** An argument with the run's values filled in: what the run is about, null when it has none. */
export function filled(arg: CallArg, subject: Subject): unknown {
  if (Array.isArray(arg)) return arg.map((a) => filled(a, subject));
  if (isFromRun(arg)) {
    if (!(arg.fromRun in subject)) throw new Error(`a run about ${subject.kind} has no ${arg.fromRun}`);
    return (subject as unknown as Record<string, unknown>)[arg.fromRun] ?? null;
  }
  // An argument the run has no value for is left out (the chat at the portfolio level has no analyst: every analyst's).
  if (arg && typeof arg === "object") return Object.fromEntries(Object.entries(arg).flatMap(([k, v]) => ((x) => (x === null && isFromRun(v) ? [] : [[k, x]]))(filled(v as CallArg, subject))));
  return arg;
}

/** The result as the model reads it: the AI SDK's own conversion (createToolModelOutput in `ai`), the tool's toModelOutput when it has one. */
async function forModel(tool: ToolLike, toolCallId: string, input: unknown, output: unknown): Promise<Output> {
  if (tool.toModelOutput) return await tool.toModelOutput({ toolCallId, input, output });
  return typeof output === "string" ? { type: "text", value: output } : { type: "json", value: (output === undefined ? null : output) as never };
}

/** A call as a replay or a test has it in hand: the text its tool sent the model. */
export function handCall(tool: string, input: unknown, text: string, i = 1): MadeCall {
  return { toolCallId: `upfront-${i}`, tool, input, output: { ok: true, summary: text }, forModel: { type: "text", value: text }, at: "" };
}

/** The first made call of a tool, as its tool returned it; null when the run made none, or it failed. */
export function readOf(calls: readonly MadeCall[] | null | undefined, tool: string): { ok?: boolean; data?: unknown } | null {
  const out = calls?.find((c) => c.tool === tool)?.output as { ok?: boolean; data?: unknown } | undefined;
  return out?.ok ? out : null;
}

/** The arguments as the SDK reads a model's call: through the tool's schema, its defaults filled in. */
async function readInput(tool: ToolLike, input: unknown): Promise<{ input: unknown } | { misfit: string }> {
  const check = await asSchema(tool.inputSchema as never).validate?.(input);
  if (check && !check.success) return { misfit: check.error.message };
  return { input: check ? check.value : input };
}

/** The question this call puts to the owner before it runs, when his setting keeps what it does for him (owners-yes.ts). Null when it needs no yes, or runTool would refuse it. */
export async function askOf(toolset: UpFrontRun["toolset"], call: Pick<MadeCall, "toolCallId" | "tool"> & { input: unknown }): Promise<OwnersAsk | null> {
  const tool = toolset?.[call.tool] as unknown as ToolLike | undefined;
  if (!tool?.needsApproval) return null;
  const read = await readInput(tool, call.input);
  if ("misfit" in read || !(await tool.needsApproval(read.input, { toolCallId: call.toolCallId }))) return null;
  return tool.ownersAsk?.(call.toolCallId) ?? null;
}

/**
 * One tool run with no model: the arguments through the tool's own schema, its code, then the result as the model reads
 * it. An agent's up-front calls and the tools offered over MCP (lib/mcp/server.ts) both run here. A tool the set doesn't
 * have, or arguments that don't fit, throw; a tool that throws answers with its error. `who` is who called; `messages`
 * is the conversation the tool is handed, which carries the owner's yes when he gave one (`yesRecord`).
 */
export async function runTool(who: string, toolset: UpFrontRun["toolset"], call: Pick<MadeCall, "toolCallId" | "tool"> & { input: unknown; messages?: ModelMessage[] }): Promise<MadeCall> {
  const { toolCallId, tool: name } = call;
  const tool = toolset?.[name] as unknown as ToolLike | undefined;
  if (!tool?.execute) throw new Error(`${who} calls ${name}, which the run's tools don't have`);
  const read = await readInput(tool, call.input);
  if ("misfit" in read) throw new Error(`${who}'s call of ${name} doesn't fit its arguments: ${read.misfit}`);
  const { input } = read;
  try {
    const output = await tool.execute(input, { toolCallId, messages: call.messages ?? [] });
    return { toolCallId, tool: name, input, output, forModel: await forModel(tool, toolCallId, input, output), at: new Date().toISOString() };
  } catch (err) {
    // A tool that throws: the model reads the error, as the SDK sends it.
    const error = err instanceof Error ? err.message : String(err);
    return { toolCallId, tool: name, input, output: { ok: false, error }, forModel: { type: "error-text", value: error }, at: new Date().toISOString() };
  }
}

/** Make the record's up-front calls for the run, in its order, each through its tool's own schema and code. */
export async function makeCalls(record: Pick<AgentRecord, "id" | "calls">, run: UpFrontRun): Promise<MadeCall[]> {
  return Promise.all((record.calls ?? []).map(async (c, i) => runTool(record.id, run.toolset, { toolCallId: `upfront-${i + 1}`, tool: c.tool, input: filled(c.input as CallArg, run.subject) })));
}

/** A record's up-front calls as a replay or a test has them: each reply's text (by tool; a tool called twice has its texts in call order; a tool with none, an empty reply), no tool to run, and the record's arguments filled from the run's ids given. */
export function answered(record: Pick<AgentRecord, "id" | "calls">, subject: object, texts: Readonly<Record<string, string | readonly string[] | null | undefined>>): MadeCall[] {
  const used: Record<string, number> = {};
  return (record.calls ?? []).map((c, i) => {
    const t = texts[c.tool];
    const text = (typeof t === "string" ? t : t?.[(used[c.tool] = (used[c.tool] ?? -1) + 1)]) ?? "";
    // An id the replay wasn't given stays as the record wrote it.
    const input = (() => {
      try {
        return filled(c.input as CallArg, subject as Subject);
      } catch {
        return c.input;
      }
    })();
    return { toolCallId: `upfront-${i + 1}`, tool: c.tool, input, output: text, forModel: { type: "text", value: text }, at: new Date().toISOString() };
  });
}

/** A part a run kept before its reads became calls (the market numbers, the market digest), as the reply a replay gives the call; a run that kept none says so. */
export function recordedReply(pieces: readonly { id: string; text: string }[] | null | undefined, id: string): string {
  return pieces?.find((p) => p.id === id)?.text ?? "Not recorded for this run.";
}

/** Made calls as the model is sent them: an earlier turn of calls, then their results. */
export function callsTurn(calls: readonly MadeCall[]): ModelMessage[] {
  return [
    { role: "assistant", content: calls.map((c) => ({ type: "tool-call" as const, toolCallId: c.toolCallId, toolName: c.tool, input: c.input })) },
    { role: "tool", content: calls.map((c) => ({ type: "tool-result" as const, toolCallId: c.toolCallId, toolName: c.tool, output: c.forModel })) },
  ];
}

/** The first message as the model is sent it: the record's up-front calls as an earlier turn, then the message; with none, the text as always. */
export function firstTurn(request: BuiltRequest): { prompt: string } | { messages: ModelMessage[] } {
  const calls = request.calls ?? [];
  if (!calls.length) return { prompt: request.message };
  return { messages: [...callsTurn(calls), { role: "user", content: request.message }] };
}

/** A conversation with the calls made for its newest message just before that message. */
export function withNewestCalls(messages: ModelMessage[], calls: readonly MadeCall[] | null | undefined): ModelMessage[] {
  const i = messages.findLastIndex((m) => m.role === "user");
  if (i < 0 || !calls?.length) return messages;
  return [...messages.slice(0, i), ...callsTurn(calls), ...messages.slice(i)];
}

/** The first message as messages, for a turn that goes on from it (the morning run's work-list turn). */
export function firstMessages(request: BuiltRequest): ModelMessage[] {
  const turn = firstTurn(request);
  return "prompt" in turn ? [{ role: "user", content: turn.prompt }] : turn.messages;
}

/** The up-front calls as the run's thread keeps them, for the run page's tool rows: the calls, then their results as the screen gets them. */
export function callsThread(request: Pick<BuiltRequest, "calls">): unknown[] {
  const calls = request.calls ?? [];
  if (!calls.length) return [];
  const at = calls.map((c) => c.at).sort().pop()!;
  return [
    { role: "assistant", content: calls.map((c) => ({ type: "tool-call", toolCallId: c.toolCallId, toolName: c.tool, input: c.input })), metadata: { createdAt: at } },
    { role: "tool", content: calls.map((c) => ({ type: "tool-result", toolCallId: c.toolCallId, toolName: c.tool, output: { type: "json", value: c.output } })), metadata: { createdAt: at } },
  ];
}

