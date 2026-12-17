/**
 * The chat's record (docs/plans/AGENT_ENGINE.md): your conversation with
 * the desk, at the portfolio level or pinned to one analyst
 * (app/api/agent/[mode]/route.ts, mode "principal"). `chatRequest` and
 * `chatNewest` (lib/agent/system-prompts/chat.ts) build its texts.
 *
 * Its instructions: chat.md, the same on every run (it says what both scopes
 * mean; it imports the rules). It is a conversation: its first message is
 * yours, and the date line and its up-front calls ride on each message you
 * send: the analyst (pinned) or every analyst a line, the account, the stocks
 * we hold a line each, the market's numbers and the morning's digest.
 */
import { MODES } from "@/lib/agent/modes";
import type { AgentRecord } from "../types";

export const CHAT: AgentRecord = {
  id: "chat",
  name: "Chat",
  does: "Answers you: explains, researches, finds stocks, sends them to the Writer, edits triggers, writes notes and proposes trades (each waits for you).",
  runsWhen: "When you write to it, at the portfolio level or pinned to one analyst.",
  messageFrom: "You: the conversation. The date line and its up-front calls ride on each message you send.",
  subject: "chat",
  model: MODES["principal"].model,
  maxSteps: MODES["principal"].maxSteps,
  tools: MODES["principal"].toolAllowlist ?? [],
  instructions: ["chat.md"],
  // On each message you send. Pinned, the analyst in full and its holdings; at the portfolio level, every analyst a line and
  // every holding. The account; the market's numbers; the 9:00 Market Reviewer's digest. Not the 8 PM digest: it restates
  // live facts (the waiting trades) as they were last evening; get_writeups reads it.
  calls: [
    { tool: "get_analysts", input: { analyst: { fromRun: "analystId" } } },
    { tool: "get_positions", input: {} },
    { tool: "get_stocks", input: { analyst: { fromRun: "analystId" }, status: ["HOLDING"], detail: "line" } },
    { tool: "get_market_context", input: {} },
    { tool: "get_writeups", input: { agent: "market_reviewer" } },
  ],
  conversation: true,
  output: "Its reply to you, and whatever its tools did: a note, a trigger edit, a stock sent to the Writer, a trade proposal (each waits for you).",
};
