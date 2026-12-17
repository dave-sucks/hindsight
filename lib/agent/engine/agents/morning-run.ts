/**
 * The morning run's record (docs/plans/AGENT_ENGINE.md): one analyst's book,
 * walked at 10 AM on its run days (lib/inngest/functions/morning-research.ts)
 * or from the Run button (app/api/agent/[mode]/route.ts).
 *
 * Its instructions: morning-run.md, the same on every run (the regime's
 * rules in it; it imports the rules); the analyst it works for is sent
 * before it. The market's numbers and the Market Reviewer's digest are
 * up-front calls (get_market_context, get_writeups). Its context, read for the analyst: the
 * portfolio, its book, and the book's earnings and filings this week. Its message
 * is the schedule's kickoff, with the watched stocks at their buy price.
 */
import { MODES } from "@/lib/agent/modes";
import type { AgentRecord } from "../types";

/**
 * The schedule's kickoff: the start of the day, the cash when the portfolio
 * snapshot couldn't be read (else the snapshot says it), and the watched
 * stocks at their buy price this morning.
 */
export function morningKickoff(atBuy: readonly string[], cashUnread: number | null = null): string {
  return [
    "It's the start of the trading day.",
    ...(cashUnread != null ? [`The portfolio snapshot couldn't be read: cash is $${Math.round(cashUnread).toLocaleString()}.`] : []),
    ...(atBuy.length ? [`Watched stocks at their buy price this morning: ${atBuy.join(", ")}.`] : []),
  ].join("\n\n");
}

export const MORNING_RUN: AgentRecord = {
  id: "morning_run",
  name: "Morning run",
  does: "Walks one analyst's book and answers each stock on its work list: a trade (it waits for you), a trigger moved, or a note; then a few plain lines on what it did.",
  runsWhen: "10:00 AM ET on each analyst's run days, or when you press Run.",
  messageFrom: "The schedule's kickoff (lib/inngest/functions/morning-research.ts, or the Run button): the start of the day, and the watched stocks at their buy price.",
  subject: "analyst",
  model: MODES["research-run"].model,
  maxSteps: MODES["research-run"].maxSteps,
  // The analyst opens the instructions: in the first message, MU's review stopped lowering its conviction (3 of 3 runs to 0 of 3).
  instructions: ["the_analyst", "morning-run.md"],
  // No 8 PM portfolio digest: it retells the live snapshot above it, a day older (expert review 2.3).
  // Its playbooks in full, as the trigger run gets them: a run that reads each watch as it trades today and picks the playbook
  // that fits it reads each one's buy (0 of 247 trigger runs opened one from the index, docs/plans/MISSING_PLAYBOOKS_2026-12-09.md).
  // The analyst block already names them, so no index (the Dec 9 PEAD request had those names twice).
  // The other analysts after its own playbooks: a watch whose setup is a trade on another analyst's playbook, and on none
  // of its own, is handed to that analyst (hub row 1.16-8: PANW's Dec 3 gap, a Tech Leaders trade on a PEAD Specialist watch).
  context: ["analyst_room", "portfolio", "the_book", "this_week", "playbooks", "other_analysts", "message"],
  // The market's numbers and the 9:00 Market Reviewer's digest, read before its first step.
  calls: [
    { tool: "get_market_context", input: {} },
    { tool: "get_writeups", input: { agent: "market_reviewer" } },
  ],
  tools: MODES["research-run"].toolAllowlist ?? [],
  output: "A note or a trade proposal on each stock on its work list (its runner checks the list when it stops), then a few plain lines on what it did.",
};
