/**
 * The look back: the desk's weekly review of what it has. Fridays after the
 * close, one run per traded book (accountAgentRun), it goes over
 * each stock we hold, watch, passed on or dropped, and each trade proposed and
 * how the owner answered it, grading each decision about four weeks on, and
 * writes the week by analyst and by playbook. Its findings are notes on stocks
 * and its write-up. It never trades, changes no trigger and suggests no change
 * to the setup: how the money is split, the analysts and the playbooks change
 * on months of evidence, which its write-ups collect.
 *
 * Its instructions: look-back.md, which imports the rules. Its up-front
 * calls: the analysts, a line each; the market's numbers; its own last
 * write-up and the desk review's (the Portfolio Manager's and older ones are get_writeups'); our
 * stocks (the stock table). The schedule writes it no message: the date line is its start.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

export const LOOK_BACK: RunnableRecord = {
  id: "look_back",
  name: "Look back",
  does: "The desk's weekly review of what it has: each stock now (holdings past their floor, watches that ran with no buy, proposals about to run out), each trade proposed four weeks ago and what your answer made or cost, and the week by analyst and by playbook. It writes notes on stocks and never trades.",
  messageFrom: "The schedule, which writes it no message: the date line is its start.",
  subject: "account",
  // The Portfolio Manager's model, the morning runs'.
  model: MODES["research-run"].model,
  maxSteps: 40,
  // 30 seconds inside the 800 the function it runs in may take (app/api/inngest/route.ts).
  timeoutMs: 770_000,
  instructions: ["look-back.md"],
  // The analysts, the market's numbers, its own last write-up and the desk review's, then the book: every stock we hold and watch, a line each.
  calls: [
    { tool: "get_analysts", input: { environment: { fromRun: "environment" } } },
    { tool: "get_market_context", input: {} },
    { tool: "get_writeups", input: { agent: "look_back" } },
    { tool: "get_writeups", input: { agent: "desk_review" } },
    { tool: "get_stocks", input: { detail: "line" } },
  ],
  tools: [
    "get_trades",
    "get_positions",
    "get_stocks",
    "get_writeups",
    "get_analysts",
    "get_playbooks",
    "write_note",
  ],
  output: "Its write-up, about 2,000 characters: the stocks to act on now, the decisions that came due (what each answer made or cost against the S&P, with that week's totals) and a line for each analyst and playbook, each finding with its numbers; and its notes on stocks.",
  writeup: {},
};
