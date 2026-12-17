/**
 * The Writer's record (docs/plans/AGENT_ENGINE.md): it researches a new stock
 * or a stock we watch and writes its thesis and its watch triggers
 * (lib/agent/run-thesis-writer.ts runs it). A stock we own is refreshed by
 * its own agent, the Holding refresh (./holding-refresh.ts); the research
 * rules both follow are one file each imports (./research-rules.md).
 *
 * Its instructions: writer.md, which imports the rules and the research
 * rules; the analyst (before it) and the analyst's playbooks, each with its
 * record (after it), are context sent with them. Its message, the sender's
 * brief (why it was sent, what the sender found, whose idea it was), comes
 * right after the date line; then its context: the market numbers, the stock
 * (on a refresh) and the stock's data, its returns a
 * section of it.
 */
import { MODES } from "@/lib/agent/modes";

import { FILINGS_DAYS } from "@/lib/agent/thesis-research/format-data-block";
import type { AgentRecord, FirstMessagePart, UpFrontCall } from "../types";

/** How many web searches one research call may make (research-rules.md says the same number; a test checks it). */
export const WEB_SEARCH_MAX_USES = 4;

/**
 * The first message, the same for both Writer agents: the sender's brief right
 * after the date line, then the reads. Measured on sndk-writer-watch (10 runs
 * each): the brief before the stock's data kept the view 9 times of 10, as the
 * old message did; the brief last, 3 times. No room: neither buys, and on a
 * holding it says nothing (positions design, PR 9).
 */
export const WRITER_CONTEXT: readonly FirstMessagePart[] = ["message", "market_numbers"];

/**
 * What both Writer agents read before they start: the stock in full (its row on a refresh, its data and chart, its
 * financials and returns, its reports, the event date on file, Wall Street, the insiders), then its filings past one
 * quarter, so the latest earnings release and 10-Q are among them. The save prices the playbook's triggers from the
 * same read.
 */
export const WRITER_CALLS: readonly UpFrontCall[] = [
  { tool: "get_analysts", input: { analyst: { fromRun: "analystId" } } },
  { tool: "get_stocks", input: { tickers: [{ fromRun: "ticker" }], detail: "full" } },
  { tool: "get_sec_filings", input: { symbols: [{ fromRun: "ticker" }], days: FILINGS_DAYS } },
];

/** The last line of the sender's brief. */
export const WRITER_GO = "Research the stock, then call submit_thesis.";

export const WRITER: AgentRecord = {
  id: "writer",
  name: "Writer",
  does: "Researches a new stock or one we watch and writes its thesis: the view, the playbook (whose watch triggers the save writes at prices from the chart), and the claim every other agent reads; then, in the same run, tailors the triggers the save's reply lists.",
  runsWhen: "When a stock is sent to it: from the chat, a run or the Portfolio Manager.",
  messageFrom: "The sender's brief (dispatch_thesis_research, from the chat, a run or the Portfolio Manager): why it was sent, what the sender found, whose idea it was.",
  subject: "thesis",
  model: MODES["thesis-writer"].model,
  maxSteps: MODES["thesis-writer"].maxSteps,
  // The analyst's playbooks follow its document, as the trigger run's playbook does (moved there when the rules became its import; scored in PR 2).
  // The stock's situations end the instructions, as the trigger run's do: a promoted stock's text is its skill's, not the Writer's (expert review g-promotion-skill).
  instructions: ["writer.md", "playbooks", "the_playbook", "situations"],
  context: WRITER_CONTEXT,
  // The stock's data ends with the business's returns: the numbers a playbook's "Needs" is read against.
  calls: WRITER_CALLS,
  // submit_thesis is the Writer's own tool (makeSubmitThesisTool, lib/agent/run-thesis-writer.ts): it saves, and its reply is the stock's triggers as saved.
  // get_sec_filings reads the release and the 10-Q itself (`read`), so the thesis starts from the company's own numbers.
  // edit_triggers tailors the triggers in the same run, as every other agent edits them (ER-149: one loop, no second call).
  tools: ["web_search", "submit_thesis", "get_sec_filings", "edit_triggers"],
  searchesPerCall: WEB_SEARCH_MAX_USES,
  output: "Research (the latest earnings release and filings first), then submit_thesis with every field: the company, the belief, the opinion, the KPIs, the bull and bear cases and the playbook. The save writes the thesis and the playbook's watch triggers, and its reply lists them; edit_triggers tailors them, or one line says they fit.",
};
