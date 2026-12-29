/**
 * What an outside app changes, through the adapter (./server.ts) and the real tools, on an in-memory database: the
 * day's run its calls are recorded on, the owner's yes, and a wait that ends in time.
 */
import { prismaDouble, thesisRow, agentConfigRow, positionRow, REPLAY_ACCOUNT_ID as ACCOUNT, REPLAY_ANALYST_ID as ANALYST, REPLAY_USER_ID as USER, type PrismaDouble, type Row } from "@/lib/replay";

let mockDb: PrismaDouble;
jest.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get: (_t, model: string) => (mockDb as unknown as Record<string, unknown>)[model] }) }));
const mockSent: Array<{ name: string; data: Record<string, unknown> }> = [];
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: async (event: { name: string; data: Record<string, unknown> }) => void mockSent.push(event) } }));
const mockCancel = jest.fn();
jest.mock("@/lib/alpaca", () => ({ ...jest.requireActual("@/lib/alpaca"), cancelOrder: (...a: unknown[]) => mockCancel(...a) }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => null }));

import { SAID_NO } from "@/lib/agent/owners-yes";
import { convertPersistedToUIMessages } from "@/lib/agent/convert-messages";
import { runFor, type McpCaller } from "./context";
import { answerRequest, HIS_TO_MAKE } from "./server";

const caller: McpCaller = { connectionId: "conn_1", clientName: "ChatGPT", clientId: "app_1", userId: USER, accountId: ACCOUNT, environment: "PAPER", readOnly: false, expiresAt: 0 };
const WATCH = [
  { id: "buy", action: "ENTER", source: "AGENT", predicate: { watch: "price", is: "below", value: 560 }, rationale: "The pullback to the shelf." },
  { id: "sw", action: "STOP_WATCHING", source: "AGENT", predicate: { watch: "price", is: "below", value: 520, settings: { close: true } }, rationale: "A close under the shelf breaks the base." },
];

beforeEach(() => {
  mockDb = prismaDouble({
    agentConfig: [agentConfigRow({ id: ANALYST, name: "Momentum" })],
    thesis: [thesisRow({ id: "eme", ticker: "EME", status: "WATCHING", direction: "LONG", analystId: ANALYST, triggers: structuredClone(WATCH) as Row[] })],
  });
  // The row lock a real transaction takes on the run (run-thread.ts): one at a time.
  let last: Promise<unknown> = Promise.resolve();
  (mockDb as unknown as { $transaction: unknown }).$transaction = (work: (tx: unknown) => Promise<unknown>) => (last = last.catch(() => {}).then(() => work(mockDb)));
  mockSent.length = 0;
  mockCancel.mockReset();
  process.env.ENCRYPTION_KEY = "ab".repeat(32);
  for (const level of ["log", "warn", "error"] as const) jest.spyOn(console, level).mockImplementation(() => {});
  jest.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 404 }));
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  delete process.env.ENCRYPTION_KEY;
});

const NOW = "2026-07-28";
type Reply = { content: Array<{ text: string }>; isError?: boolean; resultType?: string; inputRequests?: Record<string, { params: { message: string } }>; requestState?: string };
/** One tool call on the protocol's newest revision, from an app that can ask the owner a question unless told otherwise. */
async function call(name: string, args: Record<string, unknown>, { more = {}, asks = true, as = caller }: { more?: Record<string, unknown>; asks?: boolean; as?: McpCaller } = {}): Promise<Reply> {
  const meta = { "io.modelcontextprotocol/protocolVersion": NOW, "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" }, "io.modelcontextprotocol/clientCapabilities": asks ? { elicitation: {} } : {} };
  const res = await answerRequest(
    new Request("https://hindsight.test/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": NOW, "mcp-method": "tools/call", "mcp-name": name },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args, ...more, _meta: meta } }),
    }),
    as,
  );
  const text = await res.text();
  const json = text.trimStart().startsWith("{") ? text : text.split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).join("");
  const said = JSON.parse(json) as { result?: Reply; error?: unknown };
  if (!said.result) throw new Error(JSON.stringify(said.error));
  return said.result;
}
const NOTE = { thesis_id: "eme", note: "Waiting for the report before the base counts." };
const appRuns = () => mockDb.store.researchRun.filter((r) => String(r.id).startsWith("app-"));
const thread = (runId: string) => JSON.parse(String(mockDb.store.runMessage.find((m) => m.runId === runId && m.role === "thread")?.content ?? "[]")) as Array<{ role: string; content: Array<Record<string, unknown>> }>;
const triggers = () => (mockDb.store.thesis[0] as { triggers: Array<{ id: string; fireMode?: string }> }).triggers;

describe("the day's run", () => {
  it("the first call opens it, as the chat with no analyst opens its own, and the next goes on it", async () => {
    await call("read_knowledge_library", { topic: "archetype" });
    expect(appRuns()).toEqual([expect.objectContaining({ id: runFor(caller), userId: USER, accountId: ACCOUNT, source: "MANUAL", mode: "PRINCIPAL_CHAT", environment: "PAPER", parameters: { app: "ChatGPT" } })]);
    expect(appRuns()[0].agentConfigId ?? null).toBeNull();
    await call("write_note", NOTE);
    expect(appRuns()).toHaveLength(1);
    expect(thread(runFor(caller)).map((m) => m.role)).toEqual(["assistant", "tool", "assistant", "tool"]);
    // The note's own line names the run it was written on.
    expect(mockDb.store.thesisUpdate).toEqual([expect.objectContaining({ thesisId: "eme", runId: runFor(caller) })]);
  });

  it("calls that arrive together make one run, and every one is on its thread", async () => {
    await Promise.all([call("read_knowledge_library", { topic: "archetype" }), call("write_note", NOTE), call("read_knowledge_library", { topic: "archetype" })]);
    expect(appRuns()).toHaveLength(1);
    const ids = thread(runFor(caller)).flatMap((m) => m.content.map((p) => p.toolCallId));
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(3);
  });

  it("a new New York day, the other book, or another app is another run", () => {
    const evening = new Date("2026-12-29T04:30:00Z");
    expect(runFor(caller, evening)).toBe(runFor(caller, new Date("2026-12-28T15:00:00Z")));
    const ids = [runFor(caller, evening), runFor(caller, new Date("2026-12-29T05:30:00Z")), runFor({ ...caller, environment: "LIVE" }, evening), runFor({ ...caller, connectionId: "conn_2" }, evening)];
    expect(new Set(ids).size).toBe(4);
  });

  it("the run page replays each call: what was asked for and what came back", async () => {
    await call("write_note", NOTE);
    const messages = convertPersistedToUIMessages(thread(runFor(caller)));
    const parts = messages.flatMap((m) => m.parts as Array<Record<string, unknown>>).filter((p) => String(p.type).startsWith("tool-"));
    expect(parts).toEqual([expect.objectContaining({ type: "tool-write_note", input: NOTE, state: "output-available", output: expect.objectContaining({ ok: true }) })]);
  });

  it("a call whose arguments don't fit is on it too, with why", async () => {
    const said = await call("write_note", { thesis_id: "eme", note: "short" });
    expect(said.isError).toBe(true);
    expect(JSON.stringify(thread(runFor(caller)))).toContain("doesn't fit its arguments");
    expect(mockDb.store.thesisUpdate).toHaveLength(0);
  });

  it("when the run can't be opened, nothing runs", async () => {
    (mockDb.researchRun as unknown as Record<string, unknown>).createMany = async () => { throw new Error("the database is away"); };
    expect((await call("write_note", NOTE)).isError).toBe(true);
    expect(mockDb.store.thesisUpdate).toHaveLength(0);
  });
});

describe("the owner's yes", () => {
  const TAKE_OFF = { thesis_id: "eme", remove: [{ id: "sw", reason: "No line under it until the report is out" }] };
  const ids = () => triggers().map((t) => t.id);
  const answer = (asked: Reply, action: string, choice?: string) => ({ more: { requestState: asked.requestState, inputResponses: { owner: { action, ...(choice ? { content: { answer: choice } } : {}) } } } });

  it("a call his setting keeps for him comes back as the tool's own question, and nothing is written or recorded", async () => {
    const asked = await call("edit_triggers", TAKE_OFF);
    expect(asked.resultType).toBe("input_required");
    expect(asked.inputRequests!.owner.params.message).toBe(`Take off EME's "Stop watching if below $520 · only on the close"?\n\nNo line under it until the report is out.`);
    expect(ids()).toEqual(["buy", "sw"]);
    expect(appRuns()).toHaveLength(0);
  });

  it("Approve runs it as his yes, and the thread keeps the question and his answer", async () => {
    const said = await call("edit_triggers", TAKE_OFF, answer(await call("edit_triggers", TAKE_OFF), "accept", "Approve"));
    expect(said.isError).toBeFalsy();
    expect(ids()).toEqual(["buy"]);
    expect(JSON.stringify(mockDb.store.thesisUpdate)).toContain("with your yes in the chat");
    expect(JSON.stringify(thread(runFor(caller)))).toContain("tool-approval-request");
  });

  it.each([["accept", "Deny"], ["decline", undefined], ["cancel", undefined]])("%s %s: he said no, so nothing changes", async (action, choice) => {
    const said = await call("edit_triggers", TAKE_OFF, answer(await call("edit_triggers", TAKE_OFF), action, choice));
    expect(said.content.map((c) => c.text)).toEqual([SAID_NO]);
    expect(ids()).toEqual(["buy", "sw"]);
    expect(JSON.stringify(thread(runFor(caller)))).toContain("execution-denied");
  });

  it("an app that can't ask gets the tool's own refusal, and that the change is the owner's to make here", async () => {
    const said = await call("edit_triggers", TAKE_OFF, { asks: false });
    expect(said.content[0].text).toContain("comes off only with the stock's buy");
    expect(said.content.at(-1)!.text).toBe(HIS_TO_MAKE);
    expect(ids()).toEqual(["buy", "sw"]);
  });

  it("with no key to seal the question it is not asked, and stays refused", async () => {
    delete process.env.ENCRYPTION_KEY;
    expect((await call("edit_triggers", TAKE_OFF)).content.at(-1)!.text).toBe(HIS_TO_MAKE);
    expect(ids()).toEqual(["buy", "sw"]);
  });

  it("a yes counts for the call he was asked about, on that connection: anything else asks again", async () => {
    const yes = answer(await call("edit_triggers", TAKE_OFF), "accept", "Approve");
    const forged = { more: { ...yes.more, requestState: "made-up" } };
    const unasked = { more: { inputResponses: yes.more.inputResponses } };
    const other = { ...TAKE_OFF, remove: [{ id: "sw", reason: "Changed after he read it" }] };
    for (const [args, opts] of [[other, yes], [TAKE_OFF, forged], [TAKE_OFF, unasked], [TAKE_OFF, { ...yes, as: { ...caller, connectionId: "conn_2" } }]] as const) {
      expect((await call("edit_triggers", args, opts)).resultType).toBe("input_required");
    }
    expect(ids()).toEqual(["buy", "sw"]);
  });
});

it("a buy is made Auto by the owner in Hindsight, not by an app", async () => {
  const said = await call("edit_triggers", { thesis_id: "eme", edit: [{ id: "buy", fire_mode: "DO_IT" }] });
  expect(triggers().find((t) => t.id === "buy")!.fireMode).not.toBe("DO_IT");
  expect(said.content[0].text).toContain("Only the owner can make a buy, add or trim Auto");
});

it("a trigger the owner set is his to change, not an app's", async () => {
  Object.assign(triggers()[0], { source: "PRINCIPAL" });
  const said = await call("edit_triggers", { thesis_id: "eme", edit: [{ id: "buy", value: 540, reason: "The shelf moved down." }] });
  expect(said.content[0].text).toContain("only the owner changes or removes it");
  expect(triggers()[0]).toMatchObject({ predicate: { value: 560 }, source: "PRINCIPAL" });
});

describe("a trade is not an app's to change", () => {
  const buy = (status: string, positionStatus: string) => {
    const position = positionRow({ id: "pos", symbol: "EME", status: positionStatus, quantity: 10, analystId: ANALYST });
    mockDb.store.position.push(position);
    mockDb.store.order.push({ id: "order", positionId: "pos", position, userId: USER, accountId: ACCOUNT, environment: "PAPER", symbol: "EME", side: "BUY", quantity: 10, status, intent: "OPEN", thesisId: "eme", alpacaOrderId: status === "PENDING" ? "alp_1" : null, createdAt: new Date() } as Row);
  };
  const book = () => structuredClone([mockDb.store.thesis, mockDb.store.order, mockDb.store.position, mockDb.store.thesisUpdate]);
  const REASON = "The base broke on volume, so there is nothing left to wait for.";
  const TOOLS = [["stop_watching", { thesis_id: "eme", reason: REASON }], ["pass_on_stock", { ticker: "EME", analyst_id: ANALYST, reason: REASON }]] as const;
  const WAITS = [["AWAITING_APPROVAL", "PENDING_APPROVAL", "waiting for the owner's answer"], ["PENDING", "OPEN", "approved that hasn't filled"]] as const;
  const cases = TOOLS.flatMap(([tool, args]) => WAITS.map(([order, position, why]) => [tool, order, args, position, why] as const));

  it.each(cases)("%s with a buy %s: refused in words, and nothing is written or cancelled", async (tool, order, args, position, why) => {
    buy(order, position);
    const before = book();
    const said = await call(tool, args);
    expect(said.content[0].text).toContain(why);
    expect(said.content[0].text).toContain("in Hindsight");
    expect(book()).toEqual(before);
    expect(mockCancel).not.toHaveBeenCalled();
  });

  it.each(TOOLS)("%s: a buy proposed as the watch was ending keeps the watch too", async (tool, args) => {
    buy("AWAITING_APPROVAL", "PENDING_APPROVAL");
    (mockDb.order as unknown as Record<string, unknown>).findFirst = async () => null;
    expect((await call(tool, args)).content[0].text).toContain("waiting for the owner's answer");
    expect(mockDb.store.order[0]).toMatchObject({ status: "AWAITING_APPROVAL" });
    expect(mockDb.store.thesisUpdate).toHaveLength(0);
  });

  it.each(TOOLS)("%s with no buy on the stock ends the watch", async (tool, args) => {
    await call(tool, args);
    expect(mockDb.store.thesis[0]).toMatchObject({ status: "RETIRED", retiredReason: "DROPPED" });
  });

  it("taking the buy trigger off leaves a buy that waits as it is", async () => {
    buy("AWAITING_APPROVAL", "PENDING_APPROVAL");
    const [, order, position] = book();
    await call("edit_triggers", { thesis_id: "eme", remove: [{ id: "buy", reason: "The shelf at $560 no longer holds the chart." }] });
    expect(triggers().map((t) => t.id)).toEqual(["sw"]);
    expect([mockDb.store.order, mockDb.store.position]).toEqual([order, position]);
  });
});

describe("the Writer", () => {
  const send = () => call("dispatch_thesis_research", { ticker: "NVDA", analyst_id: ANALYST, brief: "A base of eight weeks, and the report beat." });
  const child = () => mockDb.store.researchRun.find((r) => r.mode === "THESIS_WRITER");

  it("a send starts it as the chat's does: its own run under the day's, and the event sent before the reply", async () => {
    await send();
    expect(child()).toMatchObject({ parentRunId: runFor(caller), agentConfigId: ANALYST });
    expect(mockSent.map((e) => e.name)).toEqual(["app/thesis.write.requested"]);
  });

  it("a wait ends in time, says the Writer is still working and to call again", async () => {
    await send();
    child()!.status = "RUNNING";
    let clock = Date.now();
    const from = clock;
    jest.spyOn(Date, "now").mockImplementation(() => clock);
    jest.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void, ms = 0) => { clock += ms; setImmediate(run); return 0; }) as unknown as typeof setTimeout);
    const said = await call("wait_for_thesis_refresh", { child_run_id: String(child()!.id) });
    expect(clock - from).toBeLessThan(215_000);
    expect(clock - from).toBeGreaterThan(190_000);
    expect(said.isError).toBeFalsy();
    expect(said.content[0].text).toContain("still working");
    expect(said.content[0].text).toContain("call wait_for_thesis_refresh again with the same child_run_id");
  });
});
