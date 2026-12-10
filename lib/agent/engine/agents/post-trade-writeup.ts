/**
 * The post-trade write-up's record (docs/plans/AGENT_ENGINE.md): a trigger
 * set to Auto made or tried a trade with no analyst deciding, and this agent
 * writes the note you read on it (lib/inngest/functions/tactical-run.ts runs
 * it, lib/proposals/auto-writeup.ts puts its note on the trade). It cannot
 * trade.
 *
 * Its instructions: post-trade-writeup.md, the same on every run (it imports
 * the rules); the analyst is sent before it. Its context: the market
 * numbers, the stock and its playbook. Its message is the trade, from the
 * trigger check.
 */
import { MODES } from "@/lib/agent/modes";
import type { AgentRecord } from "../types";

/** The trigger run's tools it doesn't get: the trade is made, and it writes up this one stock. */
const NOT_ITS_TOOLS: ReadonlySet<string> = new Set(["place_trade", "sell", "add", "withdraw_trade", "propose_move", "dispatch_thesis_research", "wait_for_thesis_refresh"]);

export const POST_TRADE_WRITEUP: AgentRecord = {
  id: "post_trade_writeup",
  name: "Post-trade write-up",
  does: "Writes the note you read on a trade an Auto trigger made: what is going on with the company and the stock, and whether it agrees with the trade.",
  runsWhen: "Right after a trigger set to Auto makes or tries a trade.",
  messageFrom: "The trigger check (lib/inngest/functions/tactical-run.ts): the trigger that fired and the trade it made or tried. It ends when the facts end: the job is in its instructions.",
  subject: "thesis",
  model: MODES["tactical"].model,
  maxSteps: MODES["tactical"].maxSteps,
  instructions: ["the_analyst", "post-trade-writeup.md"],
  // The stock's playbook: the trade came from one of its triggers, and the note says the case for it (the Dec 9 playbook review, F11).
  context: ["analyst_room", "market_numbers", "the_stock", "the_playbook", "message"],
  tools: (MODES["tactical"].toolAllowlist ?? []).filter((name) => !NOT_ITS_TOOLS.has(name)),
  output: "One write_note on the stock, which becomes the reason on the trade.",
};
