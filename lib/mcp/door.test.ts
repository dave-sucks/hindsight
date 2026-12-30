/**
 * The door for outside apps, driven in-process as ChatGPT and Claude drive it: a token signed with a real key, the route,
 * and the reads. The database and Supabase's key address are stand-ins; the rest is the app's own code.
 */
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";

const SUPABASE = "https://project.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

type Args = { where?: Record<string, unknown>; data?: Record<string, unknown> } | undefined;
const mockAnswers: Record<string, (args: Args) => unknown> = {};
const mockCalls: Array<{ op: string; args: Args }> = [];
// A database with nothing in it but what a test puts there.
jest.mock("@/lib/prisma", () => ({
  prisma: new Proxy({}, {
    get: (_db, model: string) =>
      new Proxy({}, {
        get: (_m, op: string) => async (args: Args) => {
          mockCalls.push({ op: `${model}.${op}`, args });
          const answer = mockAnswers[`${model}.${op}`];
          return answer ? answer(args) : /Many|groupBy/.test(op) ? [] : op === "count" ? 0 : null;
        },
      }),
  }),
}));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: async () => undefined } }));
const mockKeys = jest.fn(async (_userId: string, _book: string) => null);
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: (userId: string, book: string) => mockKeys(userId, book) }));
// The view as built, or null as on a server where it isn't, so these pass whether or not this machine built it.
let mockView: ViewResource | null;
jest.mock("@/mcp-views/resource", () => ({ ...jest.requireActual("@/mcp-views/resource"), viewResource: () => mockView }));
// The view's own router, as its bundle has it (mcp-views/vite.config.ts).
jest.mock("next/navigation", () => jest.requireActual("@/mcp-views/src/shims/next-navigation"));

import { asSchema, type ToolSet } from "ai";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GET as metadata } from "@/app/.well-known/oauth-protected-resource/mcp/route";
import { GET as rootMetadata } from "@/app/.well-known/oauth-protected-resource/route";
import { GET, POST } from "@/app/mcp/route";
import { GET as skillFile } from "@/app/mcp/skills/[name]/route";
import { makeCalls } from "@/lib/agent/engine/calls";
import { instructionText } from "@/lib/agent/engine/instructions";
import { offeredTo, toolsetFor, type McpCaller } from "./context";
import { lookOf } from "@/lib/agent/define-tool";
import { RESULT_KEY, SAVE_ANALYST, VIEW_LOOKS, VIEW_RESOURCE_DOMAINS } from "@/mcp-views/contract";
import { resourceOf, type ViewResource } from "@/mcp-views/resource";
import { View } from "@/mcp-views/src/View";
import { mcpInstructions } from "./server";
import { skillText } from "./skills";
import { MCP_TOOLS, SHOW, type McpToolName } from "./tools";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const stranger = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
function token(claims: Record<string, unknown> = {}, key = privateKey): string {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "ES256", kid: "k1", typ: "JWT" })}.${b64({ iss: `${SUPABASE}/auth/v1`, aud: "authenticated", sub: "user_1", client_id: "app_1", iat: now, exp: now + 3600, ...claims })}`;
  return `${body}.${sign("sha256", Buffer.from(body), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}

const connection = { id: "conn_1", accountId: "acct_1", userId: "user_1", clientId: "app_1", clientName: "ChatGPT", environment: "LIVE", readOnly: true, disconnectedAt: null as Date | null };
let row: typeof connection | null;
let role: string;

beforeEach(() => {
  row = { ...connection };
  role = "OWNER";
  mockView = resourceOf("<!doctype html><title>Hindsight</title>", "https://hindsight.test");
  mockCalls.length = 0;
  mockKeys.mockClear();
  mockAnswers["mcpConnection.findUnique"] = (args) => {
    const key = (args?.where?.userId_clientId ?? {}) as { userId?: string; clientId?: string };
    return row && key.userId === row.userId && key.clientId === row.clientId ? row : null;
  };
  mockAnswers["accountMembership.findFirst"] = () => ({ accountId: "acct_1", userId: "user_1" });
  mockAnswers["accountMembership.findUnique"] = () => ({ role });
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (String(url).endsWith("/.well-known/jwks.json")) return Response.json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "ES256", use: "sig", key_ops: ["verify"] }] });
    // Every vendor has nothing: an error would be retried, and waited for.
    return Response.json({}, { status: 404 });
  });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/** Stops the clock for a test that compares two replies: each carries the time it was made. */
const atOneTime = () =>
  jest.useFakeTimers({ now: Date.now(), doNotFake: ["nextTick", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout", "queueMicrotask", "performance", "hrtime"] });

const URL_ = "https://hindsight.test/mcp";
const ask = (method: string, params: Record<string, unknown> = {}, bearer: string | null = token(), headers: Record<string, string> = {}) =>
  POST(
    new Request(URL_, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
/** The reply, as JSON or as the one event a stream carries. */
async function reply(res: Response) {
  const text = await res.text();
  const json = text.trimStart().startsWith("{") ? text : text.split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).join("");
  return JSON.parse(json) as { result: Record<string, any>; error?: { code: number; message: string } }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** The 2026-07-28 revision: every request says which revision and who it is, with no handshake before it. */
const NOW = "2026-07-28";
const DRAWS = { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } };
const askNow = (method: string, params: Record<string, unknown> = {}, capabilities: Record<string, unknown> = {}) =>
  ask(
    method,
    { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": NOW, "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" }, "io.modelcontextprotocol/clientCapabilities": capabilities } },
    token(),
    { "mcp-protocol-version": NOW, "mcp-method": method, ...(typeof (params.name ?? params.uri) === "string" ? { "mcp-name": String(params.name ?? params.uri) } : {}) },
  );

/** What the guide's page lists (docs/guide/concepts/connected-apps.md). A change here is a change there. */
const READS: Array<[name: string, title: string]> = [
  ["get_analysts", "Read the analysts"],
  ["get_positions", "Read the account and its positions"],
  ["get_stocks", "Read or screen stocks"],
  ["get_trades", "Read the trades and what waits"],
  ["get_playbooks", "Read the playbooks"],
  ["get_market_context", "Read the market"],
  ["get_writeups", "Read the write-ups"],
  ["get_sec_filings", "Read SEC filings"],
  ["get_news", "Read the news"],
  ["get_settings", "Read the settings"],
  ["get_discovery", "Read what discovery found"],
  ["read_knowledge_library", "Read the trading library"],
];
/** What Read only off adds, each with whether it only reads and whether it can take off or write over something. */
const CHANGES: Array<[name: string, title: string, readOnly: boolean, destructive: boolean]> = [
  ["write_note", "Write a note on a stock", false, false],
  ["edit_triggers", "Edit a stock's triggers", false, true],
  ["set_conviction", "Set a stock's conviction or outlook", false, true],
  ["set_catalyst_date", "Set a stock's event date", false, true],
  ["watch_stock", "Watch a stock", false, false],
  ["pass_on_stock", "Pass on a stock", false, true],
  ["stop_watching", "Stop watching a stock", false, true],
  ["watch_again", "Watch a stock again", false, true],
  ["submit_thesis", "Write a stock's thesis", false, true],
  ["dispatch_thesis_research", "Send a stock to the Writer", false, false],
  ["wait_for_thesis_refresh", "Wait for the Writer", true, false],
  ["suggest_new_analyst", "Draft a new analyst", true, false],
  ["suggest_analyst_change", "Draft a change to an analyst", true, false],
];
/** The one that draws a read, offered to an app that draws views: it is on no agent's list. */
const SHOWS: [name: string, title: string] = [SHOW, "Show it in Hindsight's view"];
/** The ones that answer in words alone: every read. What Read only off adds carries the view. */
const WORDS_ONLY = READS.map(([name]) => name);
type Offered = { name: string; title: string; description: string; inputSchema: Record<string, unknown>; annotations: { readOnlyHint: boolean; destructiveHint: boolean }; _meta?: { ui?: { resourceUri?: string; visibility?: string[] } } };
/** The pages an app can read, without the skills' files the same list names. */
const pagesOf = (listed: { result: { resources?: Array<{ uri: string }> } }) => listed.result.resources!.filter((r) => !r.uri.startsWith("skill://"));
/** What an app gives its model: the list without the tools marked for the view alone. */
const forTheModel = (tools: Offered[]) => tools.filter((t) => t._meta?.ui?.visibility?.includes("model") ?? true);

describe("who gets in", () => {
  const refusedWith = async (res: Response) => {
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain('resource_metadata="https://hindsight.test/.well-known/oauth-protected-resource/mcp"');
    expect(mockKeys).not.toHaveBeenCalled();
  };

  it("no token: a 401 that says where to sign in", async () => {
    await refusedWith(await ask("tools/list", {}, null));
    await refusedWith(await GET(new Request(URL_)));
  });

  it.each([
    ["one that isn't a token", () => "nonsense"],
    ["one signed with another key", () => token({}, stranger)],
    ["an expired one", () => token({ exp: Math.floor(Date.now() / 1000) - 60 })],
    ["a browser's own session, issued to no app", () => token({ client_id: undefined })],
    ["an app this member never approved", () => token({ client_id: "app_2" })],
    ["another member's token for a connected app", () => token({ sub: "user_2" })],
  ])("refuses %s", async (_what, bad) => refusedWith(await ask("tools/list", {}, bad())));

  it("refuses a disconnected app", async () => {
    row!.disconnectedAt = new Date();
    await refusedWith(await ask("tools/list"));
  });

  it("refuses an app connected to an account the member is no longer on", async () => {
    row!.accountId = "acct_2";
    await refusedWith(await ask("tools/list"));
  });

  it("checks a second token without asking Supabase for its keys again", async () => {
    await ask("tools/list");
    const before = (fetch as jest.Mock).mock.calls.length;
    await ask("tools/list", {}, token({ iat: 1 }));
    expect((fetch as jest.Mock).mock.calls.length).toBe(before);
  });

  it("refuses a call from another site's page, and answers the apps' own and one that names no site", async () => {
    const from = async (origin?: string) => (await ask("tools/list", {}, token(), origin ? { origin } : {})).status;
    for (const origin of ["https://evil.example.com", "https://claude.ai.example.com", "null"]) expect([origin, await from(origin)]).toEqual([origin, 403]);
    for (const origin of [undefined, "https://claude.ai", "https://chatgpt.com", "http://localhost:6274"]) expect([origin, await from(origin)]).toEqual([origin, 200]);
  });

  it("says when the app last called, and reads the connection's own book", async () => {
    await ask("tools/list");
    expect(mockCalls.find((c) => c.op === "mcpConnection.update")?.args).toMatchObject({ where: { id: "conn_1" }, data: { lastUsedAt: expect.any(Date) } });
    expect(mockKeys).toHaveBeenCalledWith("user_1", "LIVE");
  });

  it("names Supabase as the one sign-in server, for this address, at both places an app looks", async () => {
    for (const [GETS, path] of [[metadata, "/.well-known/oauth-protected-resource/mcp"], [rootMetadata, "/.well-known/oauth-protected-resource"]] as const) {
      const said = await GETS(new Request(`https://hindsight.test${path}`));
      expect(await said.json()).toMatchObject({ resource: URL_, authorization_servers: [`${SUPABASE}/auth/v1`] });
    }
  });
});

describe("what an app is offered", () => {
  it("Read only on: the same list on both handshakes, each marked as reading only", async () => {
    const hello = await reply(await ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } }));
    expect(hello.result).toMatchObject({ protocolVersion: "2025-06-18", serverInfo: { name: "hindsight" }, instructions: mcpInstructions() });
    const discovered = await reply(await askNow("server/discover"));
    expect(discovered.result).toMatchObject({ supportedVersions: expect.arrayContaining([NOW]), instructions: mcpInstructions() });

    for (const listed of [await reply(await ask("tools/list")), await reply(await askNow("tools/list", {}, DRAWS))]) {
      const tools = listed.result.tools as Array<{ name: string; title: string; annotations: unknown; outputSchema?: unknown }>;
      expect(tools.map((t) => [t.name, t.title])).toEqual([...READS, SHOWS]);
      for (const t of tools) expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
      expect(tools.some((t) => t.outputSchema)).toBe(false);
    }
  });

  it("Read only off: the changes too, each marked with what it may do", async () => {
    row!.readOnly = false;
    for (const listed of [await reply(await ask("tools/list")), await reply(await askNow("tools/list", {}, DRAWS))]) {
      const all = listed.result.tools as Offered[];
      const tools = forTheModel(all);
      expect(tools.slice(0, READS.length).map((t) => [t.name, t.title])).toEqual(READS);
      expect(tools.slice(READS.length).map((t) => [t.name, t.title, t.annotations.readOnlyHint, t.annotations.destructiveHint])).toEqual([...CHANGES, [...SHOWS, true, false]]);
      expect(all.filter((t) => !tools.includes(t)).map((t) => [t.name, t._meta?.ui])).toEqual([[SAVE_ANALYST, { visibility: ["app"] }]]);
    }
  });

  it("an app that says it draws no views isn't offered the drawing of a read, or the panel's save", async () => {
    row!.readOnly = false;
    const { result } = await reply(await askNow("tools/list"));
    expect((result.tools as Offered[]).map((t) => t.name)).toEqual([...READS, ...CHANGES].map(([name]) => name));
  });

  it("what an app is told when it connects opens, in the 512 characters ChatGPT asks for first, with what matters most, and fits what every app reads whole", () => {
    const first = mcpInstructions().slice(0, 512);
    for (const said of ["Write a ticker as $NVDA", "Quote only numbers read in this chat", "call show", "No tool trades"]) expect(first).toContain(said);
    expect(mcpInstructions().length).toBeLessThanOrEqual(2048);
  });

  it("Read only on, or a member who may only view: a call to one that changes something is refused, and nothing runs", async () => {
    for (const limit of [() => {}, () => { row!.readOnly = false; role = "VIEWER"; }]) {
      limit();
      for (const name of [...CHANGES.map(([n]) => n), SAVE_ANALYST]) {
        const said = await reply(await ask("tools/call", { name, arguments: {} }));
        expect([name, !!(said.error ?? said.result.isError)]).toEqual([name, true]);
      }
      expect(mockCalls.some((c) => c.op.startsWith("researchRun") || c.op.startsWith("thesis"))).toBe(false);
    }
  });

  it("listing the tools, and saying hello, opens no run", async () => {
    await ask("tools/list");
    await askNow("server/discover");
    expect(mockCalls.some((c) => c.op.startsWith("researchRun"))).toBe(false);
  });

  it("the guide's page names every one of them", () => {
    const page = readFileSync("docs/guide/concepts/connected-apps.md", "utf8");
    for (const [name] of [...READS, ...CHANGES, SHOWS]) expect(page).toContain(`\`${name}\``);
  });

  it("nothing that trades is on the list, whatever the connection allows", () => {
    const names: string[] = offeredTo({ readOnly: false });
    for (const trade of ["place_trade", "add", "sell", "withdraw_trade", "propose_move"]) expect(names).not.toContain(trade);
  });
});

describe("the skills an app can load", () => {
  const SKILL = "advising-the-owner";
  const uri = `skill://${SKILL}/SKILL.md`;
  const EXTENSION = "io.modelcontextprotocol/skills";

  it("each is listed, got and read whole, its size and digest the file's own, on any connection", async () => {
    for (const readOnly of [true, false]) {
      row!.readOnly = readOnly;
      expect((await reply(await askNow("server/discover"))).result.capabilities).toMatchObject({ resources: {}, extensions: { [EXTENSION]: {} } });
      const { skills } = (await reply(await askNow("skills/list"))).result;
      const file = Buffer.from(skillText(SKILL));
      expect(skills).toEqual([
        {
          uri,
          frontmatter: { name: SKILL, description: expect.stringContaining("whenever the owner asks") },
          resources: [{ uri, size: file.length, digest: `sha256:${createHash("sha256").update(file).digest("hex")}` }],
        },
      ]);
      expect((await reply(await askNow("skills/get", { uri }))).result).toMatchObject({ skill: skills[0], resultType: "complete", ttlMs: expect.any(Number), cacheScope: expect.any(String) });
      expect((await reply(await askNow("resources/read", { uri }))).result).toMatchObject({ contents: [{ uri, mimeType: "text/markdown", text: skillText(SKILL) }], resultType: "complete" });
    }
    expect((await reply(await askNow("skills/get", { uri: "skill://another/SKILL.md" }))).error).toMatchObject({ code: -32602 });
  });

  it("its words are the chat's own, every import expanded", () => {
    const said = skillText(SKILL);
    expect(said).not.toMatch(/^@\S+\.md$/m);
    const chat = instructionText("chat.md");
    const [advice, rules] = [said.slice(said.indexOf("## How you advise"), said.indexOf("## What holds every time")), said.slice(said.indexOf("## What holds every time"))];
    expect(advice.trim()).toBe(instructionText("how-you-advise.md"));
    expect(chat).toContain(advice);
    expect(chat.endsWith(rules.trim())).toBe(true);
  });

  it("the log says which app asked for them, so a skill an app never loads shows", async () => {
    await askNow("skills/list");
    await askNow("skills/get", { uri });
    const lines = (console.log as jest.Mock).mock.calls.map(([line]) => String(line));
    expect(lines).toEqual(expect.arrayContaining([expect.stringMatching(/^\[mcp\] ChatGPT skills\/list /), expect.stringContaining(`[mcp] ChatGPT skills/get ${uri} `)]));
  });

  it("the same file is one address on the app, for an app given it by hand", async () => {
    const get = (name: string) => skillFile(new Request(`https://hindsight.test/mcp/skills/${name}`), { params: Promise.resolve({ name }) });
    expect(await (await get(SKILL)).text()).toBe(skillText(SKILL));
    for (const other of ["another", "..", "../skills"]) expect((await get(other)).status).toBe(404);
  });
});

const caller: McpCaller = { connectionId: "conn_1", clientName: "ChatGPT", clientId: "app_1", userId: "user_1", accountId: "acct_1", environment: "LIVE", readOnly: false, expiresAt: 0 };

describe("the view an app draws the replies in", () => {
  // Read only off, so the tools that change something are read too.
  beforeEach(() => {
    row!.readOnly = false;
  });

  it("a read says nowhere it is drawn, every other tool does, and the page reads back as the extension asks", async () => {
    const toolset = (await toolsetFor(caller)) as ToolSet;
    const { uri, html } = mockView!;
    const page = { uri, mimeType: "text/html;profile=mcp-app", _meta: { ui: { csp: { connectDomains: [], resourceDomains: VIEW_RESOURCE_DOMAINS, frameDomains: [] }, prefersBorder: true } } };
    for (const send of [ask, askNow]) {
      const tools = forTheModel((await reply(await (send === askNow ? askNow("tools/list", {}, DRAWS) : ask("tools/list")))).result.tools as Offered[]);
      expect(tools.map((t) => t.name)).toContain(SHOW);
      expect(tools.map((t) => [t.name, t._meta?.ui?.resourceUri])).toEqual(tools.map((t) => [t.name, WORDS_ONLY.includes(t.name) ? undefined : uri]));
      // Each one the page is asked to draw has a look it draws.
      for (const t of tools) if (t.name !== SHOW && t._meta) expect([t.name, (VIEW_LOOKS as readonly unknown[]).includes(lookOf(toolset[t.name]))]).toEqual([t.name, true]);
      expect(pagesOf(await reply(await send("resources/list")))).toEqual([expect.objectContaining({ ...page, _meta: expect.objectContaining({ ui: expect.objectContaining(page._meta.ui) }) })]);
      const read = (await reply(await send("resources/read", { uri }))).result.contents;
      expect(read).toHaveLength(1);
      expect(read[0]).toMatchObject({ ...page, text: html });
    }
  });

  it("an address from before a deploy gets today's page, and no other address does", async () => {
    const { html, mimeType, uri: today } = mockView!;
    const old = "ui://hindsight/view-0123456789ab.html";
    for (const send of [ask, askNow]) {
      expect((await reply(await send("resources/read", { uri: old }))).result.contents).toEqual([expect.objectContaining({ uri: old, mimeType, text: html })]);
      expect(pagesOf(await reply(await send("resources/list"))).map((r) => r.uri)).toEqual([today]);
      for (const other of ["ui://hindsight/other.html", "ui://elsewhere/view-0123456789ab.html"]) expect((await reply(await send("resources/read", { uri: other }))).error).toBeTruthy();
    }
  });

  it("where the view isn't built, the same tools list and answer, in words", async () => {
    const say = async () => (await reply(await ask("tools/call", { name: "get_playbooks", arguments: {} }))).result.content;
    const withView = await say();
    mockView = null;
    expect(pagesOf(await reply(await ask("resources/list")))).toEqual([]);
    const tools = (await reply(await ask("tools/list"))).result.tools as Offered[];
    expect(tools.map((t) => t.name)).toEqual([...READS, ...CHANGES].map(([name]) => name));
    expect(tools.some((t) => t._meta?.ui)).toBe(false);
    expect(await say()).toEqual(withView);
  });

});

describe("show: a read drawn on the owner's screen", () => {
  const show = async (args: Record<string, unknown>) => (await reply(await ask("tools/call", { name: SHOW, arguments: args }))).result;

  it("draws the read under the read's own name and arguments, and tells the model one line of it", async () => {
    atOneTime();
    // Read only, as every connection starts.
    const input = { names: ["Post-earnings drift"] };
    const read = (await reply(await ask("tools/call", { name: "get_playbooks", arguments: input }))).result;
    for (const said of [await show({ read: "get_playbooks", input }), (await reply(await askNow("tools/call", { name: SHOW, arguments: { read: "get_playbooks", input } }, DRAWS))).result]) {
      expect(said.isError).toBeFalsy();
      expect(said._meta[RESULT_KEY]).toEqual(read._meta[RESULT_KEY]);
      expect(said._meta[RESULT_KEY]).toMatchObject({ tool: "get_playbooks", input, result: { ok: true } });
      const [{ text }] = said.content;
      expect(said.content).toHaveLength(1);
      expect(text.split("\n")).toEqual([
        read._meta[RESULT_KEY].result.summary.split("\n")[0].replace(/^#+ /, ""),
        "This is on the owner's screen now, in Hindsight's own view, so don't write it out again; get_playbooks has the data when you need it to think.",
      ]);
      expect(read.content[0].text.length).toBeGreaterThan(text.length);
    }
  });

  it("arguments sent beside the read's name are the read's; with an input, the input alone is", async () => {
    atOneTime();
    const names = ["Post-earnings drift"];
    const drawnWith = async (args: Record<string, unknown>) => (await show({ read: "get_playbooks", ...args }))._meta[RESULT_KEY];
    const asked = await drawnWith({ input: { names } });
    expect(asked.input).toEqual({ names });
    expect(await drawnWith({ names })).toEqual(asked);
    expect(await drawnWith({ input: { names }, analyst: "Momentum" })).toEqual(asked);
  });

  it("the drawing is the run page's own", async () => {
    const payload = (await show({ read: "get_playbooks" }))._meta[RESULT_KEY];
    const html = renderToStaticMarkup(createElement(View, { payload, state: "done" }));
    expect(html).toContain("Reading the playbooks");
    // Its table, not the plain line a reply with nothing to draw gets.
    expect(html).toContain("<table");
    expect(html).toContain("Post-earnings drift");
  });

  it("offers every read, the same ones on any connection, and nothing that changes something", async () => {
    for (const readOnly of [true, false]) {
      row!.readOnly = readOnly;
      const tools = (await reply(await ask("tools/list"))).result.tools as Offered[];
      const { properties, required } = tools.find((t) => t.name === SHOW)!.inputSchema as { properties: { read: { enum: string[] }; input: { type: string } }; required: string[] };
      expect(properties.read.enum).toEqual(READS.map(([name]) => name));
      expect(properties.input.type).toBe("object");
      expect(required).toEqual(["read"]);
    }
  });

  it("a read it can't draw, or none named, is an error that lists the ones it can, and nothing runs", async () => {
    row!.readOnly = false;
    for (const args of [{ read: "write_note", input: { ticker: "NVDA" } }, { read: "get_weather" }, {}]) {
      const said = await show(args);
      expect(said.isError).toBe(true);
      expect(said.content[0].text).toContain(READS.map(([name]) => name).join(", "));
    }
    expect(mockCalls.some((c) => c.op.startsWith("researchRun"))).toBe(false);
  });

  it("arguments that don't fit the read come back as the read's own error", async () => {
    const said = await show({ read: "get_playbooks", input: { names: 7 } });
    expect(said.isError).toBe(true);
    expect(said.content[0].text).toContain("ChatGPT's call of get_playbooks doesn't fit its arguments");
    expect(said.content[0].text).not.toContain("on the owner's screen");
  });

  it("is on the day's run as the read it drew", async () => {
    await show({ read: "get_playbooks" });
    const saved = mockCalls.filter((c) => c.op === "runMessage.create").map((c) => String(c.args?.data?.content)).join("");
    expect(saved).toContain('"toolName":"get_playbooks"');
    expect(saved).not.toContain(`"toolName":"${SHOW}"`);
  });
});

describe("each tool is the one our own agents use", () => {
  beforeEach(() => {
    row!.readOnly = false;
  });
  // Arguments for the ones that need some; the rest are read with none.
  const ARGS: Partial<Record<McpToolName, Record<string, unknown>>> = {
    get_stocks: { tickers: ["NVDA"] },
    get_sec_filings: { ticker: "NVDA" },
    get_news: { tickers: ["NVDA"] },
    get_writeups: { agent: "Market Reviewer" },
    read_knowledge_library: { topic: "archetype" },
    write_note: { thesis_id: "t1", ticker: "NVDA", note: "The base held through the report." },
    edit_triggers: { thesis_id: "t1", remove: [{ id: "a1", reason: "Its report is out." }] },
    set_conviction: { thesis_id: "t1", conviction: "HIGH", conviction_rationale: "Two quarters of proof." },
    set_catalyst_date: { thesis_id: "t1", catalyst_date: "2027-02-04T00:00:00Z" },
    watch_stock: { ticker: "NVDA", reason: "The base is still building.", review_price: 100, why: "At $100 it is back at the base.", analyst_id: "an_1" },
    pass_on_stock: { ticker: "NVDA", reason: "Priced for more than it can earn.", analyst_id: "an_1" },
    stop_watching: { thesis_id: "t1", reason: "The base broke on the report." },
    watch_again: { thesis_id: "t1" },
    submit_thesis: { ticker: "NVDA", analyst_id: "an_1", direction: "LONG", rationale: "Orders grew faster than sales for three quarters." },
    dispatch_thesis_research: { ticker: "NVDA", analyst_id: "Momentum", brief: "A base of eight weeks, and the report beat." },
    wait_for_thesis_refresh: { child_run_id: "run_1" },
    suggest_new_analyst: { playbook: "MOMENTUM_BREAKOUT", name: "Base Breaker", analystPrompt: "Buys the break of a long base." },
    suggest_analyst_change: { analyst_id: "Momentum", name: "Momentum", analystPrompt: "Buys the break of a long base.", sectors: [], maxOpenPositions: 5 },
  };

  it("its description and fields, as the SDK sends them to a model", async () => {
    const toolset = (await toolsetFor(caller)) as ToolSet;
    const { result } = await reply(await ask("tools/list"));
    for (const t of forTheModel(result.tools).filter(({ name }) => name !== SHOW)) {
      expect(t.description).toBe(toolset[t.name].description);
      expect(t.inputSchema).toEqual(JSON.parse(JSON.stringify(await asSchema(toolset[t.name].inputSchema).jsonSchema)));
    }
  });

  it.each(Object.keys(MCP_TOOLS) as McpToolName[])("%s: the text an agent reads is the text the app reads", async (tool) => {
    atOneTime();
    const input = ARGS[tool] ?? {};
    const bearer = token();
    const [ours] = await makeCalls({ id: "ChatGPT" as never, calls: [{ tool, input }] as never }, { toolset: await toolsetFor(caller) } as never);
    const { result } = await reply(await ask("tools/call", { name: tool, arguments: input }, bearer));
    const made = ours.output as { ok: boolean; error?: string };
    const read = ours.forModel as { type: string; value: unknown };
    // A draft's reply goes on to say that nothing is saved (analysts.test.ts).
    expect(tool.startsWith("suggest_") && made.ok ? result.content.slice(0, 1) : result.content).toEqual([{ type: "text", text: made.ok ? (typeof read.value === "string" ? read.value : JSON.stringify(read.value)) : made.error }]);
    expect(result.isError ?? false).toBe(!made.ok);
    expect(result._meta[RESULT_KEY]).toMatchObject({ tool, result: { ok: made.ok } });
    expect(result.structuredContent).toBeUndefined();
  });

  it("a read answers with its text, on both handshakes", async () => {
    for (const { result } of [await reply(await ask("tools/call", { name: "get_playbooks", arguments: {} })), await reply(await askNow("tools/call", { name: "get_playbooks", arguments: {} }))]) {
      expect(result.isError).toBeFalsy();
      expect(result.content[0].text).toMatch(/^## The playbooks/);
    }
  });

  it("arguments that don't fit come back as the tool's error, not a broken call", async () => {
    const { result } = await reply(await ask("tools/call", { name: "get_playbooks", arguments: { names: 7 } }));
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("ChatGPT's call of get_playbooks doesn't fit its arguments");
  });

  it("a tool that isn't offered can't be called", async () => {
    const said = await reply(await ask("tools/call", { name: "place_trade", arguments: {} }));
    expect(said.error ?? said.result.isError).toBeTruthy();
  });
});
