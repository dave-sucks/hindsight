/**
 * A request from an outside app, from its token to the tools it may use: the user the token speaks for, their account
 * and role, the connection's own settings (its book, read only), then the chat's tools built for them.
 */
import { OAuthError, OAuthErrorCode } from "@modelcontextprotocol/server";
import { prisma } from "@/lib/prisma";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { getAccountId, getUserRole } from "@/lib/auth/account";
import { createResearchTools } from "@/lib/agent/tools";
import { submitThesis } from "@/lib/agent/tools/submit-thesis";
import { writes } from "@/lib/agent/tool-writes";
import { appRunId } from "@/lib/runs/app-run";
import { analystTools } from "./analysts";
import { readToken } from "./sign-in";
import { MCP_TOOLS, offeredTool, type McpToolName } from "./tools";

/** Who is calling, on which book, and whether they may only read. */
export interface McpCaller {
  connectionId: string;
  /** The app's name, as it registered: "ChatGPT". */
  clientName: string;
  clientId: string;
  userId: string;
  accountId: string;
  environment: "PAPER" | "LIVE";
  /** The connection's Read only, or a view-only member's. */
  readOnly: boolean;
  /** When the token ends, seconds since 1970. */
  expiresAt: number;
}

// A 401: the app signs in again, which is how a disconnected one is connected again.
const refused = (why: string) => new OAuthError(OAuthErrorCode.InvalidToken, why);

/** The caller a token names. Throws the 401 the app is sent when there is none. Read on every request, so Disconnect ends access at once. */
export async function loadCaller(token: string): Promise<McpCaller> {
  const holder = await readToken(token);
  if (!holder) throw refused("The token is not valid for Hindsight's tools. Sign in again.");
  const { userId, clientId, expiresAt } = holder;
  const connection = await prisma.mcpConnection.findUnique({ where: { userId_clientId: { userId, clientId } } });
  if (!connection || connection.disconnectedAt) throw refused("This app is not connected to Hindsight. Sign in again to connect it.");
  const accountId = await getAccountId(userId);
  if (!accountId || accountId !== connection.accountId) throw refused("This app was connected to an account you are no longer on. Sign in again to connect it.");
  const [role] = await Promise.all([
    getUserRole(userId, accountId),
    prisma.mcpConnection.update({ where: { id: connection.id }, data: { lastUsedAt: new Date() }, select: { id: true } }),
  ]);
  return {
    connectionId: connection.id,
    clientName: connection.clientName,
    clientId,
    userId,
    accountId,
    environment: connection.environment === "LIVE" ? "LIVE" : "PAPER",
    readOnly: connection.readOnly || role === "VIEWER" || role === null,
    expiresAt,
  };
}

/** How long one call may take: Claude gives up at 240 seconds, and a wait ends up to one look late, then reads its reply and saves the call. */
const ANSWER_WITHIN_SEC = 180;

/** The run this request's calls are recorded on: the connection's, for today. The row is made by the first call (day-run.ts). */
export const runFor = (caller: McpCaller, now: Date = new Date()): string => appRunId(caller, now);

/** The chat's tools with no analyst pinned, on the connection's book (as `principal` in app/api/agent/[mode]/route.ts), told that an app is calling; with the save of a thesis the app wrote itself, and the builder's and the editor's drafts. */
export async function toolsetFor(caller: McpCaller, runId: string = runFor(caller)) {
  const { userId, accountId, environment } = caller;
  const alpacaCreds = await resolveAlpacaCredentials(userId, environment);
  const ctx = {
    runId,
    userId,
    accountId,
    runMode: "PRINCIPAL_CHAT",
    runEnvironment: environment,
    groupId: (phase: string) => phase,
    alpacaCreds: alpacaCreds ?? undefined,
    watchlist: [],
    positionTickers: [],
    exclusionList: [],
    sectors: [],
    marketCapMin: null,
    marketCapMax: null,
    fromApp: { name: caller.clientName, answerWithinSec: ANSWER_WITHIN_SEC },
  };
  return { ...createResearchTools(ctx), submit_thesis: submitThesis(ctx), ...analystTools(caller) };
}

/** The tools this caller is offered: the list, without the ones that write, and any of use only with one of those, when it may only read. */
export function offeredTo(caller: Pick<McpCaller, "readOnly">): McpToolName[] {
  const allowed = (name: string) => !caller.readOnly || !writes(name);
  return (Object.keys(MCP_TOOLS) as McpToolName[]).filter((name) => allowed(name) && allowed(offeredTool(name).with ?? name));
}
