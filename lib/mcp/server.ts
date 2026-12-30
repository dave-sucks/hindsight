/**
 * The MCP adapter: each offered tool as the protocol's, and nothing else. With ./ask.ts, all that knows the protocol's shapes,
 * so a new revision of the spec is a change here and a library upgrade.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { asSchema, type ToolSet } from "ai";
import { z } from "zod";
import { CLIENT_CAPABILITIES_META_KEY, fromJsonSchema, ResourceTemplate, type CallToolResult, type ClientCapabilities, type InputRequiredResult, type JsonSchemaValidator, type McpServer, type McpServerOptions, type ServerContext } from "@modelcontextprotocol/server";
import { createMcpHandler } from "mcp-handler";
import { lookOf } from "@/lib/agent/define-tool";
import { askOf, runTool } from "@/lib/agent/engine/calls";
import type { MadeCall } from "@/lib/agent/engine/types";
import { SAID_NO, yesRecord } from "@/lib/agent/owners-yes";
import type { ToolResult } from "@/lib/agent/tool-result";
import { writes } from "@/lib/agent/tool-writes";
import { RESULT_KEY, VIEW_LOOKS, type ViewPayload } from "@/mcp-views/contract";
import { VIEW_ADDRESSES, VIEW_EXTENSION, VIEW_MIME_TYPE, viewResource, type ViewResource } from "@/mcp-views/resource";
import { draftReply, offerSave } from "./analysts";
import { ownersAnswer } from "./ask";
import { offeredTo, runFor, toolsetFor, type McpCaller } from "./context";
import { openRun, saveCall } from "./day-run";
import { mcpSkills } from "./skills";
import { drawsItself, offeredTool, SHOW, type McpToolName } from "./tools";

let instructions: string | null = null;
/** What an app is told when it connects: instructions.md, as written. */
export const mcpInstructions = () => (instructions ??= readFileSync(path.join(process.cwd(), "lib", "mcp", "instructions.md"), "utf8").trim());

// The tool's own schema reads the arguments, once, in runTool: some rename a field as they read it, so a second reading would lose it.
const unread = { getValidator: <T>(): JsonSchemaValidator<T> => (input) => ({ valid: true, data: input as T, errorMessage: undefined }) };

const failed = (text: string): CallToolResult => ({ content: [{ type: "text", text }], isError: true });

/** A made call as the protocol answers it: the text our own agents read, and the full result for a view, with the sealed draft its click saves. */
export function answerOf(call: MadeCall, sealed?: string): CallToolResult {
  const result = call.output as ToolResult;
  const _meta = { [RESULT_KEY]: { tool: call.tool, input: call.input as ViewPayload["input"], result, sealed } satisfies ViewPayload };
  if (!result.ok) return { ...failed(result.error), _meta };
  const read = call.forModel;
  const text = read.type === "text" ? read.value : JSON.stringify("value" in read ? read.value : null);
  return { content: [{ type: "text", text }], _meta };
}

/** Said after the tool's own refusal when the app can't put the question to him. */
export const HIS_TO_MAKE = "This app can't ask the owner for a yes, so the refused change is the owner's to make in Hindsight.";

/** One call: the owner asked first when his setting keeps it for him, then the tool run, and the call recorded on the day's run. */
export async function answerCall(caller: McpCaller, runId: string, toolset: ToolSet, tool: McpToolName, input: unknown, ctx: ServerContext, clickable = false): Promise<CallToolResult | InputRequiredResult> {
  // Our own id: an app numbers its requests from the start each time, and a day's calls share one thread.
  const toolCallId = randomUUID();
  const call = { toolCallId, tool, input };
  const ask = await askOf(toolset, call);
  const said = ask ? await ownersAnswer(ask, call, caller, ctx) : null;
  if (said && typeof said === "object") return said;
  await openRun(runId, caller);
  const at = new Date().toISOString();
  if (ask && said === "no") {
    await saveCall(runId, { ...call, output: null, forModel: { type: "text", value: SAID_NO }, at }, { ask, approved: false });
    return { content: [{ type: "text", text: SAID_NO }] };
  }
  try {
    const made = await runTool(caller.clientName, toolset, { ...call, messages: said === "yes" ? yesRecord(toolCallId) : [] });
    await saveCall(runId, made, ask && said === "yes" ? { ask, approved: true } : undefined);
    const draft = await draftReply(caller, made, clickable);
    const answer = answerOf(made, draft?.sealed);
    const more = said === "cant" ? HIS_TO_MAKE : draft?.next;
    return more ? { ...answer, content: [...answer.content, { type: "text", text: more }] } : answer;
  } catch (err) {
    // The arguments didn't fit, so no tool ran.
    const error = err instanceof Error ? err.message : String(err);
    await saveCall(runId, { ...call, output: { ok: false, error }, forModel: { type: "error-text", value: error }, at });
    return failed(error);
  }
}

/** Put the in-chat view on a server, as the page an app that draws views fetches (the MCP Apps extension). */
export function offerView(server: McpServer, { uri, html, mimeType, _meta }: ViewResource): void {
  const read = (asked: URL) => ({ contents: [{ uri: asked.href, mimeType, text: html, _meta }] });
  server.registerResource("Hindsight", uri, { mimeType, _meta }, read);
  // An app holding a list or a conversation from before a deploy asks for that build's address: it gets today's page.
  server.registerResource("Hindsight, an earlier build", new ResourceTemplate(VIEW_ADDRESSES, { list: undefined }), { mimeType, _meta }, read);
}

/** Where a tool says its replies are drawn. An app that doesn't draw views ignores it. The second key is the one older apps read. */
const drawnIn = ({ uri }: ViewResource) => ({ _meta: { ui: { resourceUri: uri }, "ui/resourceUri": uri } });

const hasLook = (tool: unknown) => (VIEW_LOOKS as readonly unknown[]).includes(lookOf(tool));

/** Put the caller's tools on a server: each one's own description and fields, its title, what it may change, and the view on one that draws its own reply. */
export async function offerTools(server: McpServer, caller: McpCaller, toolset: ToolSet, runId: string, view: ViewResource | null, clickable = false): Promise<void> {
  for (const name of offeredTo(caller)) {
    const tool = toolset[name];
    server.registerTool(
      name,
      {
        title: offeredTool(name).title,
        description: tool.description,
        inputSchema: fromJsonSchema((await asSchema(tool.inputSchema).jsonSchema) as Parameters<typeof fromJsonSchema>[0], unread),
        annotations: { readOnlyHint: !writes(name), destructiveHint: offeredTool(name).destructive === true },
        ...(view && hasLook(tool) && drawsItself(name) ? drawnIn(view) : {}),
      },
      async (input, ctx) => {
        try {
          return await answerCall(caller, runId, toolset, name, input, ctx, clickable);
        } catch (err) {
          return failed(err instanceof Error ? err.message : String(err));
        }
      },
    );
  }
}

const SHOW_SAYS =
  "Draws one of Hindsight's reads on the owner's screen, as Hindsight shows it. Call it when they ask to see something: a stock or a thesis (get_stocks with its ticker and detail full), the account (get_positions), the trades (get_trades), an analyst (get_analysts with its name). It makes the read itself, so there is no need to call the read first. You get one line back, not the data: when you need the data to think, call the read. What it drew is on their screen, so don't write it out again. Say only what you add: your answer, your view, a change you'd propose.";

/** What a model is told once a read is drawn: its first line, since many a read's summary is its whole text. A read that failed keeps its error. */
function shown(read: string, answer: CallToolResult | InputRequiredResult): CallToolResult | InputRequiredResult {
  const result = (answer._meta?.[RESULT_KEY] as ViewPayload | undefined)?.result;
  if (!result?.ok) return answer;
  const line = result.summary.split("\n", 1)[0].replace(/^#+ /, "");
  return { ...answer, content: [{ type: "text", text: `${line}\nThis is on the owner's screen now, in Hindsight's own view, so don't write it out again; ${read} has the data when you need it to think.` }] };
}

/** Put SHOW on a server: one read, run and recorded as itself, its result drawn and its text kept short, so the owner sees it once. It draws what a Read only connection may read, on any connection. */
export function offerShow(server: McpServer, caller: McpCaller, toolset: ToolSet, runId: string, view: ViewResource): void {
  const reads = offeredTo({ readOnly: true }).filter((name) => !drawsItself(name) && hasLook(toolset[name]));
  const fields = z.object({
    read: z.enum(reads).describe("The read to draw."),
    input: z.looseObject({}).optional().describe("That read's own arguments, as you would send them to it. Omitted: none."),
  });
  server.registerTool(
    SHOW,
    {
      title: "Show it in Hindsight's view",
      description: SHOW_SAYS,
      inputSchema: fromJsonSchema(z.toJSONSchema(fields) as Parameters<typeof fromJsonSchema>[0], unread),
      annotations: { readOnlyHint: true, destructiveHint: false },
      ...drawnIn(view),
    },
    async (asked, ctx) => {
      // A model may put the read's arguments beside `read`: taken as its input, so they aren't dropped without a word.
      const { read, input, ...beside } = (asked ?? {}) as { read?: string; input?: unknown };
      const name = reads.find((r) => r === read);
      if (!name) return failed(`${read ? `show can't draw ${read}` : "Name the read to draw in read"}. It draws one of these: ${reads.join(", ")}.`);
      try {
        return shown(name, await answerCall(caller, runId, toolset, name, input ?? beside, ctx));
      } catch (err) {
        return failed(err instanceof Error ? err.message : String(err));
      }
    },
  );
}

interface Sent {
  method?: string;
  params?: { name?: string; uri?: string; capabilities?: ClientCapabilities; _meta?: Record<string, ClientCapabilities | undefined> };
}

/** What the app sent, one message or several. A request with no body (a GET) sent none. */
async function sentBy(req: Request): Promise<Sent[]> {
  const body = (await req.clone().json().catch(() => null)) as Sent | Sent[] | null;
  return !body ? [] : Array.isArray(body) ? body : [body];
}

/** What the app says it supports: in the older handshake's first message, or with each request on the protocol's newest revision. */
const appOf = (sent: Sent) => sent.params?.capabilities ?? sent.params?._meta?.[CLIENT_CAPABILITIES_META_KEY];

function saysItDraws(app: ClientCapabilities): boolean {
  const views = app.extensions?.[VIEW_EXTENSION] as { mimeTypes?: string[] } | undefined;
  return !!views?.mimeTypes?.includes(VIEW_MIME_TYPE);
}

/** Whether this app draws views: it says so with each request on the protocol's newest revision. The older handshake says it once, before the requests we answer, so there it is taken to. */
function drawsViews(sent: Sent[]): boolean {
  const app = sent[0]?.params?._meta?.[CLIENT_CAPABILITIES_META_KEY];
  return app ? saysItDraws(app) : true;
}

/** One line for each thing an app asks, so the log shows whether it listed the tools again and read the view's page: an app that never reads the page isn't drawing it. */
function logAsked(caller: McpCaller, sent: Sent[]): void {
  for (const one of sent) {
    if (!one.method) continue;
    const app = appOf(one);
    const what = String(one.params?.name ?? one.params?.uri ?? "").slice(0, 80);
    console.log(["[mcp]", caller.clientName, one.method, what, `views=${app ? (saysItDraws(app) ? "yes" : "no") : "unsaid"}`].filter(Boolean).join(" "));
  }
}

/** One request answered for its caller. Nothing is kept between requests, so each builds its own server. */
export async function answerRequest(req: Request, caller: McpCaller): Promise<Response> {
  const runId = runFor(caller);
  const toolset = (await toolsetFor(caller, runId)) as ToolSet;
  // Without the view (a server where it isn't built) the tools answer in words alone.
  const view = viewResource();
  const sent = await sentBy(req);
  logAsked(caller, sent);
  const draws = drawsViews(sent);
  const clickable = !!view && !caller.readOnly && draws;
  const offer = async (server: McpServer) => {
    if (view) offerView(server, view);
    await offerTools(server, caller, toolset, runId, view, clickable);
    if (view && draws) offerShow(server, caller, toolset, runId, view);
    if (clickable) offerSave(server, caller, runId);
  };
  // Every option reaches the server, though mcp-handler's own type leaves this one out.
  const skills: McpServerOptions = { extensions: [await mcpSkills()] };
  const handler = createMcpHandler(offer, {
    ...skills,
    serverInfo: { name: "hindsight", version: "1.0.0" },
    instructions: mcpInstructions(),
    capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
    // Nothing here changes while an app is connected, so there is nothing to subscribe to.
    maxSubscriptions: 0,
  });
  return handler(req);
}
