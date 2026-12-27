/**
 * The trigger run's record (docs/plans/AGENT_ENGINE.md): one stock, one fired
 * trigger, one decision: a trade (it waits for you), a trigger moved, or a
 * note on why nothing (lib/inngest/functions/tactical-run.ts runs it). A
 * trigger set to Auto makes its trade itself, and the post-trade write-up
 * (./post-trade-writeup.ts) writes the note on it.
 *
 * Its instructions: trigger-run.md, the same on every run (it imports the
 * rules). Its up-front calls: the analyst it works for, its playbooks, the market's numbers, the stock in full
 * (its row with its situations and what each asks, its data and chart: the base, flag, swing, gap and report-day lines
 * every playbook's buy is priced from), its latest headlines and filings, and its trades. Another analyst it reads itself (get_analysts), so a stock that
 * is another analyst's trade can be handed to it (hub row 1.16-8). Its message is the fire, from the trigger check.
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
  // A trade is decided here, on facts already in front of it: it weighs them before it acts.
  effort: "medium",
  // The analyst's playbooks in full, then the stock's own (get_playbooks, an up-front call), so a run that asks which one fits what
  // the stock is forming today reads each one's buy (0 of 247 trigger runs since Nov 1 opened one from the index,
  // docs/plans/MISSING_PLAYBOOKS_2026-12-09.md) and judges a fire on a holding against the plan written for it (MU's add fire, Dec 1).
  instructions: ["trigger-run.md"],
  // No digest, no portfolio snapshot (the account is the Portfolio Manager's, ER-189). The stock's position is on its row, the room first (it moves between two runs); code sizes a buy.
  // The stock in full (its row, then its data and chart: the base, flag, swing, gap and report-day lines every playbook's buy
  // is priced from), at any status: a sale's fill retires it. Then what is new on it, as a trader looks before deciding: its
  // headlines since the close before the last session, and its filings of the last week with their links. Then its 10 newest
  // trades, waiting and answered: every one is months of old proposals (103 on MU).
  calls: [
    { tool: "get_analysts", input: { analyst: { fromRun: "analystId" } } },
    { tool: "get_playbooks", input: { stock: { fromRun: "ticker" } } },
    { tool: "get_market_context", input: {} },
    { tool: "get_stocks", input: { ids: [{ fromRun: "thesisId" }], status: [...THESIS_STATUSES], detail: "full" } },
    { tool: "get_news", input: { tickers: [{ fromRun: "ticker" }], limit: 5 } },
    { tool: "get_sec_filings", input: { symbols: [{ fromRun: "ticker" }], days: 7 } },
    { tool: "get_trades", input: { ticker: { fromRun: "ticker" }, stage: "all", limit: 10 } },
  ],
  tools: MODES["tactical"].toolAllowlist ?? [],
  output: "One write_note on the stock (the reason on any trade it proposed), and at most one trade proposal.",
};
