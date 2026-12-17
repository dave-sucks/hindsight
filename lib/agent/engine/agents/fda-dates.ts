/**
 * FDA dates (expert review 5.9-7): a discovery agent. Each Monday after the
 * close, it reads the FDA decisions the companies themselves have dated in
 * their 8-Ks, for the ones landing a little past where the analyst's run-up
 * playbook opens its buying window: far enough out that the run-up hasn't
 * started, near enough that the window opens in the next few weeks. It reads
 * each one (the filing, the drug, the cash, the chart) and sends the best
 * few to the Writer with a brief, so the watch and its triggers are written
 * before the window opens. It never buys.
 *
 * Built as Second review is (./second-look.ts): its instructions are the
 * analyst, then its own text; its context the analyst's book and its
 * playbooks, each in its one text (expert review 1.16-6; the buying
 * window is the run-up playbook's buy trigger, as the owner has it, never a
 * number in code); its tools the FDA calendar, one stock's data, its
 * SEC filings, the analyst's past theses on it, the web and the Writer's
 * dispatch. No screen: the calendar is its list, and one stock's data says
 * its size, whether it is in the analyst's universe and its chart. Its
 * message is its schedule line's kickoff (lib/agent/engine/schedule.ts). The
 * one discovery run (lib/agent/discovery/run.ts) runs it for the analysts the
 * owner has it feed, with his switch and limit.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

export const FDA_DATES: RunnableRecord = {
  id: "discovery_fda_dates",
  name: "FDA dates",
  does: "Each Monday after the close, reads the FDA decisions companies have dated in their filings for the ones landing just past where the analyst's run-up playbook starts buying, before the run-up; reads each one (the filing, the drug, the cash, the chart) and sends the best few to the Writer with a brief. It never buys.",
  messageFrom: "The schedule (lib/agent/engine/schedule.ts): its kickoff.",
  subject: "analyst",
  // The morning runs' model.
  model: MODES["research-run"].model,
  maxSteps: 30,
  // 30 seconds inside the 800 the function it runs in may take (app/api/inngest/route.ts).
  timeoutMs: 770_000,
  instructions: ["discovery-fda-dates.md"],
  context: ["the_book_lines", "message"],
  // The analyst it works for, then the playbooks its instructions are written for, in full: its test is the one it screens with.
  calls: [{ tool: "get_analysts", input: { analyst: { fromRun: "analystId" } } }, { tool: "get_playbooks", input: { names: ["PRE_CATALYST"] } }],
  tools: ["get_stocks", "get_sec_filings", "web_search", "dispatch_thesis_research"],
  output: "Its write-up: how many dated decisions landed in its stretch and how many of them are in the analyst's universe, each stock it sent and why, and why it passed the rest.",
};
