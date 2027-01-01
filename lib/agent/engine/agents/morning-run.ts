/**
 * The morning run's record (docs/plans/AGENT_ENGINE.md): one analyst's book,
 * walked at 10 AM on its run days (lib/inngest/functions/morning-research.ts)
 * or from the Run button (app/api/agent/[mode]/route.ts).
 *
 * Its instructions: morning-run.md, the same on every run (the regime's
 * rules in it; it imports the rules); the analyst it works for is sent
 * before it. Its up-front calls: its analyst, the market's numbers and the Market Reviewer's digest
 * (get_market_context, get_writeups), its playbooks, its book, its trades waiting for the owner, the week's headlines on
 * its work list, and the book's reports and filings this week. Another analyst's playbook it reads itself (get_analysts, get_playbooks). Its message
 * is the schedule's kickoff: its work list, the watched stocks at their buy price, and the rest of its watches.
 */
import { MODES } from "@/lib/agent/modes";
import { SITUATIONS } from "@/lib/agent/situations";
import type { AgentRecord } from "../types";

/**
 * The schedule's kickoff: the start of the day, every stock on the work list
 * with why it is there, the watched stocks at their buy price (the list
 * reads no chart, so one at a moving average can be missing from it), and
 * every other stock it watches, so the run knows each is its to answer.
 */
export function morningKickoff(workList: readonly string[], atBuy: readonly string[], otherWatches: readonly string[]): string {
  return [
    "It's the start of the trading day.",
    ...(workList.length ? [`Your work list this morning: ${workList.join("; ")}.`] : []),
    ...(atBuy.length ? [`Watched stocks at their buy price this morning: ${atBuy.join(", ")}.`] : []),
    ...(otherWatches.length ? [`Your other watches: ${otherWatches.join(", ")}.`] : []),
  ].join("\n\n");
}

/** The book's read of its stocks in a situation, at a row's depth: the morning run's second get_stocks call. */
export const BOOK_READ = { situation: Object.values(SITUATIONS).map((s) => s.name), detail: "row" } as const;

export const MORNING_RUN: AgentRecord = {
  id: "morning_run",
  name: "Morning run",
  does: "Walks one analyst's book and answers each stock on its work list: a trade (it waits for you), a trigger moved, or a note; then reads down the rest of its watches and says what it did with each.",
  runsWhen: "10:00 AM ET on each analyst's run days, or when you press Run.",
  messageFrom: "The schedule's kickoff (lib/inngest/functions/morning-research.ts, or the Run button): the start of the day, its work list, the watched stocks at their buy price, and the rest of its watches.",
  subject: "analyst",
  model: MODES["research-run"].model,
  maxSteps: MODES["research-run"].maxSteps,
  instructions: ["morning-run.md"],
  // No 8 PM portfolio digest: a day-old view of the account (expert review 2.3).
  // Its analyst, then its playbooks in full (a run that reads each watch as it trades today and picks the playbook that fits it
  // reads each one's buy: 0 of 247 trigger runs opened one from the index, docs/plans/MISSING_PLAYBOOKS_2026-12-09.md); the market's numbers and the 9:00 Market Reviewer's digest; its book: every stock a line, then its stocks in a situation
  // at a row's depth; then its trades waiting for the owner, each with its reason; then what came out on its stocks: the
  // week's headlines on the ones in a situation (a review looks back past the last session), the material and
  // serious filings of the last 7 days, and the reports of the last 5 sessions with their surprise against the estimates.
  calls: [
    { tool: "get_analysts", input: { analyst: { fromRun: "analystId" } } },
    { tool: "get_playbooks", input: { analyst: { fromRun: "analystId" } } },
    { tool: "get_market_context", input: {} },
    { tool: "get_writeups", input: { agent: "market_reviewer" } },
    { tool: "get_stocks", input: { analyst: { fromRun: "analystId" }, detail: "line" } },
    { tool: "get_stocks", input: { analyst: { fromRun: "analystId" }, ...BOOK_READ } },
    { tool: "get_trades", input: { analyst: { fromRun: "analystId" }, detail: "full" } },
    { tool: "get_news", input: { situation: BOOK_READ.situation, since: "7d", limit: 5 } },
    { tool: "get_sec_filings", input: { scope: "coverage", tier: "MATERIAL", days: 7 } },
    { tool: "get_stocks", input: { analyst: { fromRun: "analystId" }, ours: "only", filters: [{ column: "sessions_since_report", max: 4 }], sort_by: "eps_surprise" } },
  ],
  tools: MODES["research-run"].toolAllowlist ?? [],
  output: "A note or a trade proposal on each stock on its work list (its runner checks the list when it stops), then a few plain lines on what it did, each stock it watches among them.",
};
