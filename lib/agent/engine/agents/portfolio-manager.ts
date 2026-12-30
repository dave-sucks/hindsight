/**
 * The Portfolio Manager's record (docs/plans/AGENT_ENGINE.md): the one agent
 * that reviews at the whole account at once. Thursdays, one run per traded
 * book (run by lib/agent/portfolio-manager/run.ts), and once more when the
 * account's market trigger fires (lib/agent/triggers/market.ts). Its
 * instructions: portfolio-manager.md, which imports the rules. Its up-front
 * calls: the analysts, a line each; the market (its numbers, then the industry
 * funds against the S&P); the Market Reviewer's digest and its own last
 * write-up (the look back's and older ones are get_writeups'); the account,
 * our stocks (the stock table, best outlook first) and the trades waiting.
 * The schedule writes it no message: the date line is its start. A market
 * trigger writes it one line: the S&P's move and the trigger it fired.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

export const PORTFOLIO_MANAGER: RunnableRecord = {
  id: "portfolio_manager",
  name: "Portfolio Manager",
  does: "Looks across the whole account: ranks the trades waiting for you, names the stocks acting best and why we don't own them, may take back a waiting one it would not make today, and may propose trades, each through your approval switch.",
  runsWhen: "Also when the account's market trigger fires (Settings → Triggers).",
  messageFrom: "The schedule, which writes it no message: the date line is its start. The account's market trigger, when it fires: one line with the S&P's move today and the trigger.",
  subject: "account",
  // The morning runs' model.
  model: MODES["research-run"].model,
  maxSteps: 40,
  // 30 seconds inside the 800 the function it runs in may take (app/api/inngest/route.ts).
  timeoutMs: 770_000,
  instructions: ["portfolio-manager.md"],
  calls: [
    { tool: "get_analysts", input: { environment: { fromRun: "environment" } } },
    { tool: "get_market_context", input: { detail: "full" } },
    { tool: "get_writeups", input: { agent: "market_reviewer" } },
    { tool: "get_writeups", input: { agent: "portfolio_manager" } },
    { tool: "get_positions", input: {} },
    { tool: "get_stocks", input: { detail: "line", sort_by: "outlook" } },
    { tool: "get_trades", input: { detail: "full" } },
  ],
  // Three new stocks to research a run: its research budget (lib/agent/portfolio-manager/limits.ts).
  tools: ["get_stocks", "get_playbooks", "get_writeups", "web_search", "get_sec_filings", "write_note", "place_trade", "add", "sell", "withdraw_trade", "dispatch_thesis_research", "propose_move"],
  output: "Its write-up, about 3,000 characters: the queue of trades waiting for you, ranked, where the money is, its ranking (the one stock it would buy first at its head, a leader we only watch with why we don't own it), what it did and its open questions. Its next run and the look back read it.",
  writeup: {},
};
