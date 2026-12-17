/**
 * The Holding refresh's record (docs/plans/AGENT_ENGINE.md): it re-researches
 * a stock we own and rewrites its thesis, keeping the holding's sale, trim
 * and add triggers current (lib/agent/run-thesis-writer.ts runs it on a
 * HOLDING thesis). A new stock or a watch goes to the Writer (./writer.ts);
 * the research rules both follow are one file each imports
 * (./research-rules.md).
 *
 * Its instructions: holding-refresh.md, which imports the rules and the
 * research rules; the analyst is sent before it, and the stock's playbook in
 * full and the analyst's playbooks in full after it, as the trigger run gets them, so it can say whether the holding
 * still fits and which playbook fits better (expert reviews 5.5, 2.5). Its
 * message is the Writer's; its context is the Writer's and the other
 * analysts in the book, and after its save, in the same run, it may propose moving the stock to
 * one of them (g-writer-move: CSCO, Dec 4, on the PEAD Specialist, belonged
 * with Tech Leaders' base breakout and no run could say so).
 */
import { MODES } from "@/lib/agent/modes";
import { WEB_SEARCH_MAX_USES, WRITER_CALLS, WRITER_CONTEXT } from "./writer";
import type { AgentRecord } from "../types";

export const HOLDING_REFRESH: AgentRecord = {
  id: "holding_refresh",
  name: "Holding refresh",
  does: "Re-researches a stock we own and rewrites its thesis: the belief, the opinion, the KPIs, and its sale, trim and add triggers, edited by id.",
  runsWhen: "When a stock we own is sent for a refresh: from the chat, a run or the Portfolio Manager.",
  messageFrom: "The sender's brief (dispatch_thesis_research, from the chat, a run or the Portfolio Manager): why it was sent, what the sender found, whose idea it was.",
  subject: "thesis",
  model: MODES["thesis-writer"].model,
  maxSteps: MODES["thesis-writer"].maxSteps,
  // The stock's playbook in full, its lines for a holding each marked on the stock or not, which it can put back by reference;
  // then the analyst's playbooks in full, the stock's own named, as the trigger run gets them (the analyst block already
  // names them, so no index). Shown each playbook's buy checklist as a holding's, MU, NVDA and CSCO were filed under none
  // on Dec 4 (g-holding-none): each one's text now has its lines for a stock we hold apart from its buy.
  instructions: ["holding-refresh.md", "playbooks", "the_playbook"],
  // The other analysts last: where the stock belongs when none of its own analyst's playbooks fits (g-writer-move).
  context: [...WRITER_CONTEXT, "other_analysts"],
  // The trade we're in: the stock's trades, each with its playbook, its reason and how it ended.
  calls: [...WRITER_CALLS, { tool: "get_trades", input: { ticker: { fromRun: "ticker" }, stage: "all", detail: "full" } }],
  // get_sec_filings reads the release and the 10-Q itself (`read`), so the thesis starts from the company's own numbers;
  // get_market_context says whether a move was the stock's or the market's.
  // In the same run (ER-149), after its save: edit_triggers where the research changed a trigger, and propose_move
  // when another analyst's playbook fits and none of its own does.
  tools: ["web_search", "submit_thesis", "get_sec_filings", "get_market_context", "edit_triggers", "propose_move"],
  searchesPerCall: WEB_SEARCH_MAX_USES,
  output: "Research (the latest earnings release and filings first), then submit_thesis with what changed: a field left out keeps what is saved. The save writes the thesis and its reply lists the holding's triggers; edit_triggers changes one the research changed.",
};
