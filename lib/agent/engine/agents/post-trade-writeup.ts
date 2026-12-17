/**
 * The post-trade write-up's record (docs/plans/AGENT_ENGINE.md): a trigger
 * set to Auto made or tried a trade with no analyst deciding, and this agent
 * writes the note you read on it (lib/inngest/functions/tactical-run.ts runs
 * it, lib/proposals/auto-writeup.ts puts its note on the trade). It cannot
 * trade.
 *
 * Its instructions: post-trade-writeup.md, the same on every run (it imports
 * the rules); the analyst is sent before it. The market's numbers are an
 * up-front call (get_market_context). Its context: the stock (its table line, its chart line and its thesis's row) and
 * its playbook. Its message is the trade, from the trigger check.
 */
import { MODES } from "@/lib/agent/modes";
import { THESIS_STATUSES } from "@/lib/thesis-status";
import type { AgentRecord } from "../types";

export const POST_TRADE_WRITEUP: AgentRecord = {
  id: "post_trade_writeup",
  name: "Post-trade write-up",
  does: "Writes the note you read on a trade an Auto trigger made: what is going on with the company and the stock, and whether it agrees with the trade.",
  runsWhen: "Right after a trigger set to Auto makes or tries a trade.",
  messageFrom: "The trigger check (lib/inngest/functions/tactical-run.ts): the trigger that fired and the trade it made or tried. It ends when the facts end: the job is in its instructions.",
  subject: "thesis",
  model: MODES["tactical"].model,
  maxSteps: MODES["tactical"].maxSteps,
  instructions: ["post-trade-writeup.md"],
  // The stock's playbook: the trade came from one of its triggers, and the note says the case for it (the Dec 9 playbook review, F11).
  // No room: the trade is made and it can't trade (positions design, PR 9).
  context: ["the_playbook", "message"],
  // Its analyst, the market's numbers, the stock at a row's depth, at any status (a full sale retires it before its write-up), then its trades, each with its reason and how it ended.
  calls: [
    { tool: "get_analysts", input: { analyst: { fromRun: "analystId" } } },
    { tool: "get_market_context", input: {} },
    { tool: "get_stocks", input: { ids: [{ fromRun: "thesisId" }], status: [...THESIS_STATUSES], detail: "row" } },
    { tool: "get_trades", input: { ticker: { fromRun: "ticker" }, stage: "all", detail: "full" } },
  ],
  // The trade is made, and it writes up this one stock: a read of the stock and the news, and its note. The rest of the
  // trigger run's list was called 0 times in 18 runs (docs/plans/TOOLS.md §3, 2026-12-10).
  tools: ["get_stocks", "web_search", "write_note"],
  output: "One write_note on the stock, which becomes the reason on the trade.",
};
