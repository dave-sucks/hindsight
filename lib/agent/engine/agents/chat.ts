/**
 * The chat's record (docs/plans/AGENT_ENGINE.md): your conversation with
 * the desk, at the portfolio level or pinned to one analyst
 * (app/api/agent/[mode]/route.ts, mode "principal"). `chatRequest` and
 * `chatNewest` (lib/agent/system-prompts/chat.ts) read its texts.
 *
 * Its instructions: chat.md, the same on every run (it says what both scopes
 * mean; it imports the rules); then the analyst, pinned, or each analyst's
 * room at the portfolio level. It is a conversation: its first message is
 * yours, and the date line and its context ride on each message you send:
 * the portfolio, and pinned, the analyst's stocks. The market and the
 * digest are its tools' (get_market_context, get_writeups).
 */
import { MODES } from "@/lib/agent/modes";
import type { AgentRecord } from "../types";

export const CHAT: AgentRecord = {
  id: "chat",
  name: "Chat",
  does: "Answers you: explains, researches, finds stocks, sends them to the Writer, edits triggers, writes notes and proposes trades (each waits for you).",
  runsWhen: "When you write to it, at the portfolio level or pinned to one analyst.",
  messageFrom: "You: the conversation. The date line and its context ride on each message you send.",
  subject: "chat",
  model: MODES["principal"].model,
  maxSteps: MODES["principal"].maxSteps,
  tools: MODES["principal"].toolAllowlist ?? [],
  // The analyst ends the instructions, after the fixed text: pinned, the analyst; at the portfolio level, the analysts, a line each.
  instructions: ["chat.md", "the_analyst"],
  // On each message you send: the portfolio, and pinned, the analyst's stocks as its morning run reads them; at the portfolio level, the account's stock table. Not the 8 PM digest: it restates live facts (the waiting trades) as they were last evening; get_writeups reads it.
  context: ["portfolio", "the_book"],
  conversation: true,
  output: "Its reply to you, and whatever its tools did: a note, a trigger edit, a stock sent to the Writer, a trade proposal (each waits for you).",
};
