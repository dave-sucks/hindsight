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
// A year of days ending at $600, its last swing low at $570: what a playbook's own lines are priced from.
const mockBars = Array.from({ length: 260 }, (_, i) => {
  const back = 259 - i;
  const close = back > 40 ? 360 + (259 - back) * 1.2 : back > 20 ? 660 - (40 - back) * 4.5 : 570 + (20 - back) * 1.5;
  return { date: new Date(Date.now() - (back + 1) * 86_400_000).toISOString().slice(0, 10), open: close, high: close + 3, low: close - 3, close, volume: 1_000_000 };
});
jest.mock("@/lib/alpaca", () => ({ ...jest.requireActual("@/lib/alpaca"), cancelOrder: (...a: unknown[]) => mockCancel(...a), getDailyBars: async () => ({ feed: "sip", bars: mockBars }) }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => null }));

import { SAID_NO } from "@/lib/agent/owners-yes";
import { convertPersistedToUIMessages } from "@/lib/agent/convert-messages";
import { ADDED_ROLE, loadSavedThread } from "@/lib/agent/run-thread";
import { writes } from "@/lib/agent/tool-writes";
import { offeredTo, runFor, type McpCaller } from "./context";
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
const thread = async (runId: string) => ((await loadSavedThread(runId)) ?? []) as Array<{ role: string; content: Array<Record<string, unknown>> }>;
const triggers = () => (mockDb.store.thesis[0] as { triggers: Array<{ id: string; fireMode?: string }> }).triggers;

describe("the day's run", () => {
  it("the first call opens it, as the chat with no analyst opens its own, and the next goes on it", async () => {
    await call("read_knowledge_library", { topic: "archetype" });
    expect(appRuns()).toEqual([expect.objectContaining({ id: runFor(caller), userId: USER, accountId: ACCOUNT, source: "MANUAL", mode: "PRINCIPAL_CHAT", environment: "PAPER", parameters: { app: "ChatGPT" } })]);
    expect(appRuns()[0].agentConfigId ?? null).toBeNull();
    await call("write_note", NOTE);
    expect(appRuns()).toHaveLength(1);
    // A row for each call, and nothing read or rewritten to save it.
    expect(mockDb.store.runMessage.map((m) => m.role)).toEqual([ADDED_ROLE, ADDED_ROLE]);
    expect(mockDb.calls.filter((c) => c.startsWith("runMessage."))).toEqual(["runMessage.create", "runMessage.create"]);
    expect((await thread(runFor(caller))).map((m) => m.role)).toEqual(["assistant", "tool", "assistant", "tool"]);
    // The note's own line names the run it was written on.
    expect(mockDb.store.thesisUpdate).toEqual([expect.objectContaining({ thesisId: "eme", runId: runFor(caller) })]);
  });

  it("calls that arrive together make one run, and every one is on its thread", async () => {
    await Promise.all([call("read_knowledge_library", { topic: "archetype" }), call("write_note", NOTE), call("read_knowledge_library", { topic: "archetype" })]);
    expect(appRuns()).toHaveLength(1);
    const ids = (await thread(runFor(caller))).flatMap((m) => m.content.map((p) => p.toolCallId));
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
    const messages = convertPersistedToUIMessages(await thread(runFor(caller)));
    const parts = messages.flatMap((m) => m.parts as Array<Record<string, unknown>>).filter((p) => String(p.type).startsWith("tool-"));
    expect(parts).toEqual([expect.objectContaining({ type: "tool-write_note", input: NOTE, state: "output-available", output: expect.objectContaining({ ok: true }) })]);
  });

  it("a call whose arguments don't fit is on it too, with why", async () => {
    const said = await call("write_note", { thesis_id: "eme", note: "short" });
    expect(said.isError).toBe(true);
    expect(JSON.stringify(await thread(runFor(caller)))).toContain("doesn't fit its arguments");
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
    expect(JSON.stringify(await thread(runFor(caller)))).toContain("tool-approval-request");
  });

  it.each([["accept", "Deny"], ["decline", undefined], ["cancel", undefined]])("%s %s: he said no, so nothing changes", async (action, choice) => {
    const said = await call("edit_triggers", TAKE_OFF, answer(await call("edit_triggers", TAKE_OFF), action, choice));
    expect(said.content.map((c) => c.text)).toEqual([SAID_NO]);
    expect(ids()).toEqual(["buy", "sw"]);
    expect(JSON.stringify(await thread(runFor(caller)))).toContain("execution-denied");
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

  it("his yes counts once: he puts the line back, the app sends the same answer again, and he is asked again", async () => {
    const yes = answer(await call("edit_triggers", TAKE_OFF), "accept", "Approve");
    await call("edit_triggers", TAKE_OFF, yes);
    expect(ids()).toEqual(["buy"]);
    Object.assign(mockDb.store.thesis[0], { triggers: structuredClone(WATCH) });
    expect((await call("edit_triggers", TAKE_OFF, yes)).resultType).toBe("input_required");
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

  // The next check would fire such a line, and a fired Stop watching line ends the buy.
  const PAST_THE_PRICE = [
    ["raises the Stop watching line", { edit: [{ id: "sw", value: 900, reason: "The base has to hold here." }] }],
    ["makes another trigger one", { edit: [{ id: "buy", action: "STOP_WATCHING", condition: { watch: "price", is: "below", variable: "sma50" }, reason: "Nothing left to wait for." }] }],
    ["adds one on another measure", { add: [{ action: "STOP_WATCHING", predicate: { watch: "price", is: "below", variable: "sma50" }, rationale: "Under its 50-day the base is broken." }] }],
  ] as const;
  it.each(WAITS.flatMap(([order, position, why]) => PAST_THE_PRICE.map(([what, ops]) => [what, order, ops, position, why] as const)))("edit_triggers %s with a buy %s: refused in words, nothing written", async (_what, order, ops, position, why) => {
    buy(order, position);
    const before = book();
    const said = await call("edit_triggers", { thesis_id: "eme", ...ops });
    expect(said.content[0].text).toContain(why);
    expect(book()).toEqual(before);
  });

  it("with no buy waiting the same edit lands", async () => {
    await call("edit_triggers", { thesis_id: "eme", ...PAST_THE_PRICE[0][1] });
    expect(triggers().find((t) => t.id === "sw")).toMatchObject({ predicate: { value: 900 } });
  });

  it("a move to another playbook writes its Stop watching line, but not while a buy waits: the one it has stays", async () => {
    Object.assign(mockDb.store.agentConfig[0], { setupIds: ["PRE_CATALYST", "BASE_BREAKOUT"] });
    Object.assign(mockDb.store.thesis[0], { setupId: "BASE_BREAKOUT" });
    Object.assign(triggers()[1], { playbook: "WATCH" });
    const stops = () => (triggers() as Row[]).filter((t) => t.action === "STOP_WATCHING").map((t) => t.id);
    const unmoved = structuredClone(mockDb.store.thesis);
    buy("AWAITING_APPROVAL", "PENDING_APPROVAL");
    const said = await call("edit_triggers", { thesis_id: "eme", setup_id: "PRE_CATALYST" });
    expect(said.content[0].text).toContain("waiting for the owner's answer");
    expect(stops()).toEqual(["sw"]);
    mockDb.store.thesis.splice(0, 1, ...unmoved);
    mockDb.store.order.length = 0;
    await call("edit_triggers", { thesis_id: "eme", setup_id: "PRE_CATALYST" });
    expect(stops()).toHaveLength(1);
    expect(stops()).not.toEqual(["sw"]);
  });

  it("moving the event date a Stop watching line counts from is refused while a buy waits, and lands with none", async () => {
    triggers().push({ id: "after", action: "STOP_WATCHING", source: "AGENT", predicate: { watch: "from_date", is: "after", value: 2, variable: "event" }, rationale: "The decision is out." } as never);
    const move = () => call("set_catalyst_date", { thesis_id: "eme", catalyst_date: "2026-12-01T00:00:00Z" });
    buy("AWAITING_APPROVAL", "PENDING_APPROVAL");
    expect((await move()).content[0].text).toContain("waiting for the owner's answer");
    expect(mockDb.store.thesis[0].catalystDate ?? null).toBeNull();
    mockDb.store.order.length = 0;
    await move();
    expect(mockDb.store.thesis[0].catalystDate).toBeTruthy();
  });

  it("taking the buy trigger off leaves a buy that waits as it is", async () => {
    buy("AWAITING_APPROVAL", "PENDING_APPROVAL");
    const [, order, position] = book();
    await call("edit_triggers", { thesis_id: "eme", remove: [{ id: "buy", reason: "The shelf at $560 no longer holds the chart." }] });
    expect(triggers().map((t) => t.id)).toEqual(["sw"]);
    expect([mockDb.store.order, mockDb.store.position]).toEqual([order, position]);
  });
});

describe("an Auto trigger is the owner's: it trades with no analyst deciding", () => {
  const FLOOR = { id: "floor", action: "EXIT", source: "AGENT", predicate: { watch: "price", is: "below", value: 520 }, rationale: "Under the last swing low." };
  const hold = (over: Record<string, unknown> = {}) => Object.assign(mockDb.store.thesis[0], { status: "HOLDING", triggers: [{ ...FLOOR, ...over }] });
  const ABOVE = { watch: "price", is: "below", value: 900 };
  const edit = (args: Record<string, unknown>) => call("edit_triggers", { thesis_id: "eme", ...args });

  it.each([
    ["adds an Auto sale", {}, { add: [{ action: "EXIT", predicate: { ...ABOVE, settings: { close: true } }, rationale: "Out on a close under this.", fireMode: "DO_IT" }] }],
    ["makes the floor Auto", {}, { edit: [{ id: "floor", fire_mode: "DO_IT" }] }],
    ["raises an Auto floor", { fireMode: "DO_IT" }, { edit: [{ id: "floor", value: 900, reason: "The low moved up." }] }],
    ["slows an Auto floor", { fireMode: "DO_IT" }, { edit: [{ id: "floor", fire_mode: "ASK_NOW" }] }],
    ["takes an Auto floor off", { fireMode: "DO_IT" }, { remove: [{ id: "floor", reason: "No line is needed here." }] }],
    ["puts its own floor where an Auto one is", { fireMode: "DO_IT" }, { add: [{ action: "EXIT", predicate: ABOVE, rationale: "The low moved up." }] }],
  ])("%s: refused, and the stock's triggers are as they were", async (_what, over, args) => {
    hold(over);
    const before = structuredClone(triggers());
    const said = await edit(args);
    expect(said.resultType).not.toBe("input_required");
    expect(said.content[0].text).toMatch(/only the owner .*in Hindsight/);
    expect(triggers()).toEqual(before);
  });

  it("a rule the stock inherits from its analyst counts too: its own trigger of that kind would switch it off", async () => {
    hold();
    Object.assign(mockDb.store.agentConfig[0], { triggers: [{ id: "trail", action: "EXIT", source: "PRINCIPAL", fireMode: "DO_IT", predicate: { watch: "move", is: "below", value: 15, variable: "peak" }, rationale: "The trail." }] });
    const said = await edit({ add: [{ action: "EXIT", predicate: { watch: "move", is: "below", value: 10, variable: "peak" }, rationale: "Tighter while it runs." }] });
    expect(said.content[0].text).toContain("is set to Auto");
    expect(triggers().map((t) => t.id)).toEqual(["floor"]);
  });

  it("a sale that asks the analyst is the app's to write", async () => {
    hold();
    await edit({ edit: [{ id: "floor", value: 540, reason: "The low moved up." }] });
    expect(triggers()).toEqual([expect.objectContaining({ id: "floor", predicate: expect.objectContaining({ value: 540 }) })]);
  });

  it("the event date an Auto sale counts from is his to move", async () => {
    hold({ fireMode: "DO_IT", predicate: { watch: "from_date", is: "after", value: 1, variable: "event" } });
    expect((await call("set_catalyst_date", { thesis_id: "eme", catalyst_date: "2026-12-01T00:00:00Z" })).content[0].text).toContain("only the owner moves the date");
    expect(mockDb.store.thesis[0].catalystDate ?? null).toBeNull();
  });
});

describe("a connection to Paper changes nothing on Live", () => {
  const LIVE = "an_live";
  beforeEach(() => {
    const analyst = agentConfigRow({ id: LIVE, name: "Compounder", tradingEnvironment: "LIVE" });
    mockDb.store.agentConfig.push(analyst);
    mockDb.store.thesis.push(
      thesisRow({ id: "ceg", ticker: "CEG", status: "WATCHING", direction: "LONG", analystId: LIVE, triggers: structuredClone(WATCH) as Row[] }),
      thesisRow({ id: "sold", ticker: "VST", status: "RETIRED", retiredReason: "SOLD", direction: "LONG", analystId: LIVE, triggers: [] }),
    );
    for (const t of mockDb.store.thesis.slice(-2)) t.researchRun = { agentConfigId: LIVE, agentConfig: analyst };
  });
  const WHY = "Something happened that changes the case for the stock.";
  const CALLS: Array<[string, Record<string, unknown>]> = [
    ["write_note", { thesis_id: "ceg", note: WHY }],
    ["write_note", { tickers: ["CEG"], note: WHY }],
    ["write_note", { tickers: ["CEG", "EME"], note: WHY }],
    ["write_note", { analyst_id: LIVE, note: WHY }],
    ["write_note", { whole_account: true, note: WHY }],
    ["edit_triggers", { thesis_id: "ceg", edit: [{ id: "buy", value: 550, reason: WHY }] }],
    ["set_conviction", { thesis_id: "ceg", conviction: "LOW", conviction_rationale: WHY }],
    ["set_catalyst_date", { thesis_id: "ceg", catalyst_date: "2027-03-01T00:00:00Z" }],
    ["watch_stock", { ticker: "NVDA", analyst_id: LIVE, reason: WHY, review_after_next_report: true, why: "To read the margin in the next report." }],
    ["pass_on_stock", { ticker: "NVDA", analyst_id: LIVE, reason: WHY }],
    ["stop_watching", { thesis_id: "ceg", reason: WHY }],
    ["watch_again", { thesis_id: "sold" }],
    ["dispatch_thesis_research", { ticker: "NVDA", analyst_id: LIVE, brief: WHY }],
    ["dispatch_thesis_research", { ticker: "CEG", analyst_id: "Compounder", brief: WHY }],
  ];
  const written = () => structuredClone([mockDb.store.thesis, mockDb.store.thesisUpdate, mockDb.store.sharedNote, mockDb.store.researchRun.filter((r) => r.mode === "THESIS_WRITER")]);

  it("every tool that writes is tried here, submit_thesis in its own test", () => {
    expect([...new Set(CALLS.map(([tool]) => tool)), "submit_thesis"].sort()).toEqual(offeredTo(caller).filter((t) => writes(t)).sort());
  });

  it.each(CALLS)("%s %j: refused with what to do, and nothing is written", async (tool, args) => {
    const before = written();
    const said = await call(tool, args);
    expect(said.content[0].text).toContain("this app is connected to Paper");
    expect(said.content[0].text).toContain("Settings → Connections");
    expect(written()).toEqual(before);
    expect(mockSent).toEqual([]);
  });

  it("connected to Live, the same change lands", async () => {
    await call("set_conviction", { thesis_id: "ceg", conviction: "LOW", conviction_rationale: WHY }, { as: { ...caller, environment: "LIVE" } });
    expect(mockDb.store.thesis.find((t) => t.id === "ceg")).toMatchObject({ conviction: "LOW" });
  });

  it("a stock we hold is on the account its shares are in, whatever its analyst trades now", async () => {
    const position = positionRow({ id: "pos", symbol: "EME", status: "OPEN", quantity: 10, analystId: ANALYST, environment: "LIVE" });
    mockDb.store.position.push(position);
    mockDb.store.order.push({ id: "order", positionId: "pos", position, symbol: "EME", status: "FILLED", intent: "OPEN", thesisId: "eme", createdAt: new Date() } as Row);
    Object.assign(mockDb.store.thesis[0], { status: "HOLDING" });
    expect((await call("write_note", NOTE)).content[0].text).toContain("this stock's shares are in the Live account");
    expect(mockDb.store.thesisUpdate).toHaveLength(0);
  });
});

describe("a new stock from an app is on the app's day", () => {
  it.each([
    ["watch_stock", { ticker: "NVDA", analyst_id: ANALYST, reason: "I want it back after the report.", review_after_next_report: true, why: "To read the margin in the next report." }],
    ["pass_on_stock", { ticker: "NVDA", analyst_id: ANALYST, reason: "Its growth rests on one customer, so it doesn't fit." }],
  ])("%s: its line is on that run, and the thesis on its analyst's manual run", async (tool, args) => {
    await call(tool, args);
    const made = mockDb.store.thesis.find((t) => t.ticker === "NVDA")!;
    expect(made.researchRunId).toBe(`manual-${ANALYST}`);
    expect(mockDb.store.thesisUpdate).toEqual([expect.objectContaining({ thesisId: made.id, type: "CREATED", runId: runFor(caller) })]);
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

  it("three new stocks a day, across every conversation: the fourth is refused with what to do, and a rewrite still goes", async () => {
    const sendOne = (ticker: string) => call("dispatch_thesis_research", { ticker, analyst_id: ANALYST, brief: "A base of eight weeks, and the report beat." });
    for (const t of ["NVDA", "AMD", "AVGO"]) await sendOne(t);
    const said = await sendOne("MU");
    expect(said.content[0].text).toContain("3 new stocks a day");
    expect(said.content[0].text).toContain("$MU can be sent tomorrow, or the owner can send it from Hindsight today");
    expect(mockSent).toHaveLength(3);
    await sendOne("EME");
    expect(mockSent).toHaveLength(4);
  });

  it("a wait ends in time, says the Writer is still working and to call again", async () => {
    await send();
    child()!.status = "RUNNING";
    let clock = Date.now();
    const from = clock;
    jest.spyOn(Date, "now").mockImplementation(() => clock);
    jest.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void, ms = 0) => { clock += ms; setImmediate(run); return 0; }) as unknown as typeof setTimeout);
    const said = await call("wait_for_thesis_refresh", { child_run_id: String(child()!.id) });
    expect(clock - from).toBeLessThan(200_000);
    expect(clock - from).toBeGreaterThan(170_000);
    expect(said.isError).toBeFalsy();
    expect(said.content[0].text).toContain("still working");
    expect(said.content[0].text).toContain("call wait_for_thesis_refresh again with the same child_run_id");
  });
});
