/**
 * The Market Reviewer's record (docs/plans/AGENT_ENGINE.md): one run per
 * traded book at 9:00 AM ET (lib/agent/market-reviewer/run.ts,
 * lib/inngest/functions/market-reviewer.ts). One call with OpenAI's own web
 * search and get_stocks; its reply is the digest and its notes on our
 * stocks. Its instructions are its own text, the same on every run. Its
 * up-front calls: the market numbers and the industry funds against the S&P,
 * its own last digest, whole, links included, the stock table (every stock a line, as the Portfolio Manager
 * reads it), and its stocks' headlines, filings, reports and big moves. Its own notes on a stock are in the stock's Activity. It opens the stocks a headline touches with get_stocks, together, at
 * a row's depth (Hindsight Issues ER-138: a news desk scans the book as lines,
 * then opens the cases a headline touches).
 * The schedule writes it no message: the date line is its start.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

/** The digest's three sections together, the links not counted (change 5.8-5). */
export const DIGEST_CHARS = 2_000;

/** Its reply: the digest and the notes, each note naming only stocks from this run's book. */
const replySchema = (tickers: readonly string[]) => ({
  type: "object",
  additionalProperties: false,
  required: ["digest", "notes"],
  properties: {
    digest: { type: "string" },
    notes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["tickers", "text", "impact", "effect"],
        properties: {
          tickers: { type: "array", minItems: 1, items: tickers.length ? { type: "string", enum: [...tickers] } : { type: "string" } },
          text: { type: "string" },
          impact: { type: "string", enum: ["low", "medium", "high"] },
          effect: { type: "string", enum: ["stronger", "weaker", "neutral"] },
        },
      },
    },
  },
});

export const MARKET_REVIEWER: RunnableRecord = {
  id: "market_reviewer",
  name: "Market Reviewer",
  does: "Researches the market's day and writes the morning digest, and notes on our stocks its research touches.",
  runsWhen: "9:00 AM ET on market days, one run per traded book.",
  messageFrom: "The schedule (lib/inngest/functions/market-reviewer.ts), which writes it no message: the date line is its start.",
  subject: "account",
  // The morning runs' model.
  model: MODES["research-run"].model,
  // Its searches run inside a step; steps for the stocks it opens and what they lead to, and room for its reply: a run that uses its last step on a read leaves no digest.
  maxSteps: 8,
  timeoutMs: 600_000,
  // It weighs the morning's news against what it and the analysts already wrote before it opens a stock or writes.
  effort: "medium",
  // Its thinking counts against it: OpenAI says to leave at least 25,000 for a model that thinks.
  maxOutputTokens: 30_000,
  reply: { name: "market_review", schema: (input) => replySchema(input.stocks ?? []) },
  instructions: ["market-reviewer.md"],
  // The market and its own last digest; the book, every stock a line; then the headlines since the close before the last session, the material filings of the last 4 days (the longest gap between two market days, so a long weekend's are in) and the reports of the last 2 sessions (with their surprise against the estimates; 2, since the evening table can come a day late) on every stock we hold and watch; last, the ones that moved 5% or more in the last session, up then down: among the stock table's 50 lines they went unread.
  calls: [
    { tool: "get_market_context", input: { detail: "full" } },
    { tool: "get_writeups", input: { agent: "market_reviewer" } },
    { tool: "get_stocks", input: { detail: "line" } },
    { tool: "get_news", input: { ours: true } },
    { tool: "get_sec_filings", input: { scope: "coverage", tier: "MATERIAL", days: 4 } },
    { tool: "get_stocks", input: { ours: "only", filters: [{ column: "sessions_since_report", max: 1 }], sort_by: "eps_surprise" } },
    { tool: "get_stocks", input: { ours: "only", filters: [{ column: "move_today", min: 5 }], sort_by: "move_today" } },
    { tool: "get_stocks", input: { ours: "only", filters: [{ column: "move_today", max: -5 }], sort_by: "move_today", sort: "asc" } },
  ],
  tools: ["get_stocks", "web_search", "get_news", "get_sec_filings"],
  output: "One reply (JSON): the digest, saved for the day, and its notes (tickers: one of the stocks in this run's book), each saved on the stocks it names. A high note starts a review on a stock only through a trigger the owner saved for it (Review on a high note).",
  writeup: { field: "digest" },
};
