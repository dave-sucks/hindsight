/**
 * An analyst drafted by an outside app's model and saved on the owner's click, through the adapter (./server.ts) and the
 * app's own save, on an in-memory database: once, as Create and Apply save it, and by nothing but the sealed draft.
 */
import { prismaDouble, thesisRow, agentConfigRow, REPLAY_ACCOUNT_ID as ACCOUNT, REPLAY_ANALYST_ID as ANALYST, REPLAY_USER_ID as USER, type PrismaDouble } from "@/lib/replay";
import type { ViewResource } from "@/mcp-views/resource";

let mockDb: PrismaDouble;
jest.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get: (_t, model: string) => (mockDb as unknown as Record<string, unknown>)[model] }) }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: async () => {} } }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => null }));
jest.mock("next/cache", () => ({ revalidatePath: () => {} }));
jest.mock("@/lib/auth/session", () => ({ getSessionUser: async () => ({ id: mockUser }) }));
jest.mock("@/lib/auth/account", () => ({ ...jest.requireActual("@/lib/auth/account"), getAccountId: async () => mockAccount, getUserRole: async () => "OWNER" }));
const [mockUser, mockAccount] = [USER, ACCOUNT];
let mockView: ViewResource | null;
jest.mock("@/mcp-views/resource", () => ({ ...jest.requireActual("@/mcp-views/resource"), viewResource: () => mockView }));

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConfigPreviewRenderer } from "@/components/agent/renderers/ConfigPreviewRenderer";
import { createAnalystFromBuilder, updateAnalystFromBuilder } from "@/lib/actions/analyst.actions";
import { NEW_ANALYST_DEFAULTS } from "@/lib/analyst-settings";
import { runTool } from "@/lib/agent/engine/calls";
import { loadSavedThread } from "@/lib/agent/run-thread";
import { suggestConfigFor } from "@/lib/agent/tools/suggest-config";
import { toApplyInput, toCreateInput } from "@/components/analysts/builder-config";
import { RESULT_KEY, SAVE_ANALYST, type ViewPayload } from "@/mcp-views/contract";
import { resourceOf } from "@/mcp-views/resource";
import { offeredTo, runFor, type McpCaller } from "./context";
import { answerRequest } from "./server";

const caller: McpCaller = { connectionId: "conn_1", clientName: "ChatGPT", clientId: "app_1", userId: USER, accountId: ACCOUNT, environment: "PAPER", readOnly: false, expiresAt: 0 };
const NEW = {
  playbook: "MOMENTUM_BREAKOUT", name: "Base Breaker", description: "Buys the break of a long base long-only.", analystPrompt: "Buys the first close out of a long base on heavy volume.",
  watchlist: [{ symbol: "$vrt", reason: "Eight weeks under $120." }, { symbol: "CRWD", reason: "Tight for a month." }],
};
const CHANGE = { analyst_id: "momentum", name: "Momentum", analystPrompt: "Buys strength out of a base.", sectors: ["Health Care"], maxOpenPositions: 7, watchlist: [{ symbol: "EME", reason: "Watched." }, { symbol: "VRT", reason: "New here." }] };

const seeded = () => {
  mockDb = prismaDouble({
    agentConfig: [agentConfigRow({ id: ANALYST, name: "Momentum", sectors: ["Information Technology"], maxOpenPositions: 5 })],
    thesis: [thesisRow({ id: "eme", ticker: "EME", status: "WATCHING", direction: "LONG", analystId: ANALYST })],
  });
  (mockDb as unknown as { $transaction: unknown }).$transaction = (work: (tx: unknown) => Promise<unknown>) => work(mockDb);
};
beforeEach(() => {
  seeded();
  mockView = resourceOf("<!doctype html><title>Hindsight</title>", "https://hindsight.test");
  process.env.ENCRYPTION_KEY = "ab".repeat(32);
  process.env.NEXT_PUBLIC_APP_URL = "https://hindsight.test";
  for (const level of ["log", "warn", "error"] as const) jest.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  delete process.env.ENCRYPTION_KEY;
  delete process.env.NEXT_PUBLIC_APP_URL;
});

type Reply = { content: Array<{ text: string }>; isError?: boolean; _meta?: Record<string, unknown> };
/** `says`: what the app says it can do, sent with the call as the newest revision does; without it, the older handshake. */
async function call(name: string, args: Record<string, unknown>, as: McpCaller = caller, says?: Record<string, unknown>): Promise<Reply> {
  const now = says && { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": name };
  const _meta = says && { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" }, "io.modelcontextprotocol/clientCapabilities": says };
  const res = await answerRequest(
    new Request("https://hindsight.test/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18", ...now },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args, ...(_meta ? { _meta } : {}) } }),
    }),
    as,
  );
  const text = await res.text();
  const said = JSON.parse(text.trimStart().startsWith("{") ? text : text.split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).join("")) as { result?: Reply; error?: { message: string } };
  return said.result ?? { content: [{ text: said.error!.message }], isError: true };
}
const payload = (r: Reply) => r._meta?.[RESULT_KEY] as ViewPayload;
const dataOf = (r: Reply) => (payload(r).result as { data: Record<string, unknown> }).data;
const drafted = async (name: string, args: Record<string, unknown>) => payload(await call(name, args)).sealed!;
const analysts = () => mockDb.store.agentConfig;
const thread = async () => JSON.stringify(await loadSavedThread(runFor(caller)));
/** The rows a save leaves, without the ids and times each save makes anew. */
const rows = () =>
  JSON.parse(JSON.stringify({ analysts: analysts(), theses: mockDb.store.thesis }, (key, v) => (typeof v === "bigint" ? Number(v) : ["id", "createdAt", "updatedAt", "researchUpdatedAt", "researchRunId", "researchRun", "triggers"].includes(key) ? undefined : v)));

describe("the draft", () => {
  it.each([["suggest_new_analyst", "builder", NEW], ["suggest_analyst_change", "editor", CHANGE]] as const)("%s: a model reads what the %s's own suggest_config answers, then that nothing is saved", async (name, mode, args) => {
    const { analyst_id: _named, ...own } = args as Record<string, unknown>;
    const ours = await runTool("the app", { suggest_config: suggestConfigFor(mode) } as never, { toolCallId: "1", tool: "suggest_config", input: own });
    const said = await call(name, args);
    expect(said.isError).toBeFalsy();
    expect(said.content[0].text).toBe(JSON.stringify((ours.forModel as { value: unknown }).value));
    expect(said.content[1].text).toContain("Nothing is saved yet.");
    expect(payload(said)).toMatchObject({ tool: name, result: { ok: true, ui: "config-preview", data: ours.output as object }, sealed: expect.any(String) });
    // What only the panel is given is in no words the model reads, and not on the run's page.
    for (const words of [JSON.stringify(said.content), await thread()]) expect(words).not.toContain(payload(said).sealed!);
    expect(analysts()).toHaveLength(1);
  });

  it("a change carries the analyst as it is and what it holds or watches; a new one carries neither", async () => {
    expect(dataOf(await call("suggest_analyst_change", CHANGE))).toMatchObject({ currentConfig: { name: "Momentum", sectors: ["Information Technology"], maxOpenPositions: 5, watchlist: ["EME"] }, heldOrWatched: ["EME"] });
    expect(dataOf(await call("suggest_new_analyst", NEW)).currentConfig).toBeUndefined();
  });

  it.each([["PAPER", "Paper", "LIVE", "Live"], ["LIVE", "Live", "PAPER", "Paper"]] as const)("connected to %s, it drafts a change only to an analyst on that account, and says which", async (ours, account, theirs, other) => {
    const app = { ...caller, environment: ours };
    analysts()[0].tradingEnvironment = ours;
    const said = await call("suggest_analyst_change", CHANGE, app);
    expect(said.content[1].text).toContain(`A change to Momentum, which trades the ${account} account.`);
    expect(payload(said).result).toMatchObject({ summary: `A change to Momentum, which trades the ${account} account.` });

    analysts()[0].tradingEnvironment = theirs;
    const no = await call("suggest_analyst_change", CHANGE, app);
    expect(no.isError).toBe(true);
    expect(no.content).toEqual([expect.objectContaining({ text: expect.stringContaining(`Momentum trades the ${other} account, and this app is connected to ${account}`) })]);
    expect(payload(no).sealed).toBeUndefined();

    // Drafted while it was on our account, and moved before the click.
    const { sealed } = payload(said);
    const before = rows();
    expect((await call(SAVE_ANALYST, { sealed }, app)).content[0].text).toContain(`Momentum trades the ${other} account`);
    expect(rows()).toEqual(before);
    // Moved back, the same draft still saves.
    analysts()[0].tradingEnvironment = ours;
    expect((await call(SAVE_ANALYST, { sealed }, app)).isError).toBeFalsy();
  });

  it("a new analyst is on Paper as the app's own Create makes it, and an app connected to Live is told so", async () => {
    const live = { ...caller, environment: "LIVE" as const };
    const said = await call("suggest_new_analyst", NEW, live);
    expect(said.content[1].text).toContain("A new analyst starts on the Paper account");
    expect((await call(SAVE_ANALYST, { sealed: payload(said).sealed }, live)).content[0].text).toBe('Analyst "Base Breaker" created. A new analyst starts on the Paper account, though this app is connected to Live.');
    expect(analysts()[1].tradingEnvironment).toBe("PAPER");
    expect((await call("suggest_new_analyst", NEW)).content[1].text).not.toContain("Paper");
  });

  it("on the run's page a change is side by side, with nothing the draft never said", async () => {
    await call("suggest_analyst_change", CHANGE);
    const saved = (JSON.parse(await thread()) as Array<{ role: string; content: Array<{ output: { value: never } }> }>).find((m) => m.role === "tool")!;
    const html = renderToStaticMarkup(createElement(ConfigPreviewRenderer, { result: saved.content[0].output.value, loading: false }));
    for (const said of ["A change to Momentum", "Proposed Changes", "Max Positions"]) expect({ said, shown: html.includes(said) }).toEqual({ said, shown: true });
    for (const never of ["LONG", "Trade Size", "Apply", "Unselect all"]) expect({ never, shown: html.includes(never) }).toEqual({ never, shown: false });
  });

  it("the guide names the settings a new analyst starts with", () => {
    const page = readFileSync("docs/guide/concepts/connected-apps.md", "utf8");
    const { tradeSize, maxOpenPositions, maxPositionTotal, autoStopPct } = NEW_ANALYST_DEFAULTS;
    for (const said of [`$${tradeSize.toLocaleString("en-US")} a trade`, `${maxOpenPositions} positions at most`, `$${maxPositionTotal.toLocaleString("en-US")} at most in one stock`, `stop of ${autoStopPct}%`]) expect(page).toContain(said);
  });

  it("one that changes nothing says so, and there is nothing to save", async () => {
    const { name, analystPrompt, sectors, maxOpenPositions } = Object.assign(analysts()[0], { analystPrompt: "Buys strength." });
    const said = await call("suggest_analyst_change", { analyst_id: "Momentum", name, analystPrompt, sectors, maxOpenPositions, watchlist: [{ symbol: "EME", reason: "Watched." }] });
    expect(said.content[1].text).toContain("It changes nothing");
    expect(payload(said).sealed).toBeUndefined();
  });

  it("an app that says it draws no views gets no sealed draft and no save; one that says it does, both", async () => {
    const draws = { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } };
    for (const says of [{}, { extensions: { "io.modelcontextprotocol/ui": {} } }]) {
      const said = await call("suggest_new_analyst", NEW, caller, says);
      expect(payload(said).sealed).toBeUndefined();
      expect(said.content[1].text).toContain("Nothing is saved. Tell the owner the draft in words");
      expect((await call(SAVE_ANALYST, { sealed: await drafted("suggest_new_analyst", NEW) }, caller, says)).isError).toBe(true);
      expect(analysts()).toHaveLength(1);
    }
    const { sealed } = payload(await call("suggest_new_analyst", NEW, caller, draws));
    expect((await call(SAVE_ANALYST, { sealed }, caller, draws)).isError).toBeFalsy();
    expect(analysts()).toHaveLength(2);
  });

  it("an analyst the account doesn't have is refused with the ones it has", async () => {
    const said = await call("suggest_analyst_change", { ...CHANGE, analyst_id: "Biotech" });
    expect(said.isError).toBe(true);
    expect(said.content).toEqual([expect.objectContaining({ text: "No analyst is named Biotech. The analysts: Momentum." })]);
    expect(payload(said).sealed).toBeUndefined();
  });

  it("where the panel isn't built, or a draft can't be sealed, the reply says where the owner saves it", async () => {
    for (const without of [() => { mockView = null; }, () => { mockView = resourceOf("", "https://hindsight.test"); delete process.env.ENCRYPTION_KEY; }]) {
      without();
      const made = await call("suggest_new_analyst", NEW);
      expect(made.content[1].text).toBe("Nothing is saved. Tell the owner the draft in words, and that they create the analyst in Hindsight: https://hindsight.test/analysts/new");
      expect(payload(made).sealed).toBeUndefined();
      expect((await call("suggest_analyst_change", CHANGE)).content[1].text).toContain(`https://hindsight.test/analysts/${ANALYST}/edit`);
    }
  });
});

describe("the owner's click", () => {
  it("Create saves the analyst and its watches exactly as the builder's button does, and says so", async () => {
    const config = await suggestConfigFor("builder").execute!(NEW as never, {} as never);
    await createAnalystFromBuilder(toCreateInput(config as never));
    const button = rows();
    seeded();

    const said = await call(SAVE_ANALYST, { sealed: await drafted("suggest_new_analyst", NEW), left_out: [] });
    expect(said.content[0].text).toBe('Analyst "Base Breaker" created.');
    expect(payload(said).result).toMatchObject({ ok: true, data: { analyst_id: analysts()[1].id } });
    expect(rows()).toEqual(button);
    expect(button.theses.map((t: { ticker: string }) => t.ticker)).toEqual(["EME", "VRT", "CRWD"]);
  });

  it("Apply saves the change exactly as the editor's button does", async () => {
    const { analyst_id: _named, ...config } = CHANGE;
    await updateAnalystFromBuilder(ANALYST, toApplyInput(config as never));
    const button = rows();
    seeded();

    const said = await call(SAVE_ANALYST, { sealed: await drafted("suggest_analyst_change", CHANGE) });
    expect(said.content[0].text).toBe('Changes to "Momentum" applied.');
    expect(rows()).toEqual(button);
    expect(analysts()[0]).toMatchObject({ sectors: ["Health Care"], maxOpenPositions: 7 });
  });

  it("a field the owner unticked keeps its value", async () => {
    await call(SAVE_ANALYST, { sealed: await drafted("suggest_analyst_change", CHANGE), left_out: ["sectors", "watchlist"] });
    expect(analysts()[0]).toMatchObject({ sectors: ["Information Technology"], maxOpenPositions: 7 });
    expect(mockDb.store.thesis).toHaveLength(1);
  });

  it("Apply saves only what the panel showed: a setting changed since the draft, and a watch stopped since, stay as the owner left them", async () => {
    Object.assign(analysts()[0], { analystPrompt: `${"The edge is a long base. ".repeat(12)}It buys the break.`, setupIds: ["BASE_BREAKOUT", "PEAD"], description: "Bases." });
    const { analystPrompt } = analysts()[0] as { analystPrompt: string };
    // The strategy differs only near its end, the setups only in which comes first.
    const draft = { ...CHANGE, analystPrompt: analystPrompt.replace("the break.", "the second day."), sectors: ["Information Technology"], maxOpenPositions: 5, setupIds: ["PEAD", "BASE_BREAKOUT"], description: "Bases." };
    const sealed = await drafted("suggest_analyst_change", draft);
    Object.assign(analysts()[0], { maxOpenPositions: 9, sectors: ["Energy"], description: "Changed since." });
    mockDb.store.thesis[0].status = "RETIRED";
    expect((await call(SAVE_ANALYST, { sealed })).isError).toBeFalsy();
    expect(analysts()[0]).toMatchObject({ analystPrompt: draft.analystPrompt, setupIds: draft.setupIds, maxOpenPositions: 9, sectors: ["Energy"], description: "Changed since." });
    expect(mockDb.store.thesis.map((t) => [t.ticker, t.status])).toEqual([["EME", "RETIRED"], ["VRT", "WATCHING"]]);
  });

  it("is on the app's day run, with what was saved and never the sealed draft", async () => {
    const sealed = await drafted("suggest_new_analyst", NEW);
    await call(SAVE_ANALYST, { sealed });
    expect(await thread()).toContain(SAVE_ANALYST);
    expect(await thread()).toContain('Analyst \\"Base Breaker\\" created.');
    expect(await thread()).not.toContain(sealed);
  });

  it("a value Hindsight refuses is refused with its reason, nothing is saved, and the draft can be clicked again", async () => {
    const sealed = await drafted("suggest_analyst_change", CHANGE);
    const kept = analysts().splice(0, 1);
    expect((await call(SAVE_ANALYST, { sealed })).content[0].text).toBe("Analyst not found");
    analysts().push(...kept);
    expect((await call(SAVE_ANALYST, { sealed })).isError).toBeFalsy();
  });
});

describe("nothing else saves", () => {
  const refused = async (sealed: string, as: McpCaller = caller) => {
    const before = rows();
    const said = await call(SAVE_ANALYST, { sealed }, as);
    expect(said.isError).toBe(true);
    expect(rows()).toEqual(before);
    return said.content[0].text;
  };

  it("a draft saves once, and two clicks at the same moment make one analyst", async () => {
    const sealed = await drafted("suggest_new_analyst", NEW);
    const both = await Promise.all([call(SAVE_ANALYST, { sealed }), call(SAVE_ANALYST, { sealed })]);
    expect(both.filter((r) => r.isError)).toHaveLength(1);
    expect(analysts()).toHaveLength(2);
    expect(await refused(sealed)).toBe("This draft was already used: check the analyst in Hindsight, and draft again if it isn't saved.");
  });

  it("an altered one, a made-up one and one more than a day old", async () => {
    const sealed = await drafted("suggest_new_analyst", NEW);
    const [version, body, mac] = sealed.split(".");
    const read = JSON.parse(Buffer.from(body, "base64url").toString()) as { p: { config: { name: string } } };
    read.p.config.name = "Something Else";
    const altered = [version, Buffer.from(JSON.stringify(read)).toString("base64url"), mac].join(".");
    for (const bad of [altered, "nonsense", ""]) expect(await refused(bad)).toContain("This draft can't be saved");
    jest.useFakeTimers({ now: Date.now() + 25 * 60 * 60 * 1000, doNotFake: ["nextTick", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout", "queueMicrotask", "performance", "hrtime"] });
    expect(await refused(sealed)).toContain("more than a day old");
  });

  it("another connection's, another account's or the other book's", async () => {
    const sealed = await drafted("suggest_new_analyst", NEW);
    for (const other of [{ connectionId: "conn_2" }, { accountId: "acct_2" }, { environment: "LIVE" as const }]) expect(await refused(sealed, { ...caller, ...other })).toContain("This draft can't be saved");
  });

  it("a connection that may only read, which a view-only member's always is: no draft and no save", async () => {
    const sealed = await drafted("suggest_new_analyst", NEW);
    const reader = { ...caller, readOnly: true };
    await refused(sealed, reader);
    expect(offeredTo(reader).filter((name) => name.startsWith("suggest_"))).toEqual([]);
  });

  it("where the panel isn't built there is no save to call", async () => {
    const sealed = await drafted("suggest_new_analyst", NEW);
    mockView = null;
    await refused(sealed);
  });
});
