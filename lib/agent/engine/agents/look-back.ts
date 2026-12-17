/**
 * The look back (expert review 12.1): the desk's weekly review. Fridays
 * after the close, one run per traded book (lib/agent/look-back/run.ts), it
 * reads what the desk did over the week and what happened after: the watches
 * that ran with no buy, every trade proposed and how the owner answered it,
 * the stocks passed on or dropped, each analyst's and each playbook's record,
 * and what ran that nothing of ours covers. It tells the owner what to
 * change, as suggested chats. It never trades and changes no trigger.
 *
 * Its instructions: look-back.md, which imports the rules. Its up-front
 * calls: the analysts, a line each; the market (its numbers, then the industry
 * funds against the S&P); its own last write-up (the Portfolio Manager's and
 * older ones are get_writeups'); our stocks (the stock table). The schedule writes it no message: the date line is its start.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

export const LOOK_BACK: RunnableRecord = {
  id: "look_back",
  name: "Look back",
  does: "The desk's weekly review: reads what the desk did and what happened after (the watches that ran with no buy, every trade proposed and how you answered it, the stocks passed on, each analyst's and playbook's record, what ran that nothing of ours covers) and tells you what to change, as suggested chats. It never trades.",
  messageFrom: "The schedule, which writes it no message: the date line is its start.",
  subject: "account",
  // The Portfolio Manager's model, the morning runs'.
  model: MODES["research-run"].model,
  maxSteps: 40,
  // 30 seconds inside the 800 the function it runs in may take (app/api/inngest/route.ts).
  timeoutMs: 770_000,
  instructions: ["look-back.md"],
  context: ["message"],
  // The analysts, the market, its own last write-up, then the book: every stock we hold and watch, a line each.
  calls: [
    { tool: "get_analysts", input: { environment: { fromRun: "environment" } } },
    { tool: "get_market_context", input: { detail: "full" } },
    { tool: "get_writeups", input: { agent: "look_back" } },
    { tool: "get_stocks", input: { detail: "line" } },
  ],
  tools: [
    "get_trades",
    "get_positions",
    "get_stocks",
    "get_writeups",
    "get_analysts",
    "read_knowledge_library",
    "web_search",
    "dispatch_thesis_research",
    "write_note",
    "suggest_chat",
  ],
  output: "Its write-up, about 2,000 characters: what to change, the week's findings that matter most (what it made or cost against the S&P, what it missed) and the stocks to act on now, each finding with its numbers; and at most two suggested chats, each a message you can send the chat with one click.",
  writeup: {},
};
