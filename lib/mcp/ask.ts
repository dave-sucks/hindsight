/**
 * The owner's yes over MCP (lib/agent/owners-yes.ts has the chat's). A call his setting keeps for him comes back as a
 * question; the app shows it to him and sends the same call again with his answer. Nothing is kept here between the
 * two, so the question travels sealed with the call it was asked for and the stock as it stood, and his answer counts
 * for that call, once: the change it lets through is a line on the stock's Activity, so the same answer sent again
 * finds another stock and he is asked again.
 */
import { createHash } from "node:crypto";
import { CLIENT_CAPABILITIES_META_KEY, createRequestStateCodec, inputRequired, inputResponse, type ClientCapabilities, type InputRequiredResult, type ServerContext } from "@modelcontextprotocol/server";
import type { OwnersAsk } from "@/lib/agent/owners-yes";
import { derivedKey } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import type { McpCaller } from "./context";

/** The answer's key in the app's reply. */
const ANSWER = "owner";
const CHOICE = { type: "object" as const, properties: { answer: { type: "string" as const, title: "Your answer", enum: ["Approve", "Deny"] } }, required: ["answer"] };

/** Whether this app can put a question to the owner: it says so with each call, on the protocol's newest revision only. */
function canAsk(ctx: ServerContext): boolean {
  const sent = ctx.mcpReq.envelope as Record<string, ClientCapabilities | undefined> | undefined;
  const asks = sent?.[CLIENT_CAPABILITIES_META_KEY]?.elicitation;
  // Naming neither kind means a form, as before there were two.
  return !!asks && (!!asks.form || !asks.url);
}

function sealingKey() {
  try {
    return derivedKey("mcp owner's yes");
  } catch {
    return null;
  }
}

/** The same value for the same call and question on the stock as it stands, whatever order the app sends the fields back in. */
async function sealOf(tool: string, input: unknown, ask: OwnersAsk): Promise<string> {
  const thesisId = (input as { thesis_id?: unknown } | null)?.thesis_id;
  const lines = typeof thesisId === "string" ? await prisma.thesisUpdate.count({ where: { thesisId } }) : null;
  const sorted = (_key: string, v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
  return createHash("sha256").update(JSON.stringify([tool, input, ask, lines], sorted)).digest("base64url");
}

/** The owner's answer to this call's question: yes, no, the question to send him, or "can't ask". */
export async function ownersAnswer(ask: OwnersAsk, call: { tool: string; input: unknown }, caller: McpCaller, ctx: ServerContext): Promise<"yes" | "no" | "cant" | InputRequiredResult> {
  // With no key to seal the question, his answer couldn't be trusted, so it isn't asked.
  const key = canAsk(ctx) ? sealingKey() : null;
  if (!key) return "cant";
  const codec = createRequestStateCodec<string>({ key, bind: () => [caller.connectionId, caller.accountId, caller.environment].join("|") });
  const seal = await sealOf(call.tool, call.input, ask);
  const sent = ctx.mcpReq.requestState<unknown>();
  const asked = typeof sent === "string" ? await codec.verify(sent, ctx).catch(() => null) : null;
  const said = inputResponse(ctx.mcpReq.inputResponses, ANSWER);
  if (asked === seal && said.kind === "elicit") {
    if (said.action !== "accept" || said.content?.answer === "Deny") return "no";
    if (said.content?.answer === "Approve") return "yes";
  }
  // Not asked yet, or the call or its question is no longer the one he answered.
  return inputRequired({
    inputRequests: { [ANSWER]: inputRequired.elicit({ message: ask.why ? `${ask.ask}\n\n${ask.why}` : ask.ask, requestedSchema: CHOICE }) },
    requestState: await codec.mint(seal, ctx),
  });
}
