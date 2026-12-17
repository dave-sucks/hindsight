/**
 * The look back (expert review 12.1): the desk's weekly review. Fridays
 * after the close, one run per traded book (lib/agent/look-back/run.ts), it
 * reads what the desk did over the week and what happened after: the watches
 * that ran with no buy, every trade proposed and how the owner answered it,
 * the stocks passed on or dropped, each analyst's and each playbook's record,
 * and what ran that nothing of ours covers. It tells the owner what to
 * change, as suggested chats. It never trades and changes no trigger.
 *
 * Its instructions: look-back.md, which imports the rules. Its context: the
 * market (its numbers, then the industry funds against the S&P) and the
 * portfolio, each analyst's line, our stocks (the stock table), its own and
 * the Portfolio Manager's last write-ups (older ones, any agent's, are
 * get_writeups') and the hunters' picks with their grades. The schedule writes it no message: the date line is its start.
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
  context: ["market_numbers", "industries", "portfolio", "the_book", "manager_writeup", "look_back_writeup", "discovery_picks", "message"],
  // The analysts, a line each, read before the model starts.
  calls: [{ tool: "get_analysts", input: { environment: { fromRun: "environment" } } }],
  tools: [
    "get_trades",
    "get_positions",
    "get_theses",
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
