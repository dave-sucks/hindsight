/**
 * Quality bench (expert review 5.9-8): a discovery agent. On the first of
 * each month after the close, it refreshes one analyst's bench of quality
 * compounders: the businesses a long-term growth investor wants to own
 * (returns on capital, cash, margins that hold, growth that lasts), in a
 * long uptrend, that the analyst doesn't cover yet. It reads the best of
 * them (the business and its moat, its filed years, the web) and sends the
 * few worth a full look to the Writer with a brief. It never buys.
 *
 * Built as Leaders is (./leaders.ts): its instructions are the analyst, then
 * its own text; its context the analyst's book and its playbooks, each in
 * its one text (expert review 1.16-6: the test of the business is the
 * compounder playbook's, and where the price must be is its buy's, never
 * a number in code); its tools the screen, one stock's data, its SEC filings,
 * the analyst's past theses on it, the web and the Writer's dispatch. Its
 * message is its schedule line's kickoff (lib/agent/engine/schedule.ts). The
 * one discovery run (lib/agent/discovery/run.ts) runs it for the analysts the
 * owner has it feed, with his switch and limit.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

export const QUALITY_BENCH: RunnableRecord = {
  id: "discovery_quality_bench",
  name: "Quality bench",
  does: "On the first of each month after the close, screens an analyst's universe for the businesses that pass its compounder playbook's test (returns on capital, cash, margins, growth) and sit above a rising long average, ranked by their returns; reads the best (the business, its moat, its filed years, the web) and sends the few worth a full look to the Writer with a brief. It never buys.",
  messageFrom: "The schedule (lib/agent/engine/schedule.ts): its kickoff.",
  subject: "analyst",
  // The morning runs' model.
  model: MODES["research-run"].model,
  maxSteps: 30,
  // 30 seconds inside the 800 the function it runs in may take (app/api/inngest/route.ts).
  timeoutMs: 770_000,
  instructions: ["discovery-quality-bench.md"],
  context: ["the_book_lines", "message"],
  // The analyst it works for, then the playbooks its instructions are written for, in full: its test is the one it screens with.
  calls: [{ tool: "get_analysts", input: { analyst: { fromRun: "analystId" } } }, { tool: "get_playbooks", input: { names: ["COMPOUNDER_ACCUMULATION"] } }],
  tools: ["get_stocks", "get_sec_filings", "web_search", "dispatch_thesis_research"],
  output: "Its write-up: how many stocks in the analyst's universe passed the test, each business it sent and why, and why it passed the rest near the top.",
};
