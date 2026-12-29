/**
 * The MCP adapter: each offered tool as the protocol's, and nothing else. The one file that knows the protocol's shapes,
 * so a new revision of the spec is a change here and a library upgrade.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { asSchema, type ToolSet } from "ai";
import { fromJsonSchema, type CallToolResult, type JsonSchemaValidator, type McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "mcp-handler";
import { runTool } from "@/lib/agent/engine/calls";
import type { MadeCall } from "@/lib/agent/engine/types";
import type { ToolResult } from "@/lib/agent/tool-result";
import { writes } from "@/lib/agent/tool-writes";
import { offeredTo, toolsetFor, type McpCaller } from "./context";
import { MCP_TOOLS } from "./tools";

/** Where a view finds the call's full result, beside the text the model reads. */
export const RESULT_KEY = "hindsight/result";
export interface ViewResult {
  tool: string;
  result: ToolResult;
}

let instructions: string | null = null;
/** What an app is told when it connects: instructions.md, as written. */
export const mcpInstructions = () => (instructions ??= readFileSync(path.join(process.cwd(), "lib", "mcp", "instructions.md"), "utf8").trim());

// The tool's own schema reads the arguments, once, in runTool: some rename a field as they read it, so a second reading would lose it.
const unread = { getValidator: <T>(): JsonSchemaValidator<T> => (input) => ({ valid: true, data: input as T, errorMessage: undefined }) };

const failed = (text: string): CallToolResult => ({ content: [{ type: "text", text }], isError: true });

/** A made call as the protocol answers it: the text our own agents read, and the full result for a view. */
export function answerOf(call: MadeCall): CallToolResult {
  const result = call.output as ToolResult;
  const _meta = { [RESULT_KEY]: { tool: call.tool, result } satisfies ViewResult };
  if (!result.ok) return { ...failed(result.error), _meta };
  const read = call.forModel;
  const text = read.type === "text" ? read.value : JSON.stringify("value" in read ? read.value : null);
  return { content: [{ type: "text", text }], _meta };
}

/** Put the caller's tools on a server: each one's own description and fields, its title, and whether it only reads. */
export async function offerTools(server: McpServer, caller: McpCaller, toolset: ToolSet): Promise<void> {
  for (const name of offeredTo(caller)) {
    const tool = toolset[name];
    server.registerTool(
      name,
      {
        title: MCP_TOOLS[name],
        description: tool.description,
        inputSchema: fromJsonSchema((await asSchema(tool.inputSchema).jsonSchema) as Parameters<typeof fromJsonSchema>[0], unread),
        annotations: { readOnlyHint: !writes(name), destructiveHint: writes(name) },
      },
      async (input, ctx) => {
        try {
          return answerOf(await runTool(caller.clientName, toolset, { toolCallId: String(ctx.mcpReq.id), tool: name, input }));
        } catch (err) {
          return failed(err instanceof Error ? err.message : String(err));
        }
      },
    );
  }
}

/** One request answered for its caller. Nothing is kept between requests, so each builds its own server. */
export async function answerRequest(req: Request, caller: McpCaller): Promise<Response> {
  const toolset = (await toolsetFor(caller)) as ToolSet;
  const handler = createMcpHandler((server) => offerTools(server, caller, toolset), {
    serverInfo: { name: "hindsight", version: "1.0.0" },
    instructions: mcpInstructions(),
    capabilities: { tools: { listChanged: false } },
    // Nothing here changes while an app is connected, so there is nothing to subscribe to.
    maxSubscriptions: 0,
  });
  return handler(req);
}
