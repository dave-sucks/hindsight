/**
 * The Discovery agent's record (docs/plans/DISCOVERY.md): one analyst's
 * search for stocks it doesn't cover yet, sent to the Writer with a brief.
 * Its instructions: the analyst, its own text, then the analyst's playbooks
 * in full (each one's window and what confirms it, read as the Writer reads
 * them). Its context: the analyst's book, the market numbers, and what the
 * Portfolio Manager says the account needs. Its tools: the screens, the
 * catalyst calendar, the reads, and the Writer's dispatch. Its message is the
 * schedule's kickoff (lib/agent/engine/schedule.ts), and it runs only for an
 * analyst whose Discovery switch is on; lib/agent/discovery/run.ts makes its
 * tools for the analyst.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

/** The most stocks one run sends to the Writer; the tool refuses the next, and fewer when the analyst has fewer free slots. */
export const SENDS_A_RUN = 3;

export const DISCOVERY: RunnableRecord = {
  id: "discovery",
  name: "Discovery",
  does: "Finds stocks one analyst doesn't cover yet that fit its playbooks, at a moment they can act on, and sends the few best to the Writer with a brief.",
  messageFrom: "The schedule (lib/agent/engine/schedule.ts): its kickoff.",
  subject: "analyst",
  // The morning runs' model.
  model: MODES["research-run"].model,
  maxSteps: 30,
  // 30 seconds inside the 800 the function it runs in may take (app/api/inngest/route.ts).
  timeoutMs: 770_000,
  instructions: ["the_analyst", "discovery.md", "playbooks"],
  context: ["the_book", "market_numbers", "manager_writeup", "message"],
  tools: ["run_screen", "get_catalyst_calendar", "get_stock_data", "get_earnings_data", "web_search", "dispatch_thesis_research"],
  output: "Its write-up: each stock it sent to the Writer and why, the best it passed on and why, and what its lists lacked.",
};
