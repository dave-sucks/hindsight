/**
 * The trigger run's record (docs/plans/AGENT_ENGINE.md): one stock, one fired
 * trigger, one decision: a trade (it waits for you), a trigger moved, or a
 * note on why nothing (lib/inngest/functions/tactical-run.ts runs it). A
 * trigger set to Auto makes its trade itself, and the post-trade write-up
 * (./post-trade-writeup.ts) writes the note on it.
 *
 * Its instructions: trigger-run.md, the same on every run (it imports the
 * rules). Sent with them: the analyst it works for before, the stock's
 * playbook after, then the analyst's playbooks in full. Its context: the market numbers, the stock at a row's depth (its situations and what each asks, its
 * triggers without their reasons, the belief by its first sentence, Activity since the last look: ER-139; the rest is
 * get_theses by name, as reading-stocks.md teaches), and its data and chart (the base, flag, swing, gap and report-day
 * lines every playbook's buy is priced from).
 * Its message is the fire, from the trigger check.
 */
import { MODES } from "@/lib/agent/modes";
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
  // and what each asks are in its row.
  instructions: ["the_analyst", "trigger-run.md", "playbooks", "the_playbook"],
  // The market numbers; the stock's position is on its row, and code sizes a buy. The stock's data and chart after its
  // row (stock_data, pulled by the runner as After the buy's is).
  context: ["market_numbers", "the_stock_row", "stock_data", "message"],
  tools: MODES["tactical"].toolAllowlist ?? [],
  output: "One write_note on the stock (the reason on any trade it proposed), and at most one trade proposal.",
};
