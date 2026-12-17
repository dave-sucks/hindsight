/**
 * The Market Reviewer's record (docs/plans/AGENT_ENGINE.md): one run per
 * traded book at 9:00 AM ET (lib/agent/market-reviewer/run.ts,
 * lib/inngest/functions/market-reviewer.ts). One call with OpenAI's own web
 * search and get_theses; its reply is the digest and its notes on our
 * stocks. Its instructions are its own text, the same on every run. Its
 * context: the market numbers and the industry funds against the S&P, the
 * portfolio, the stock table (every stock a line, as the Portfolio Manager
 * reads it), its notes of the last 5 days
 * and its own last digest, whole, links included (`reviewer_writeup`). It opens the stocks a headline touches with get_theses, together, at
 * a row's depth (Hindsight Issues ER-138: a news desk scans the book as lines,
 * then opens the cases a headline touches).
 * The schedule writes it no message: the date line is its start.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

/** The digest's three sections together, the links not counted (change 5.8-5). */
export const DIGEST_CHARS = 2_000;

/** "Tue Nov 17" for an ET date. */
export const reviewDay = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(",", "");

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
  // Its searches run inside a step; a step for the stocks it opens, one more if what it finds needs another, and its reply.
  maxSteps: 4,
  timeoutMs: 600_000,
  // Its thinking and its searches count against it.
  maxOutputTokens: 20_000,
  reply: { name: "market_review", schema: (input) => replySchema(input.stocks ?? []) },
  instructions: ["market-reviewer.md"],
  context: ["market_numbers", "industries", "portfolio", "the_book", "reviewer_notes", "reviewer_writeup", "message"],
  // The headlines since the last close, the week's material filings and the reports of the last 5 sessions (with their surprise against the estimates) on every stock we hold and watch, read before the model starts.
  calls: [
    { tool: "get_news", input: { ours: true } },
    { tool: "get_sec_filings", input: { scope: "coverage", tier: "MATERIAL", days: 7 } },
    // The stocks that reported in the last 5 sessions, with their numbers against the estimates: the screen's last-report columns.
    { tool: "get_stocks", input: { ours: "only", filters: [{ column: "sessions_since_report", max: 4 }, { column: "revenue_surprise", min: -1000 }], sort_by: "eps_surprise" } },
  ],
  tools: ["get_theses", "web_search", "get_news"],
  output: "One reply (JSON): the digest, saved for the day, and its notes (tickers: one of the stocks in this run's book), each saved on the stocks it names. A high note starts a review on a stock only through a trigger the owner saved for it (Review on a high note).",
  writeup: { field: "digest" },
};
