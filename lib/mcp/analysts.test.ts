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
jest.mock("@/lib/auth/account", () => ({ ...jest.requireActual("@/lib/auth/account"), getAccountId: async () => mockAccount }));
const [mockUser, mockAccount] = [USER, ACCOUNT];
let mockView: ViewResource | null;
jest.mock("@/mcp-views/resource", () => ({ ...jest.requireActual("@/mcp-views/resource"), viewResource: () => mockView }));

import { createAnalystFromBuilder, updateAnalystFromBuilder } from "@/lib/actions/analyst.actions";
import { runTool } from "@/lib/agent/engine/calls";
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
async function call(name: string, args: Record<string, unknown>, as: McpCaller = caller): Promise<Reply> {
  const res = await answerRequest(
    new Request("https://hindsight.test/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
    as,
  );
  const text = await res.text();
  const said = JSON.parse(text.trimStart().startsWith("{") ? text : text.split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).join("")) as { result?: Reply; error?: { message: string } };
  return said.result ?? { content: [{ text: said.error!.message }], isError: true };
}
const payload = (r: Reply) => r._meta?.[RESULT_KEY] as ViewPayload;
const drafted = async (name: string, args: Record<string, unknown>) => payload(await call(name, args)).sealed!;
const analysts = () => mockDb.store.agentConfig;
const thread = () => String(mockDb.store.runMessage.find((m) => m.runId === runFor(caller))?.content ?? "");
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
    expect(payload(said)).toMatchObject({ tool: name, result: { ok: true, ui: "config-preview", data: ours.output }, sealed: expect.any(String) });
    // What only the panel is given is in no words the model reads, and not on the run's page.
    for (const words of [JSON.stringify(said.content), thread()]) expect(words).not.toContain(payload(said).sealed!);
    expect(analysts()).toHaveLength(1);
  });

  it("a change carries the analyst as it is and what it holds or watches; a new one carries neither", async () => {
    expect(payload(await call("suggest_analyst_change", CHANGE))).toMatchObject({ currentConfig: { name: "Momentum", sectors: ["Information Technology"], maxOpenPositions: 5, watchlist: ["EME"] }, heldOrWatched: ["EME"] });
    expect(payload(await call("suggest_new_analyst", NEW)).currentConfig).toBeUndefined();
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

  it("is on the app's day run, with what was saved and never the sealed draft", async () => {
    const sealed = await drafted("suggest_new_analyst", NEW);
    await call(SAVE_ANALYST, { sealed });
    expect(thread()).toContain(SAVE_ANALYST);
    expect(thread()).toContain('Analyst \\"Base Breaker\\" created.');
    expect(thread()).not.toContain(sealed);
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
    expect(await refused(sealed)).toBe("This draft was already saved.");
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
