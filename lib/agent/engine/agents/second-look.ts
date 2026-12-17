/**
 * Second review (expert review 5.9-5): a discovery agent. Each Monday after the
 * close, it screens one analyst's universe for the stocks that reported a few
 * weeks ago, passed its report playbook's test on the report day, and have
 * since pulled back to a rising average the way its pullback playbook buys:
 * the post-earnings drift's second entry. It reads the top of the list and
 * sends the best few to the Writer with a brief. It never buys.
 *
 * Built as Earnings winners is (./earnings-winners.ts): its instructions are
 * the analyst, then its own text; its context the analyst's book and its
 * playbooks, each in its one text (both tests it screens with: the report's and
 * the pullback's); its tools the screen, one stock's data, its SEC filings,
 * the analyst's past theses on it, the web and the Writer's dispatch. Its
 * message is its schedule line's kickoff (lib/agent/engine/schedule.ts). The
 * one discovery run (lib/agent/discovery/run.ts) runs it for the analysts the
 * owner has it feed, with his switch and limit.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

export const SECOND_LOOK: RunnableRecord = {
  id: "discovery_second_look",
  name: "Second look",
  does: "Each Monday after the close, screens an analyst's universe for stocks that reported a few weeks ago with a strong report day and have since pulled back to a rising average, the drift's second entry; reads the top of the list and sends the best few to the Writer with a brief. It never buys.",
  messageFrom: "The schedule (lib/agent/engine/schedule.ts): its kickoff.",
  subject: "analyst",
  // The morning runs' model.
  model: MODES["research-run"].model,
  maxSteps: 30,
  // 30 seconds inside the 800 the function it runs in may take (app/api/inngest/route.ts).
  timeoutMs: 770_000,
  instructions: ["discovery-second-look.md"],
  context: ["the_book_lines", "message"],
  // The analyst it works for, then the playbooks its instructions are written for, in full: its test is the one it screens with.
  calls: [{ tool: "get_analysts", input: { analyst: { fromRun: "analystId" } } }, { tool: "get_playbooks", input: { names: ["PEAD", "MA_PULLBACK"] } }],
  tools: ["get_stocks", "get_sec_filings", "web_search", "dispatch_thesis_research"],
  output: "Its write-up: how many recent reports passed both tests and sat on their average, each stock it sent and why, and why it passed the rest near the top.",
};
