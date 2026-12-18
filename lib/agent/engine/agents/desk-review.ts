/**
 * The desk review: the fund manager's monthly look at how the desk is set up.
 * On the 1st of each month, one run per traded book, it reads the market, the
 * whole book, each analyst, each playbook and what we lack, and suggests one
 * or two changes to the setup (suggest_change), each with a button to where
 * the owner makes it. It never trades and changes nothing; the look back
 * reviews the stocks and the trades each week, and it reads the month's.
 *
 * Its instructions: desk-review.md, which imports the rules. Its up-front
 * calls: the analysts with the stocks each may cover, the market with the
 * industries, the account, the positions sold by analyst and by playbook,
 * the month's look backs and its own last write-up. The schedule writes it
 * no message: the date line is its start.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

export const DESK_REVIEW: RunnableRecord = {
  id: "desk_review",
  name: "Desk review",
  does: "The fund manager's monthly look at how the desk is set up: the market, how the money is split, each analyst and playbook, the discovery agents and what we lack. It suggests one or two changes, each with a button to where you make it, and never trades or changes anything.",
  messageFrom: "The schedule, which writes it no message: the date line is its start.",
  subject: "account",
  // The Portfolio Manager's model, the morning runs'.
  model: MODES["research-run"].model,
  maxSteps: 40,
  // 30 seconds inside the 800 the function it runs in may take (app/api/inngest/route.ts).
  timeoutMs: 770_000,
  instructions: ["desk-review.md"],
  // The analysts, the market with its industries, the account with the record by analyst and by playbook, the month's look backs (a month has at most five Fridays), its own last write-up.
  calls: [
    { tool: "get_analysts", input: { environment: { fromRun: "environment" } } },
    { tool: "get_market_context", input: { detail: "full" } },
    { tool: "get_positions", input: { group: "analyst" } },
    { tool: "get_positions", input: { group: "playbook" } },
    { tool: "get_writeups", input: { agent: "look_back", limit: 5 } },
    { tool: "get_writeups", input: { agent: "desk_review" } },
  ],
  tools: [
    "get_stocks",
    "get_trades",
    "get_positions",
    "get_analysts",
    "get_playbooks",
    "get_discovery",
    "get_settings",
    "get_writeups",
    "web_search",
    "suggest_change",
  ],
  output: "Its write-up, about 3,000 characters: the market, the book, each analyst, each playbook, what we lack, and its suggestions with last month's followed up, each finding with its numbers; and one or two suggested changes, each with a button to where you make it.",
  writeup: {},
};
