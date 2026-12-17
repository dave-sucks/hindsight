/**
 * Leaders (expert review 5.9-6): a discovery agent. Each Friday after the
 * close, it screens one analyst's universe, in the sectors its strategy
 * hunts, for the stocks in a long uptrend near their highs, ranked by their
 * strength against the S&P: the week's list of leaders a growth trader
 * builds. It reads the top of the list and sends the best few to the Writer
 * with a brief. It never buys.
 *
 * Built as Second review is (./second-look.ts): its instructions are the
 * analyst, then its own text; its context the analyst's book and its
 * playbooks, each in its one text (the uptrend test it screens with is theirs:
 * the breakout's, the flag's and the pullback's); its tools the screen, one
 * stock's data, its SEC filings, the analyst's past theses on it, the web and
 * the Writer's dispatch. Its message is its schedule line's kickoff
 * (lib/agent/engine/schedule.ts). The one discovery run
 * (lib/agent/discovery/run.ts) runs it for the analysts the owner has it
 * feed, with his switch and limit.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

export const LEADERS: RunnableRecord = {
  id: "discovery_leaders",
  name: "Leaders",
  does: "Each Friday after the close, screens an analyst's universe, in the sectors its strategy hunts, for stocks in a long uptrend near their highs and ranks them by strength against the S&P; reads the top of the list and sends the best few leaders to the Writer with a brief. It never buys.",
  messageFrom: "The schedule (lib/agent/engine/schedule.ts): its kickoff.",
  subject: "analyst",
  // The morning runs' model.
  model: MODES["research-run"].model,
  maxSteps: 30,
  // 30 seconds inside the 800 the function it runs in may take (app/api/inngest/route.ts).
  timeoutMs: 770_000,
  instructions: ["discovery-leaders.md"],
  context: ["the_book_lines", "message"],
  // The analyst it works for, then the playbooks its instructions are written for, in full: its test is the one it screens with.
  calls: [{ tool: "get_analysts", input: { analyst: { fromRun: "analystId" } } }, { tool: "get_playbooks", input: { names: ["BASE_BREAKOUT", "MOMENTUM_FLAG", "MA_PULLBACK"] } }],
  tools: ["get_stocks", "get_sec_filings", "web_search", "dispatch_thesis_research"],
  output: "Its write-up: how many stocks in the analyst's sectors passed the uptrend test, each leader it sent and why, and why it passed the rest near the top.",
};
