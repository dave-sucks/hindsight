/**
 * An agent's up-front calls: the reads its record lists (`calls`), made by
 * the engine before the model starts and sent as real earlier calls, the way
 * Claude Code shows a file as its Read tool's result. Each goes through the
 * tool's own code, from the run's full registry, whether or not the tool is
 * on the agent's list (the list says what the agent may call later), and the
 * model reads its reply exactly as it would had it made the call itself.
 *
 * The first message, in cache order: the calls that are the same on every
 * run, then the date line, then the calls that change, then the rest of the
 * first message (its reads and the run's task). A read says its own time
 * inside its reply. Where a model's API takes no call it didn't make, each
 * goes as text under the exact call, in the same order.
 *
 * The run page draws the calls with the tool rows it already has: they are
 * saved in the run's thread as a tool call and its result (callsThread).
 */
import { asSchema, type ModelMessage, type ToolResultPart } from "ai";
import { cachedMessage } from "@/lib/agent/prompt-cache";
import type { ContextRun, Subject } from "@/lib/agent/context";
import { SEP } from "./engine";
import type { AgentRecord, BuiltRequest, CallArg, FromRun, MadeCall } from "./types";

type Output = ToolResultPart["output"];

/** A tool as the AI SDK holds it: its schema, its code, and its own view of a result. */
interface ToolLike {
  inputSchema?: unknown;
  execute?: (input: unknown, options: { toolCallId: string; messages: ModelMessage[] }) => unknown;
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
  if (arg && typeof arg === "object") return Object.fromEntries(Object.entries(arg).map(([k, v]) => [k, filled(v as CallArg, subject)]));
  return arg;
}

/** The result as the model reads it: the AI SDK's own conversion (createToolModelOutput in `ai`), the tool's toModelOutput when it has one. */
async function forModel(tool: ToolLike, toolCallId: string, input: unknown, output: unknown): Promise<Output> {
  if (tool.toModelOutput) return await tool.toModelOutput({ toolCallId, input, output });
  return typeof output === "string" ? { type: "text", value: output } : { type: "json", value: (output === undefined ? null : output) as never };
}

/** Make the record's up-front calls for the run, in its order, each through its tool's own schema and code. */
export async function makeCalls(record: Pick<AgentRecord, "id" | "calls">, run: ContextRun): Promise<MadeCall[]> {
  return Promise.all(
    (record.calls ?? []).map(async (c, i): Promise<MadeCall> => {
      const tool = run.toolset?.[c.tool] as unknown as ToolLike | undefined;
      if (!tool?.execute) throw new Error(`${record.id} calls ${c.tool}, which the run's tools don't have`);
      const toolCallId = `upfront-${i + 1}`;
      // As the SDK reads a model's call: the arguments through the tool's schema (its defaults filled in).
      const given = filled(c.input as CallArg, run.subject);
      const check = await asSchema(tool.inputSchema as never).validate?.(given);
      let input: unknown = given;
      if (check) {
        if (!check.success) throw new Error(`${record.id}'s call of ${c.tool} doesn't fit its arguments: ${check.error.message}`);
        input = check.value;
      }
      try {
        const output = await tool.execute(input, { toolCallId, messages: [] });
        return { toolCallId, tool: c.tool, input, output, forModel: await forModel(tool, toolCallId, input, output), sameEveryRun: !!c.sameEveryRun, at: new Date().toISOString() };
      } catch (err) {
        // A tool that throws: the model reads the error, as the SDK sends it.
        const error = err instanceof Error ? err.message : String(err);
        return { toolCallId, tool: c.tool, input, output: { ok: false, error }, forModel: { type: "error-text", value: error }, sameEveryRun: !!c.sameEveryRun, at: new Date().toISOString() };
      }
    }),
  );
}

/**
 * Whether a model's API takes a call it didn't make as an earlier call.
 * Checked live Dec 16, 2026: Anthropic and OpenAI's Responses API both do, on
 * the request's tool list or off it, with tools or none, the conversation
 * opening on the call. OpenAI's Chat Completions wasn't checked: there the
 * calls go as text.
 */
export function takesMadeCalls(model: string, api?: "chat" | "responses"): boolean {
  return model.startsWith("claude") || api !== "chat";
}

/** The exact call, as text: the tool and the arguments it ran with. */
export const callLine = (c: Pick<MadeCall, "tool" | "input">): string => `${c.tool}(${JSON.stringify(c.input)})`;

/** A reply as text: its text, or its JSON. */
function replyText(o: Output): string {
  if (o.type === "text" || o.type === "error-text") return o.value;
  return JSON.stringify("value" in o ? o.value : o);
}

/** The first message's date line, and the rest of it (its reads and the run's task). */
function split(request: BuiltRequest): { line: string; rest: string } {
  const line = request.parts.find((p) => p.where === "message");
  if (line?.kind !== "line") return { line: "", rest: request.message };
  return { line: request.message.slice(0, line.chars), rest: request.message.slice(line.chars + SEP.length) };
}

/** Calls as an earlier turn: the calls, then their results. */
const asTurn = (calls: MadeCall[]): ModelMessage[] => [
  { role: "assistant", content: calls.map((c) => ({ type: "tool-call" as const, toolCallId: c.toolCallId, toolName: c.tool, input: c.input })) },
  { role: "tool", content: calls.map((c) => ({ type: "tool-result" as const, toolCallId: c.toolCallId, toolName: c.tool, output: c.forModel })) },
];

/**
 * The first message as the model is sent it. With no up-front calls, the
 * text, as always. With them, in cache order: the calls the same on every
 * run (marked as the end of a cached prefix on Anthropic), the date line,
 * the calls that change, then the rest; each as a real earlier call, or as
 * text under the exact call where the API takes none.
 */
export function firstTurn(request: BuiltRequest, model: string, api?: "chat" | "responses"): { prompt: string } | { messages: ModelMessage[] } {
  const calls = request.calls ?? [];
  if (!calls.length) return { prompt: request.message };
  const same = calls.filter((c) => c.sameEveryRun);
  const changing = calls.filter((c) => !c.sameEveryRun);
  const { line, rest } = split(request);
  if (!takesMadeCalls(model, api)) {
    const asText = (c: MadeCall) => `${callLine(c)}\n${replyText(c.forModel)}`;
    return { prompt: [...same.map(asText), line, ...changing.map(asText), rest].filter(Boolean).join(SEP) };
  }
  const out: ModelMessage[] = [];
  if (same.length) {
    const [called, replied] = asTurn(same);
    out.push(called, cachedMessage(model.startsWith("claude") ? "anthropic" : "openai", replied));
  }
  if (!changing.length) return { messages: [...out, { role: "user", content: request.message }] };
  out.push({ role: "user", content: line }, ...asTurn(changing));
  if (rest) out.push({ role: "user", content: rest });
  return { messages: out };
}

/** The first message as messages, for a turn that goes on from it (the morning run's work-list turn). */
export function firstMessages(request: BuiltRequest, model: string, api?: "chat" | "responses"): ModelMessage[] {
  const turn = firstTurn(request, model, api);
  return "prompt" in turn ? [{ role: "user", content: turn.prompt }] : turn.messages;
}

/**
 * The up-front calls as the run's thread keeps them, for the run page's tool
 * rows: one call message and one result message, in the order the model read
 * them, each result as the screen gets it and timed when it was made.
 */
export function callsThread(request: Pick<BuiltRequest, "calls">): unknown[] {
  const calls = [...(request.calls ?? [])].sort((a, b) => Number(b.sameEveryRun) - Number(a.sameEveryRun));
  if (!calls.length) return [];
  const last = calls.map((c) => c.at).sort().pop()!;
  return [
    { role: "assistant", content: calls.map((c) => ({ type: "tool-call", toolCallId: c.toolCallId, toolName: c.tool, input: c.input })), metadata: { createdAt: last } },
    { role: "tool", content: calls.map((c) => ({ type: "tool-result", toolCallId: c.toolCallId, toolName: c.tool, output: { type: "json", value: c.output } })), metadata: { createdAt: last } },
  ];
}
