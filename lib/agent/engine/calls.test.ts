/**
 * Up-front calls (./calls.ts): a record lists tool calls, the engine makes
 * them before the model starts and sends them as real earlier calls, in
 * cache order, through the tools' own code, whether or not a tool is on the
 * agent's list; as text under the exact call where an API takes none.
 */
jest.mock("@/lib/agent/context", () => ({ loadContext: async () => ({ context: {} }) }));

import { generateText, stepCountIs, tool, type ModelMessage, type ToolSet } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { z } from "zod";
import type { Subject } from "@/lib/agent/context";
import { buildAgentRequest } from "./build";
import { callLine, callsThread, firstMessages, firstTurn, makeCalls, takesMadeCalls } from "./calls";
import { composeAgentRequest, dateLine } from "./engine";
import type { AgentRecord, BuiltRequest } from "./types";

const NOW = new Date("2026-12-16T15:00:00Z");
const SUBJECT: Subject = { kind: "thesis", userId: "u1", accountId: "acc1", environment: "PAPER", analystId: "a1", ticker: "SMMT", thesisId: "t1" };

/** Two reads: one whose reply the model reads as text (its toModelOutput), one as JSON. */
const toolset = {
  get_quote: tool({
    description: "A stock's price.",
    inputSchema: z.object({ ticker: z.string(), detail: z.enum(["line", "full"]).default("line") }),
    execute: async ({ ticker, detail }) => ({ ok: true, summary: `${ticker} at ${detail}`, data: { ticker, price: 14.2, asOf: "2026-12-16T15:00:00Z" } }),
    toModelOutput: ({ output }) => ({ type: "text", value: `${output.data.ticker} 14.20, as of 10:00 ET` }),
  }),
  get_playbooks: tool({
    description: "An analyst's playbooks.",
    inputSchema: z.object({ analyst: z.string() }),
    execute: async ({ analyst }) => ({ ok: true, analyst, playbooks: ["Pullback"] }),
  }),
} as unknown as ToolSet;

const record = (over: Partial<AgentRecord> = {}): AgentRecord => ({
  id: "trigger_run",
  name: "Test agent",
  does: "Tests.",
  messageFrom: "the test",
  subject: "thesis",
  model: "gpt-5.4",
  maxSteps: 3,
  instructions: [],
  context: ["message"],
  tools: [],
  output: "Nothing.",
  ...over,
});

const CALLS: AgentRecord["calls"] = [
  { tool: "get_quote", input: { ticker: { fromRun: "ticker" } } },
  { tool: "get_playbooks", input: { analyst: { fromRun: "analystId" } }, sameEveryRun: true },
];

const run = { subject: SUBJECT, now: NOW, toolset };
const build = (over: Partial<AgentRecord> = {}) => buildAgentRequest(record({ calls: CALLS, ...over }), { now: NOW, environment: "PAPER", message: "Look at $SMMT." }, run);

const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
const said = (text: string) => ({ content: [{ type: "text", text }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] });

/** A model that answers each request in turn, keeping every prompt it was sent. */
function model(answers: unknown[]) {
  const prompts: Array<Array<{ role: string; content: unknown; providerOptions?: unknown }>> = [];
  const m = new MockLanguageModelV3({
    doGenerate: async (opts: { prompt: unknown }) => {
      prompts.push(JSON.parse(JSON.stringify(opts.prompt)));
      return answers[Math.min(prompts.length - 1, answers.length - 1)];
    },
  } as never);
  return { m, prompts };
}

const partsOf = (m: { content: unknown }) => m.content as Array<Record<string, unknown>>;

describe("a record's up-front calls", () => {
  it("no calls: the request and what is sent are as before", async () => {
    const request = await buildAgentRequest(record(), { now: NOW, environment: "PAPER", message: "Look at $SMMT." }, run);
    expect("calls" in request).toBe(false);
    expect(firstTurn(request, "gpt-5.4")).toEqual({ prompt: request.message });
    expect(firstTurn(request, "claude-sonnet-4-6")).toEqual({ prompt: request.message });
    expect(callsThread(request)).toEqual([]);
  });

  it("each call runs through its tool's own schema and code, with the run's values and the schema's defaults, in the record's order", async () => {
    const request = await build();
    expect(request.calls!.map((c) => [c.tool, c.input])).toEqual([
      ["get_quote", { ticker: "SMMT", detail: "line" }],
      ["get_playbooks", { analyst: "a1" }],
    ]);
    expect(request.calls![0].forModel).toEqual({ type: "text", value: "SMMT 14.20, as of 10:00 ET" });
    expect(request.calls![1].forModel).toEqual({ type: "json", value: { ok: true, analyst: "a1", playbooks: ["Pullback"] } });
    expect(callLine(request.calls![0])).toBe('get_quote({"ticker":"SMMT","detail":"line"})');
  });

  it("cache order: the calls the same on every run, the date line, the calls that change, then the message", async () => {
    const request = await build();
    const { messages } = firstTurn(request, "gpt-5.4") as { messages: ModelMessage[] };
    expect(messages.map((m) => m.role)).toEqual(["assistant", "tool", "user", "assistant", "tool", "user"]);
    expect(partsOf(messages[0]).map((p) => p.toolName)).toEqual(["get_playbooks"]);
    expect(messages[2].content).toBe(dateLine(NOW, "PAPER"));
    expect(partsOf(messages[3])).toEqual([{ type: "tool-call", toolCallId: "upfront-1", toolName: "get_quote", input: { ticker: "SMMT", detail: "line" } }]);
    expect(partsOf(messages[4])).toEqual([{ type: "tool-result", toolCallId: "upfront-1", toolName: "get_quote", output: { type: "text", value: "SMMT 14.20, as of 10:00 ET" } }]);
    expect(messages[5].content).toBe("Look at $SMMT.");
    // Nothing is marked for OpenAI, which caches a prefix by itself.
    expect(messages.some((m) => m.providerOptions)).toBe(false);
  });

  it("on Anthropic the calls the same on every run end a cached prefix, and only they are marked", async () => {
    const { messages } = firstTurn(await build(), "claude-sonnet-4-6") as { messages: ModelMessage[] };
    expect(messages[1].providerOptions).toEqual({ anthropic: { cacheControl: { type: "ephemeral" } } });
    expect(messages.filter((m) => m.providerOptions)).toHaveLength(1);
  });

  it("with no call that changes, the whole first message follows the calls the same on every run", async () => {
    const request = await build({ calls: [CALLS[1]] });
    const { messages } = firstTurn(request, "gpt-5.4") as { messages: ModelMessage[] };
    expect(messages.map((m) => m.role)).toEqual(["assistant", "tool", "user"]);
    expect(messages[2].content).toBe(request.message);
  });

  it("an API that takes no call it didn't make gets each reply as text under the exact call, in the same order", async () => {
    const request = await build();
    expect(takesMadeCalls("gpt-5.4", "chat")).toBe(false);
    expect(firstTurn(request, "gpt-5.4", "chat")).toEqual({
      prompt: [
        'get_playbooks({"analyst":"a1"})\n{"ok":true,"analyst":"a1","playbooks":["Pullback"]}',
        dateLine(NOW, "PAPER"),
        'get_quote({"ticker":"SMMT","detail":"line"})\nSMMT 14.20, as of 10:00 ET',
        "Look at $SMMT.",
      ].join("\n\n"),
    });
    expect(firstMessages(request, "gpt-5.4", "chat")).toEqual([{ role: "user", content: (firstTurn(request, "gpt-5.4", "chat") as { prompt: string }).prompt }]);
  });

  it("Anthropic and OpenAI's Responses API take calls the model didn't make", () => {
    expect(takesMadeCalls("claude-sonnet-4-6")).toBe(true);
    expect(takesMadeCalls("gpt-5.4")).toBe(true);
    expect(takesMadeCalls("gpt-5.4", "responses")).toBe(true);
  });

  it("the model reads a call up front exactly as it reads the same call it made itself, the tool off its list", async () => {
    // The model makes the call itself, then answers.
    const own = model([{ content: [{ type: "tool-call", toolCallId: "c1", toolName: "get_quote", input: JSON.stringify({ ticker: "SMMT" }) }], finishReason: { unified: "tool-calls", raw: undefined }, usage, warnings: [] }, said("done")]);
    await generateText({ model: own.m, prompt: "Look at $SMMT.", tools: { get_quote: toolset.get_quote }, stopWhen: stepCountIs(3) });
    const [ownCall, ownResult] = own.prompts[1].slice(1);

    // The engine makes it, for an agent whose list doesn't have it.
    const request = await build({ calls: [CALLS[0]], tools: [] });
    const upFront = model([said("done")]);
    await generateText({ model: upFront.m, ...firstTurn(request, "gpt-5.4"), tools: {} });
    const sent = upFront.prompts[0];
    expect(sent.map((m) => m.role)).toEqual(["user", "assistant", "tool", "user"]);
    const strip = (parts: Array<Record<string, unknown>>) => parts.map(({ toolCallId: _id, ...rest }) => rest);
    expect(strip(partsOf(sent[1]))).toEqual(strip(partsOf(ownCall)));
    expect(strip(partsOf(sent[2]))).toEqual(strip(partsOf(ownResult)));
  });

  it("the thread keeps them as a tool call and its result, as the screen gets it, the same on every run first", async () => {
    const request = await build();
    const [called, replied] = callsThread(request) as Array<{ role: string; content: Array<Record<string, unknown>>; metadata: { createdAt: string } }>;
    expect(called.role).toBe("assistant");
    expect(called.content.map((p) => [p.type, p.toolName, p.input])).toEqual([
      ["tool-call", "get_playbooks", { analyst: "a1" }],
      ["tool-call", "get_quote", { ticker: "SMMT", detail: "line" }],
    ]);
    expect(replied.role).toBe("tool");
    expect(replied.content[1]).toEqual({
      type: "tool-result",
      toolCallId: "upfront-1",
      toolName: "get_quote",
      output: { type: "json", value: { ok: true, summary: "SMMT at line", data: { ticker: "SMMT", price: 14.2, asOf: "2026-12-16T15:00:00Z" } } },
    });
    expect(Number.isNaN(Date.parse(called.metadata.createdAt))).toBe(false);
  });

  it("a tool that throws: the model reads its error", async () => {
    const broken = { ...toolset, get_quote: tool({ inputSchema: z.object({ ticker: z.string() }), execute: async (): Promise<{ ok: boolean }> => { throw new Error("The vendor is down."); } }) } as unknown as ToolSet;
    const [made] = await makeCalls(record({ calls: [CALLS[0]] }), { subject: SUBJECT, now: NOW, toolset: broken });
    expect(made.forModel).toEqual({ type: "error-text", value: "The vendor is down." });
  });

  it("refuses what can't be made: a tool the run doesn't have, arguments its schema refuses, a value the run doesn't have", async () => {
    await expect(makeCalls(record({ calls: [{ tool: "get_nothing", input: {} }] }), run)).rejects.toThrow("calls get_nothing, which the run's tools don't have");
    await expect(makeCalls(record({ calls: [{ tool: "get_quote", input: { ticker: 7 } }] }), run)).rejects.toThrow("call of get_quote doesn't fit its arguments");
    const account: Subject = { kind: "account", userId: "u1", accountId: "acc1", environment: "PAPER" };
    await expect(makeCalls(record({ calls: [CALLS[0]] }), { subject: account, now: NOW, toolset })).rejects.toThrow("a run about account has no ticker");
  });

  it("a record with calls is never sent without them", () => {
    const r = record({ calls: CALLS });
    expect(() => composeAgentRequest(r, { now: NOW, environment: "PAPER", message: "x" }, { context: {} })).toThrow("makes up-front calls but they weren't made");
    const sent: BuiltRequest = composeAgentRequest(record(), { now: NOW, environment: "PAPER", message: "x" }, { context: {} });
    expect(sent.calls).toBeUndefined();
  });
});
