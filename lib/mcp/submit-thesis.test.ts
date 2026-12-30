/**
 * A whole thesis an outside app wrote itself, saved through the adapter (./server.ts) by the Writer's own save, on an
 * in-memory database. Only the vendors are doubled: the checks, the playbook's triggers and the rows written are the
 * save's own.
 */
import { prismaDouble, thesisRow, agentConfigRow, accountRow, positionRow, openingOrderRow, triggerSentences, REPLAY_ACCOUNT_ID as ACCOUNT, REPLAY_ANALYST_ID as ANALYST, REPLAY_USER_ID as USER, type PrismaDouble, type Row } from "@/lib/replay";

let mockDb: PrismaDouble;
jest.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get: (_t, model: string) => (mockDb as unknown as Record<string, unknown>)[model] }) }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: async () => {} } }));
const mockCancel = jest.fn();
// A year of days: a climb to $110, a swing low at $95, and $100 now.
const mockBars = Array.from({ length: 260 }, (_, i) => {
  const back = 259 - i;
  const close = back > 40 ? 60 + (259 - back) * 0.2 : back > 20 ? 110 - (40 - back) * 0.75 : 95 + (20 - back) * 0.25;
  return { date: new Date(Date.now() - (back + 1) * 86_400_000).toISOString().slice(0, 10), open: close, high: close + 0.5, low: close - 0.5, close, volume: 1_000_000 };
});
jest.mock("@/lib/alpaca", () => ({
  ...jest.requireActual("@/lib/alpaca"),
  cancelOrder: (...a: unknown[]) => mockCancel(...a),
  getDailyBars: async () => ({ feed: "sip", bars: mockBars }),
  getSnapshots: async (symbols: string[]) => Object.fromEntries(symbols.map((s) => [s, { latestTrade: { p: 100, t: new Date().toISOString() }, prevDailyBar: { c: 99 } }])),
}));
// The view's own router, as its bundle has it (mcp-views/vite.config.ts).
jest.mock("next/navigation", () => jest.requireActual("@/mcp-views/src/shims/next-navigation"));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => null }));

import { asSchema, type ToolSet } from "ai";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RESULT_KEY, type ViewPayload } from "@/mcp-views/contract";
import { View } from "@/mcp-views/src/View";
import { WRITE_UP_LINE } from "@/lib/thesis/written-up";
import { loadActivityFeed } from "@/lib/thesis/activity-feed.server";
import { writerOnScreen } from "@/lib/thesis/writers";
import { offeredTo, runFor, toolsetFor, type McpCaller } from "./context";
import { answerRequest } from "./server";

const caller: McpCaller = { connectionId: "conn_1", clientName: "ChatGPT", clientId: "app_1", userId: USER, accountId: ACCOUNT, environment: "PAPER", readOnly: false, expiresAt: 0 };
const EVENT = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
const BELIEF = "Grid operators have to buy its switchgear to connect new data centers, and only two others make it.";
const THESIS = {
  ticker: "NVDA",
  analyst_id: ANALYST,
  direction: "LONG",
  rationale: "Orders grew faster than sales for three quarters, so I would own it into the decision.",
  company: "It sells switchgear to grid operators and data centers, and earns most of its money on service contracts.",
  setup_id: "PRE_CATALYST",
  catalyst_date: EVENT,
  core_belief: BELIEF,
  outlook: "BULLISH",
  opinion: "I expect the stock to work into the decision. At $100 it trades at 18 times earnings.",
  kpis: ["Orders: on track at 20% growth, broken under 5%, read at each report", "Service margin: on track over 30%, broken under 25%, read at each report"],
  bear_case: ["Copper costs outrun its price rises", "One customer is a fifth of sales"],
  conviction: "MEDIUM",
  conviction_rationale: "Three quarters of orders back it, but the decision is still ahead.",
};
const WATCH = [{ id: "buy", action: "ENTER", source: "AGENT", predicate: { watch: "price", is: "below", value: 90 }, rationale: "The pullback to the shelf." }];
const FLOOR = [{ id: "floor", action: "EXIT", source: "AGENT", predicate: { watch: "price", is: "below", value: 92 }, rationale: "Under the last swing low." }];

const theses = () => mockDb.store.thesis;
const lines = () => mockDb.store.thesisUpdate;
/** The newest line of a stock the page dates its write-up by. */
const writeUpLine = (thesisId: string) => (mockDb as unknown as { thesisUpdate: { findFirst(a: object): Promise<Row | null> } }).thesisUpdate.findFirst({ where: { thesisId, ...WRITE_UP_LINE }, orderBy: { timestamp: "desc" } });
const put = (over: Row) => theses().push(thesisRow({ id: "t1", ticker: "NVDA", analystId: ANALYST, setupId: null, company: "It sold switchgear to utilities only.", ...over }));

beforeEach(() => {
  mockDb = prismaDouble({ account: [accountRow()], agentConfig: [agentConfigRow({ id: ANALYST, name: "Momentum", setupIds: ["PRE_CATALYST", "BASE_BREAKOUT"] })] });
  const db = mockDb as unknown as Record<string, Record<string, unknown>> & { $transaction: unknown };
  let last: Promise<unknown> = Promise.resolve();
  db.$transaction = (work: (tx: unknown) => Promise<unknown>) => (last = last.catch(() => {}).then(() => work(mockDb)));
  // The double joins nothing: a new thesis and a new line get the run they name, as the database would.
  for (const [model, key, as] of [["thesis", "researchRunId", "researchRun"], ["thesisUpdate", "runId", "run"]] as const) {
    const create = db[model].create as (a: { data: Row }) => Promise<unknown>;
    db[model].create = (a: { data: Row }) => create({ ...a, data: { ...a.data, [as]: mockDb.store.researchRun.find((r) => r.id === a.data[key]) ?? null, ...(model === "thesisUpdate" ? { thesis: mockDb.store.thesis.filter((t) => t.id === a.data.thesisId).map((t) => ({ ...t, coreBelief: t.coreBelief ?? null }))[0] ?? null } : {}) } });
  }
  mockCancel.mockReset();
  for (const level of ["log", "warn", "error"] as const) jest.spyOn(console, level).mockImplementation(() => {});
  jest.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 404 }));
});
afterEach(() => jest.restoreAllMocks());

const NOW = "2026-07-28";
type Reply = { content: Array<{ text: string }>; isError?: boolean; _meta?: Record<string, { result: { ui: string; data: Record<string, unknown> } }> };
const submit = (over: Record<string, unknown> = {}, as = caller) => call("submit_thesis", { ...THESIS, ...over }, as);
async function call(name: string, args: Record<string, unknown>, as = caller): Promise<Reply> {
  const _meta = { "io.modelcontextprotocol/protocolVersion": NOW, "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} };
  const res = await answerRequest(
    new Request("https://hindsight.test/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": NOW, "mcp-method": "tools/call", "mcp-name": name },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args, _meta } }),
    }),
    as,
  );
  const text = await res.text();
  const json = text.trimStart().startsWith("{") ? text : text.split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).join("");
  const said = JSON.parse(json) as { result?: Reply; error?: unknown };
  if (!said.result) throw new Error(JSON.stringify(said.error));
  return said.result;
}
const words = (r: Reply) => r.content.map((c) => c.text).join("\n");
const cardOf = (r: Reply) => r._meta![RESULT_KEY].result;

describe("a stock the analyst doesn't cover", () => {
  it("is a new watch of that analyst's, with its playbook's triggers priced from the chart and listed in the reply", async () => {
    const said = await submit();
    expect(theses()).toHaveLength(1);
    expect(theses()[0]).toMatchObject({ ticker: "NVDA", status: "WATCHING", direction: "LONG", setupId: "PRE_CATALYST", coreBelief: BELIEF, researchRunId: `manual-${ANALYST}`, researchRun: { agentConfigId: ANALYST } });
    const saved = triggerSentences(theses()[0]);
    expect(saved).toEqual(expect.arrayContaining([expect.stringContaining("Buy if above the 20-day high"), expect.stringMatching(/^Stop watching if below \$9\d/)]));
    expect(words(said)).toContain("$NVDA's thesis is saved for Momentum.");
    for (const s of saved) expect(words(said)).toContain(s);
    // The Writer is told to end its run here; an app has none to end.
    expect(words(said)).not.toContain("end the run");
  });

  it("says the app wrote it: its first line is on the app's day, its source names the app, and no Writer's run is made", async () => {
    await submit();
    expect(lines().filter((l) => l.type === "CREATED")).toEqual([expect.objectContaining({ runId: runFor(caller), rationale: expect.stringContaining(THESIS.rationale) })]);
    expect(theses()[0].sourceRationale).toBe("Written in ChatGPT.");
    expect(mockDb.store.researchRun.some((r) => r.mode === "THESIS_WRITER")).toBe(false);
  });

  it("answers with the thesis's card, which draws in the chat", async () => {
    const said = await submit();
    expect(renderToStaticMarkup(createElement(View, { payload: said._meta![RESULT_KEY] as unknown as ViewPayload, state: "done" }))).toContain("Wrote theses · 1");
    expect(cardOf(said)).toMatchObject({ ui: "thesis-card", data: { card: { thesis_id: theses()[0].id, ticker: "NVDA", direction: "LONG", status: "WATCHING" } } });
  });

  it("a pass is saved as Passed, and new research on it later is a new thesis linked to that one", async () => {
    await submit({ direction: "PASS" });
    expect(theses()[0]).toMatchObject({ status: "PASSED", direction: null });
    await submit();
    expect(theses()[1]).toMatchObject({ status: "WATCHING", parentThesisId: theses()[0].id });
  });

  it("a second pass the same day is a second line on it: a day is not one try", async () => {
    await submit({ direction: "PASS" });
    for (const found of ["I read the quarterly report, and nothing in it changes my mind.", "I read the call as well, and the answer is the same."]) await submit({ direction: "PASS", rationale: found });
    expect(theses()).toHaveLength(1);
    expect(lines().filter((l) => String(l.summary).startsWith("Looked again"))).toHaveLength(2);
  });
});

describe("an analyst with a Twin", () => {
  const live = { ...caller, environment: "LIVE" as const };
  const TWIN = "an_twin";
  beforeEach(() => {
    Object.assign(mockDb.store.agentConfig[0], { tradingEnvironment: "LIVE", twinAnalystId: TWIN });
    mockDb.store.agentConfig.push(agentConfigRow({ id: TWIN, name: "Momentum on paper", tradingEnvironment: "PAPER" }));
  });
  const twins = () => theses().filter((t) => t.researchRunId === `manual-${TWIN}`);

  it("a new thesis is written for the twin too, with the same words, playbook and triggers, and the reply says so", async () => {
    const said = await submit({}, live);
    expect(words(said)).toContain("$NVDA's thesis is saved for Momentum.");
    expect(words(said)).toContain("Also written for Momentum on paper.");
    expect(theses()).toHaveLength(2);
    expect(twins()).toEqual([expect.objectContaining({ ticker: "NVDA", status: "WATCHING", direction: "LONG", setupId: "PRE_CATALYST", coreBelief: BELIEF, sourceRationale: "Written in ChatGPT." })]);
    expect(triggerSentences(twins()[0]).sort()).toEqual(triggerSentences(theses()[0]).sort());
  });

  it("a rewrite is the analyst's alone", async () => {
    await submit({}, live);
    const said = await submit({ core_belief: `${BELIEF} Its prices rose twice this year.` }, live);
    expect(words(said)).not.toContain("Momentum on paper");
    expect(theses()[0].coreBelief).toContain("Its prices rose twice this year.");
    expect(twins().map((t) => t.coreBelief)).toEqual([BELIEF]);
  });

  it("a pass is written as a pass, and the same pass looked at again isn't", async () => {
    expect(words(await submit({ direction: "PASS" }, live))).toContain("Also written for Momentum on paper.");
    expect(words(await submit({ direction: "PASS" }, live))).not.toContain("Momentum on paper");
    expect(theses().map((t) => t.status)).toEqual(["PASSED", "PASSED"]);
    expect(twins()).toHaveLength(1);
  });

  it("a twin that has the stock keeps its own, and the reply says so", async () => {
    theses().push(thesisRow({ id: "t_twin", ticker: "NVDA", analystId: TWIN }));
    expect(words(await submit({}, live))).toContain("Momentum on paper already has a thesis on $NVDA, which stays as it is.");
    expect(twins()).toEqual([]);
  });

  it("a paused twin gets none, and the analyst's own is saved", async () => {
    Object.assign(mockDb.store.agentConfig[1], { enabled: false });
    expect(words(await submit({}, live))).toContain("Not written for Momentum on paper: Momentum on paper is paused by the owner");
    expect(theses()).toHaveLength(1);
  });
});

describe("a stock the analyst has", () => {
  it("watched: the thesis is rewritten in place, and a field left out keeps what is saved", async () => {
    put({ triggers: structuredClone(WATCH) });
    const { company: _left, ...rest } = THESIS;
    void _left;
    const said = await submit({ ...rest, company: undefined });
    expect(theses()).toHaveLength(1);
    expect(theses()[0]).toMatchObject({ id: "t1", status: "WATCHING", coreBelief: BELIEF, company: "It sold switchgear to utilities only.", setupId: "PRE_CATALYST" });
    expect(lines().map((l) => l.runId)).toEqual(lines().map(() => runFor(caller)));
    expect(cardOf(said)).toMatchObject({ ui: "thesis-card", data: { card: { thesis_id: "t1" } } });
  });

  it("two rewrites on one day are two saves", async () => {
    put({ triggers: structuredClone(WATCH) });
    await submit();
    await submit({ core_belief: `${BELIEF} Its prices rose twice this year.` });
    expect(theses()[0].coreBelief).toContain("Its prices rose twice this year.");
  });

  it("held: rewritten too, its floor and its shares as they were", async () => {
    put({ status: "HOLDING", setupId: "PRE_CATALYST", triggers: structuredClone(FLOOR) });
    const position = positionRow({ id: "pos", symbol: "NVDA", quantity: 10 });
    mockDb.store.position.push(position);
    mockDb.store.order.push(openingOrderRow(position, "t1"));
    const before = structuredClone([mockDb.store.position, mockDb.store.order]);
    const said = await submit({ setup_id: undefined });
    expect(words(said)).toContain("is saved for Momentum");
    expect(theses()[0]).toMatchObject({ status: "HOLDING", coreBelief: BELIEF, setupId: "PRE_CATALYST" });
    expect(triggerSentences(theses()[0])).toContain("Sell if below $92");
    expect([mockDb.store.position, mockDb.store.order]).toEqual(before);
  });

  it("a view that turned over stays the owner's to act on, and the note says whose view it is", async () => {
    put({ triggers: structuredClone(WATCH) });
    await submit({ direction: "SHORT" });
    expect(theses()[0].direction).toBe("LONG");
    expect(JSON.stringify(lines())).toContain("[ChatGPT's view is now short, not long.");
  });

  it("an edit of yours today doesn't hold back a later save the same day, and the reply names each field it changed", async () => {
    put({ triggers: structuredClone(WATCH) });
    expect(words(await submit())).toMatch(/Changed: .*core_belief.*\./);
    // Your own edit from the page, after the app's day began.
    Object.assign(theses()[0], { conviction: "LOW" });
    lines().push({ id: "yours", thesisId: "t1", type: "UPDATED", runId: null, timestamp: new Date(), summary: "Conviction", rationale: null, fieldChanges: { source: { from: null, to: "USER" }, conviction: { from: "HIGH", to: "LOW" } } } as Row);
    const said = await submit({ conviction: "HIGH" });
    expect(words(said)).not.toContain("by hand");
    expect(words(said)).toContain("Changed: conviction.");
    expect(theses()[0].conviction).toBe("HIGH");
  });

  it("the Activity tab names the app on its lines", async () => {
    put({ triggers: structuredClone(WATCH) });
    await submit();
    const feed = await loadActivityFeed({ id: "t1", ticker: "NVDA", createdAt: new Date(0), closedAt: null, invalidatedAt: null, analystId: ANALYST }, 20);
    expect(feed.length).toBeGreaterThan(0);
    for (const line of feed) expect(writerOnScreen(line)).toBe("ChatGPT");
  });
});

describe("when a write-up was written: the stock's page and every agent's row ask the same question", () => {
  const OLD = new Date("2026-09-01T15:00:00Z");
  const writers = { id: "w1", mode: "THESIS_WRITER" } as Row;
  beforeEach(() => {
    put({ coreBelief: BELIEF, direction: "LONG", triggers: structuredClone(WATCH), createdAt: OLD, researchUpdatedAt: OLD });
    mockDb.store.researchRun.push(writers);
    lines().push({ id: "old", thesisId: "t1", type: "CREATED", runId: "w1", run: writers, timestamp: OLD, priceAtTime: 80, summary: "LONG thesis on NVDA", rationale: null, fieldChanges: {} } as Row);
  });
  /** What get_stocks says of it, and the line the page dates it by. The market is stubbed out, so each line is given a price. */
  const dated = async () => {
    for (const l of lines()) l.priceAtTime ??= 100;
    const page = await writeUpLine("t1");
    return { row: /Written (\d{4}-\d\d-\d\d) at \$(\d+)/.exec(words(await call("get_stocks", { tickers: ["NVDA"], detail: "full" })))?.slice(1), page: page?.runId };
  };
  const today = () => new Date().toISOString().slice(0, 10);
  const SAME = { core_belief: BELIEF, company: undefined, bear_case: undefined, kpis: undefined };

  it.each([
    ["the belief", { ...SAME, core_belief: `${BELIEF} It raised prices twice this year.` }],
    ["the company alone", { ...SAME, company: THESIS.company }],
    ["the bear case alone", { ...SAME, bear_case: THESIS.bear_case }],
    ["the KPIs alone", { ...SAME, kpis: THESIS.kpis }],
  ])("an app's rewrite of %s is the write-up, for both", async (_what, over) => {
    await submit(over);
    expect(await dated()).toEqual({ row: [today(), "100"], page: runFor(caller) });
  });

  it("an app's note, conviction or trigger edit is not", async () => {
    await call("write_note", { thesis_id: "t1", note: "I want to hear the call before I add to this one." });
    await call("set_conviction", { thesis_id: "t1", conviction: "LOW", conviction_rationale: "The order book is thinner than it was." });
    await call("edit_triggers", { thesis_id: "t1", edit: [{ id: "buy", value: 85, reason: "The shelf moved down." }] });
    expect(lines().filter((l) => l.runId === runFor(caller)).length).toBeGreaterThanOrEqual(3);
    expect(await dated()).toEqual({ row: ["2026-09-01", "80"], page: "w1" });
  });

  it("nor is a watch an app starts with nothing written", async () => {
    await call("watch_stock", { ticker: "AMD", analyst_id: ANALYST, reason: "I want it back after the report.", review_after_next_report: true, why: "To read the margin in the next report." });
    const seed = theses().find((t) => t.ticker === "AMD")!;
    expect(lines().some((l) => l.thesisId === seed.id && l.type === "CREATED" && l.runId === runFor(caller))).toBe(true);
    expect(await writeUpLine(seed.id as string)).toBeNull();
  });
});

describe("the rules every change from an app keeps", () => {
  it("an analyst on the other account: refused with what to do, and nothing is saved", async () => {
    Object.assign(mockDb.store.agentConfig[0], { tradingEnvironment: "LIVE" });
    const said = await submit();
    expect(words(said)).toContain("this app is connected to Paper");
    expect(words(said)).toContain("Settings → Connections");
    expect([theses(), lines()]).toEqual([[], []]);
    await submit({}, { ...caller, environment: "LIVE" });
    expect(theses()).toHaveLength(1);
  });

  it("an Auto sale on the holding stays as it is, and the rewrite adds none", async () => {
    put({ status: "HOLDING", setupId: "PRE_CATALYST", triggers: [{ ...FLOOR[0], fireMode: "DO_IT" }] });
    const position = positionRow({ id: "pos", symbol: "NVDA", quantity: 10 });
    mockDb.store.position.push(position);
    mockDb.store.order.push(openingOrderRow(position, "t1"));
    await submit({ setup_id: "BASE_BREAKOUT" });
    const auto = (theses()[0].triggers as Array<{ id: string; fireMode?: string }>).filter((t) => t.fireMode === "DO_IT");
    expect(auto.map((t) => t.id)).toEqual(["floor"]);
    expect(theses()[0].coreBelief).toBe(BELIEF);
  });

  it("a rewrite that moves the stock to another playbook waits for the buy's answer; one that keeps its playbook is saved", async () => {
    put({ setupId: "BASE_BREAKOUT", triggers: structuredClone(WATCH) });
    const position = positionRow({ id: "pos", symbol: "NVDA", status: "PENDING_APPROVAL", quantity: 10 });
    mockDb.store.position.push(position);
    mockDb.store.order.push({ id: "order", positionId: "pos", position, userId: USER, accountId: ACCOUNT, environment: "PAPER", symbol: "NVDA", side: "BUY", quantity: 10, status: "AWAITING_APPROVAL", intent: "OPEN", thesisId: "t1", createdAt: new Date() } as Row);
    const before = structuredClone([theses(), lines()]);
    const said = await submit();
    expect(words(said)).toContain("waiting for the owner's answer");
    expect(words(said)).toContain("setup_id");
    expect([theses(), lines()]).toEqual(before);
    await submit({ setup_id: undefined });
    expect(theses()[0]).toMatchObject({ coreBelief: BELIEF, setupId: "BASE_BREAKOUT" });
    expect(triggerSentences(theses()[0]).filter((t) => t.startsWith("Stop watching"))).toEqual([]);
  });
});

describe("what the save refuses comes back in words, and nothing is saved", () => {
  const unsaved = async (over: Record<string, unknown>, ...says: string[]) => {
    const before = structuredClone([theses(), lines(), mockDb.store.order, mockDb.store.position]);
    const said = await submit(over);
    for (const s of says) expect(words(said)).toContain(s);
    expect(words(said)).toContain("was not saved");
    expect(cardOf(said)).toMatchObject({ ui: "tool-ui", data: { status: "FAILED" } });
    expect([theses(), lines(), mockDb.store.order, mockDb.store.position]).toEqual(before);
  };
  const buy = (status: string, positionStatus: string) => {
    const position = positionRow({ id: "pos", symbol: "NVDA", status: positionStatus, quantity: 10 });
    mockDb.store.position.push(position);
    mockDb.store.order.push({ id: "order", positionId: "pos", position, userId: USER, accountId: ACCOUNT, environment: "PAPER", symbol: "NVDA", side: "BUY", quantity: 10, status, intent: "OPEN", thesisId: "t1", createdAt: new Date() } as Row);
  };

  it("an analyst that isn't on the account", () => unsaved({ analyst_id: "someone_elses" }, "No analyst someone_elses on this account", "get_analysts"));
  it("an analyst of another account, by its real id", async () => {
    mockDb.store.agentConfig.push(agentConfigRow({ id: "other", accountId: "acct_2" }));
    await unsaved({ analyst_id: "other" }, "No analyst other on this account");
  });
  it("a playbook off the analyst's list, naming the ones on it", () => unsaved({ setup_id: "PEAD" }, "Your analyst's playbooks are", "PRE_CATALYST", "BASE_BREAKOUT"));
  it("every field a new thesis needs, all at once", () => unsaved({ core_belief: undefined, kpis: undefined, opinion: undefined }, "core_belief: required", "kpis: at least two lines", "opinion: required"));
  it("a sub-industry GICS doesn't have", () => unsaved({ sub_industry: "Switchgear" }, 'sub_industry: "Switchgear" isn\'t a GICS sub-industry'));
  it("a pass with a review on it", () => unsaved({ direction: "PASS", review_after_next_report: true, review_why: "To read the margin." }, "a PASS takes none"));
  it("a pass on a stock with a view: stop_watching does that", async () => {
    put({ triggers: structuredClone(WATCH) });
    await unsaved({ direction: "PASS" }, "stop_watching drops it");
  });
  it("a pass on a stock we hold", async () => {
    put({ status: "HOLDING", triggers: structuredClone(FLOOR) });
    await unsaved({ direction: "PASS" }, "A stock we hold isn't passed");
  });
  it.each([["AWAITING_APPROVAL", "PENDING_APPROVAL", "waiting for the owner's answer"], ["PENDING", "OPEN", "approved that hasn't filled"]])("a pass on a watch with no view and a buy %s: the buy is his to answer first", async (order, position, why) => {
    put({ direction: null, triggers: structuredClone(WATCH) });
    buy(order, position);
    await unsaved({ direction: "PASS" }, why, "in Hindsight");
    expect(mockCancel).not.toHaveBeenCalled();
  });
});

it("a watch with no view and no buy on it takes the app's pass", async () => {
  put({ direction: null, triggers: structuredClone(WATCH) });
  await submit({ direction: "PASS" });
  expect(theses()[0]).toMatchObject({ id: "t1", status: "PASSED" });
});

it("a rewrite leaves a buy that waits as it is", async () => {
  put({ setupId: "PRE_CATALYST", triggers: structuredClone(WATCH) });
  const position = positionRow({ id: "pos", symbol: "NVDA", status: "PENDING_APPROVAL", quantity: 10 });
  mockDb.store.position.push(position);
  mockDb.store.order.push({ id: "order", positionId: "pos", position, userId: USER, accountId: ACCOUNT, environment: "PAPER", symbol: "NVDA", side: "BUY", quantity: 10, status: "AWAITING_APPROVAL", intent: "OPEN", thesisId: "t1", createdAt: new Date() } as Row);
  const before = structuredClone([mockDb.store.position, mockDb.store.order]);
  await submit();
  expect(theses()[0].coreBelief).toBe(BELIEF);
  expect([mockDb.store.position, mockDb.store.order]).toEqual(before);
});

it("the playbook field says what it does on a watch and on a holding", async () => {
  const { jsonSchema } = asSchema(((await toolsetFor(caller)) as ToolSet).submit_thesis.inputSchema);
  const field = ((await jsonSchema).properties as Record<string, { description: string }>).setup_id.description;
  expect(field).toMatch(/On a stock we don't hold: The playbook the triggers are written on.* On a stock we hold: The playbook that manages this holding/);
});

it("a connection that may only read isn't offered it, and a call to it saves nothing", async () => {
  expect(offeredTo({ readOnly: true })).not.toContain("submit_thesis");
  expect(offeredTo({ readOnly: false })).toContain("submit_thesis");
  const said = await submit({}, { ...caller, readOnly: true }).catch((err: Error) => err.message);
  expect(JSON.stringify(said)).toContain("submit_thesis");
  expect(theses()).toHaveLength(0);
});
