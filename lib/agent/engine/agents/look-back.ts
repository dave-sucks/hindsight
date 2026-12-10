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
 * market and the portfolio, each analyst's room, our stocks (the stock
 * table), the industries against the S&P, the account agents' last write-ups
 * (its own and the Portfolio Manager's) and the hunters' picks with their
 * grades. The schedule writes it no message: the date line is its start.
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
  context: ["market_numbers", "portfolio", "the_analyst", "the_book", "industries", "account_writeups", "discovery_picks", "message"],
  tools: [
    "list_proposals",
    "read_trade_results",
    "get_theses",
    "get_stock_data",
    "read_analyst_config",
    "list_analysts",
    "read_knowledge_library",
    "web_search",
    "screen_stocks",
    "dispatch_thesis_research",
    "write_note",
    "suggest_chat",
  ],
  output: "Its write-up: what the desk did this week, what it made or cost against the S&P, what it missed, and what to change, each finding with its numbers; and at most two suggested chats, each a message you can send the chat with one click.",
};
