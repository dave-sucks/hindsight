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
 * docs/plans/AGENT_ENGINE.md). Its context: the market numbers, the portfolio, the stock at a row's depth (its triggers without
 * their reasons, the belief by its first sentence, Activity since the last look: ER-139; the rest is get_theses by
 * name, as reading-stocks.md teaches), and its
 * data and chart (the base, flag, swing, gap and report-day lines every playbook's buy is priced from).
 * Then the other analysts in the book, so a stock that is another analyst's trade can be handed to it (hub row 1.16-8).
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
  // end the instructions: what is the stock's goes after what is shared, so the shared part caches (docs/plans/TOOLS.md).
  instructions: ["the_analyst", "trigger-run.md", "playbooks", "the_playbook", "situations"],
  // The market numbers, then the portfolio (positions design, PR 8): before a buy or an add a trader looks at the cash
  // and at how much of the account is already in the stock's industry, and the trade tool's reply said both only after
  // the call, too late when approvals are off. The digests stay out: they retell the snapshot a day older. The stock's
  // position is on its row, the analyst's room first (it moves between two runs), and code sizes a buy; the cash
  // check in the trade tools stays the hard stop.
  // The stock's data and chart after its row (stock_data, pulled by the runner as After the buy's is), so a run that asks which
  // playbook fits what the stock is forming reads the lines each one is priced from (docs/plans/MISSING_PLAYBOOKS_2026-12-09.md, item 6).
  // The other analysts after the stock: a stock whose setup is a trade on another analyst's playbook, and on none of its
  // own, belongs with that analyst (hub row 1.16-8: PANW's Dec 3 gap, a Tech Leaders trade on a PEAD Specialist watch).
  context: ["analyst_room", "market_numbers", "portfolio", "the_stock_row", "stock_data", "other_analysts", "message"],
  tools: MODES["tactical"].toolAllowlist ?? [],
  output: "One write_note on the stock (the reason on any trade it proposed), and at most one trade proposal.",
};
