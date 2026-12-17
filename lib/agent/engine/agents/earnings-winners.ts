/**
 * Earnings winners (expert review 5.9-4): a discovery agent. Each trading
 * evening, after the screen table is built, it screens that day's reports in
 * one analyst's universe the way its report playbook tests them, ranks them
 * by the market's reaction, reads the top and sends the best few to the
 * Writer with a brief. It never buys.
 *
 * Its instructions: the analyst, then its own text. Its context: the
 * analyst's book (what it already holds or watches) and its playbooks,
 * each in its one text (the test it screens with). Its tools: the screen, the
 * calendar, one stock's data, its SEC filings (the release is the 8-K's
 * exhibit), the analyst's past theses on it, the web and the Writer's dispatch. Its message
 * is its schedule line's kickoff (lib/agent/engine/schedule.ts). Like every
 * discovery agent it is run by the one discovery run (lib/agent/discovery/run.ts)
 * for the analysts the owner has it feed, with his switch and limit.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

export const EARNINGS_WINNERS: RunnableRecord = {
  id: "discovery_earnings_winners",
  name: "Earnings winners",
  does: "Each trading evening, screens that day's reports in an analyst's universe for the ones the market took higher on heavy volume after a beat, reads the top of the list and sends the best few to the Writer with a brief. It never buys.",
  messageFrom: "The schedule (lib/agent/engine/schedule.ts): its kickoff.",
  subject: "analyst",
  // The morning runs' model.
  model: MODES["research-run"].model,
  maxSteps: 30,
  // 30 seconds inside the 800 the function it runs in may take (app/api/inngest/route.ts).
  timeoutMs: 770_000,
  instructions: ["discovery-earnings-winners.md"],
  context: ["the_book_lines", "message"],
  // The analyst it works for, then the playbooks its instructions are written for, in full: its test is the one it screens with.
  calls: [{ tool: "get_analysts", input: { analyst: { fromRun: "analystId" } } }, { tool: "get_playbooks", input: { names: ["PEAD"] } }],
  tools: ["get_stocks", "get_sec_filings", "web_search", "dispatch_thesis_research"],
  output: "Its write-up: how many of the day's reports passed the screen, each stock it sent and why, and why it passed the rest near the top.",
};
