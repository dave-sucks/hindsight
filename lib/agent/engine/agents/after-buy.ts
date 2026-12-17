/**
 * After the buy's record (docs/plans/AGENT_ENGINE.md): a buy or an add
 * filled, and this agent puts the holding's triggers on the stock, the
 * playbook's by reference, tailored to the thesis, and writes the trade's
 * note when nobody has (lib/proposals/after-buy.ts; lib/inngest/functions/after-buy-run.ts
 * runs it). It cannot trade.
 *
 * Its instructions: after-buy.md, the same on every run (it imports the
 * rules); the analyst is sent before it. Its context: the stock, its data
 * and chart, its playbook in full (its lines for a holding each marked on
 * the stock or not), and the analyst's playbooks in full, the stock's own
 * named, as the trigger run gets them. Its message
 * is the trade, from the fill.
 */
import { MODES } from "@/lib/agent/modes";
import { THESIS_STATUSES } from "@/lib/thesis-status";
import type { RunnableRecord } from "../types";

export const AFTER_BUY: RunnableRecord = {
  id: "after_buy",
  name: "After the buy",
  does: "Puts a new holding's triggers on right after a buy or an add fills: it files the holding under the playbook the buy actually was, puts that playbook's holding triggers on, each fitted to the thesis with its reason, and writes the trade's note when nobody wrote one, or a note to the owner when the holding needs them.",
  runsWhen: "Right after every buy or add fills: an approved proposal, a buy with approvals off, an Auto buy or add, and a buy from the Trade ticket.",
  messageFrom: "The fill (lib/proposals/after-buy.ts): what filled and at what price, the floor, the trigger that led to it and the trade's note. It ends when the facts end: the job is in its instructions.",
  subject: "thesis",
  model: MODES["tactical"].model,
  maxSteps: MODES["tactical"].maxSteps,
  timeoutMs: (MODES["tactical"].maxDuration - 30) * 1000,
  instructions: ["after-buy.md"],
  // How the playbook adds and what it does with the floor are its rules (gap g-style-rules-shared). The analyst's playbooks
  // in full, the stock's own named, as the trigger run gets them, so it can file the holding under the playbook the buy
  // actually was (g-csco-wrong-playbook); the analyst block already names them, so no index. No room: a holding's says nothing.
  context: ["the_playbook", "playbooks", "message"],
  // The stock at a row's depth: its triggers with their reasons, its opinion, its KPIs and its price.
  calls: [{ tool: "get_analysts", input: { analyst: { fromRun: "analystId" } } }, { tool: "get_stocks", input: { ids: [{ fromRun: "thesisId" }], status: [...THESIS_STATUSES], detail: "row" } }],
  // The reads it called, and its two writes (docs/plans/TOOLS.md §3): the filings, the catalyst calendar, the theses and the
  // library went on 2026-12-10, with the stock, its data and its playbooks already up front.
  tools: ["get_stocks", "web_search", "edit_triggers", "write_note"],
  output: "The holding's triggers, through edit_triggers; the trade's note when it had none, or a note to the owner when the holding needs them; then one closing line.",
};
