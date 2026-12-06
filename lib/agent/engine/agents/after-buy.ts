/**
 * After the buy's record (docs/plans/AGENT_ENGINE.md): a buy or an add
 * filled, and this agent puts the holding's triggers on the stock, the
 * playbook's by reference, tailored to the thesis, and writes the trade's
 * note when nobody has (lib/proposals/after-buy.ts; lib/inngest/functions/after-buy-run.ts
 * runs it). It cannot trade.
 *
 * Its instructions: after-buy.md, the same on every run (it imports the
 * rules); the analyst is sent before it. Its context: the stock, its data
 * and chart, its playbook (its rules and its lines for a holding, each
 * marked on the stock or not), and what a buy on each of the analyst's
 * playbooks looks like. Its message
 * is the trade, from the fill.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

/** The ask that ends its message. */
export const AFTER_BUY_ASK =
  "Put the holding's triggers on with edit_triggers. Write the trade's note with write_note if it has none, or a note to the owner if the holding needs them. Then end with one line on what you put on and why. You can't trade on this run. You are running unattended — no human will respond.";

export const AFTER_BUY: RunnableRecord = {
  id: "after_buy",
  name: "After the buy",
  does: "Puts a new holding's triggers on right after a buy or an add fills: it files the holding under the playbook the buy actually was, puts that playbook's holding triggers on, each fitted to the thesis with its reason, and writes the trade's note when nobody wrote one, or a note to the owner when the holding needs them.",
  runsWhen: "Right after every buy or add fills: an approved proposal, a buy with approvals off, an Auto buy or add, and a buy from the Trade ticket.",
  messageFrom: "The fill (lib/proposals/after-buy.ts): what filled and at what price, the floor, the trigger that led to it and the trade's note, then the ask.",
  subject: "thesis",
  model: MODES["tactical"].model,
  maxSteps: MODES["tactical"].maxSteps,
  timeoutMs: (MODES["tactical"].maxDuration - 30) * 1000,
  instructions: ["the_analyst", "after-buy.md"],
  // How the playbook adds and what it does with the floor are its rules (gap g-style-rules-shared). What a buy on
  // each of the analyst's playbooks looks like, so it can file the holding under the playbook the buy actually was
  // (g-csco-wrong-playbook). Before expert review F1-29 it read every playbook in full and the market numbers.
  context: ["the_stock", "stock_data", "the_playbook", "playbook_buys", "message"],
  tools: ["get_stock_data", "get_earnings_data", "get_sec_filings", "get_catalyst_calendar", "web_search", "get_theses", "edit_triggers", "write_note"],
  output: "The holding's triggers, through edit_triggers; the trade's note when it had none, or a note to the owner when the holding needs them; then one closing line.",
};
