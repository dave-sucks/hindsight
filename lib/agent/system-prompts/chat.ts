/**
 * The chat's request, from its record (lib/agent/engine/agents/chat.ts): its
 * instructions, the same at the portfolio level and pinned, and what rides on
 * your newest message: the date line and its up-front calls, made for it
 * (app/api/agent/[mode]/route.ts), or a replay's in hand. Its first message is
 * your conversation.
 */
import { CHAT } from "@/lib/agent/engine/agents/chat";
import { composeAgentRequest, composeNewest } from "@/lib/agent/engine/engine";
import type { BuiltNewest, BuiltRequest, MadeCall } from "@/lib/agent/engine/types";

/** The chat's instructions, each part named for the run's Context panel. */
export function chatRequest(environment: "PAPER" | "LIVE" = "PAPER"): BuiltRequest {
  return composeAgentRequest(CHAT, { now: new Date(), environment }, {});
}

/** What rides on your newest message: the date line, then the up-front calls made for it (a replay's in hand). */
export function chatNewest(now: Date, environment: "PAPER" | "LIVE" = "PAPER", calls: MadeCall[] = []): BuiltNewest {
  return composeNewest(CHAT, { now, environment }, { calls });
}

/** The chat's instructions as one string. */
export function buildPrincipalSystemPrompt(): string {
  return chatRequest().instructions;
}
