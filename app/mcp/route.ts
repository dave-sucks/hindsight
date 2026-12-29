/**
 * Hindsight's tools for an outside app (ChatGPT, Claude), over MCP. Every request stands alone: its token is checked,
 * its connection read, and its tools built for that caller (lib/mcp/).
 */
import { localhostAllowedOrigins, originValidationResponse } from "@modelcontextprotocol/server";
import { withMcpAuth } from "mcp-handler";
import { loadCaller, type McpCaller } from "@/lib/mcp/context";
import { RESOURCE_METADATA_PATH } from "@/lib/mcp/resource";
import { answerRequest } from "@/lib/mcp/server";

// Claude gives up on a call at 240 seconds.
export const maxDuration = 240;

const signedIn = withMcpAuth(
  (req) => answerRequest(req, req.auth!.extra!.caller as McpCaller),
  async (_req, token) => {
    if (!token) return undefined;
    const caller = await loadCaller(token);
    return { token, clientId: caller.clientId, scopes: [], expiresAt: caller.expiresAt, extra: { caller } };
  },
  { required: true, resourceMetadataPath: RESOURCE_METADATA_PATH },
);

// The protocol asks a server to refuse other sites' pages. The apps call from their own servers, which name no origin.
const ORIGINS = ["claude.ai", "claude.com", "chatgpt.com", ...localhostAllowedOrigins()];
const handler = async (req: Request) => originValidationResponse(req, ORIGINS) ?? signedIn(req);

export { handler as GET, handler as POST };
