/**
 * The trigger run's record (docs/plans/AGENT_ENGINE.md): one stock, one fired
 * trigger, one decision: a trade (it waits for you), a trigger moved, or a
 * note on why nothing (lib/inngest/functions/tactical-run.ts runs it). A
 * trigger set to Auto makes its trade itself, and the post-trade write-up
 * (./post-trade-writeup.ts) writes the note on it.
 *
 * Its instructions: trigger-run.md, the same on every run (it imports the
 * rules). Sent with them: the analyst it works for before, the stock's
 * playbook after, then the analyst's playbooks in full, and the stock's situations last, because among the facts
 * they were followed less (the NVDA declined sale went from 6 of 6 to 3 of 6,
 * docs/plans/AGENT_ENGINE.md). The market's numbers are an up-front call (get_market_context). Its context: the stock at a row's depth (its triggers without
 * their reasons, the belief by its first sentence, Activity since the last look: ER-139; the rest is get_stocks by
 * name, as reading-stocks.md teaches), and its
 * data and chart (the base, flag, swing, gap and report-day lines every playbook's buy is priced from).
 * Then the other analysts in the book, so a stock that is another analyst's trade can be handed to it (hub row 1.16-8).
 * Its message is the fire, from the trigger check.
 */
import { MODES } from "@/lib/agent/modes";
import { THESIS_STATUSES } from "@/lib/thesis-status";
import type { AgentRecord } from "../types";

export const TRIGGER_RUN: AgentRecord = {
  id: "trigger_run",
  name: "Trigger run",
  does: "Decides on one stock when one of its triggers fires: a trade (it waits for you), a trigger moved, or a note on why nothing.",
  runsWhen: "Every 5 minutes in market hours and at the 4:20 PM close check, when a trigger set to Send to Agent fires.",
  messageFrom: "The trigger check (lib/inngest/functions/tactical-run.ts): the trigger that fired, the price it fired at and the fire's facts. It ends when the facts end: the job is in its instructions.",
  subject: "thesis",
  model: MODES["tactical"].model,
  maxSteps: MODES["tactical"].maxSteps,
  // The analyst's playbooks in full, the stock's own named, so a run that asks which one fits what the stock is forming
  // today reads each one's buy: 0 of 247 trigger runs since Nov 1 opened one from the index
  // (docs/plans/MISSING_PLAYBOOKS_2026-12-09.md). Then the stock's own playbook, its lines for where the stock is (a
  // holding's on a holding, so a fire on one is judged against the plan written for it: MU's add fire, Dec 1, unit
  // 5.4), each marked on the stock or not; a stock with none is told so (expert review 2.5-1). The stock's situations
  // end the instructions: what is the stock's goes after what is shared, so the shared part caches (docs/plans/TOOLS.md).
  instructions: ["trigger-run.md", "playbooks", "the_playbook", "situations"],
  // No digest, no portfolio snapshot (the account is the Portfolio Manager's, ER-189). The stock's position is on its row, the room first (it moves between two runs); code sizes a buy.
  // The other analysts after the stock: a stock whose setup is a trade on another analyst's playbook, and on none of its
  // own, belongs with that analyst (hub row 1.16-8: PANW's Dec 3 gap, a Tech Leaders trade on a PEAD Specialist watch).
  context: ["other_analysts", "message"],
  // The stock in full (its row, then its data and chart: the base, flag, swing, gap and report-day lines every playbook's buy
  // is priced from), at any status: a sale's fill retires it. Then its trades, waiting and answered, with the owner's words.
  calls: [
    { tool: "get_analysts", input: { analyst: { fromRun: "analystId" } } },
    { tool: "get_market_context", input: {} },
    { tool: "get_stocks", input: { ids: [{ fromRun: "thesisId" }], status: [...THESIS_STATUSES], detail: "full" } },
    { tool: "get_trades", input: { ticker: { fromRun: "ticker" }, stage: "all" } },
  ],
  tools: MODES["tactical"].toolAllowlist ?? [],
  output: "One write_note on the stock (the reason on any trade it proposed), and at most one trade proposal.",
};
