/**
 * The portfolio digest's record (docs/plans/AGENT_ENGINE.md): the owner's
 * evening summary of the account (lib/agent/digest-writer.ts runs it,
 * lib/inngest/functions/portfolio-digest.ts at 8 PM ET). Its instructions are
 * its own text, the same on every run; it reads the account and the trades
 * waiting (get_positions, get_trades) before it starts, and its context is
 * the stock table. It may search
 * the web. The schedule writes it no message.
 */
import type { RunnableRecord } from "../types";

export const PORTFOLIO_DIGEST: RunnableRecord = {
  id: "portfolio_digest",
  name: "Portfolio digest",
  does: "Writes your evening summary of the account: the day, and each proposal waiting for you.",
  runsWhen: "8:00 PM ET on market days, one run per traded book.",
  messageFrom: "The schedule (lib/inngest/functions/portfolio-digest.ts), which writes it no message.",
  subject: "account",
  // GPT-4o ignored "never suggest what to do with the cash" and skipped a waiting proposal on the Nov 11 book.
  model: "gpt-5.4",
  // Its searches, then its reply.
  maxSteps: 6,
  timeoutMs: 300_000,
  // A reasoning model: its thinking counts against this.
  maxOutputTokens: 6000,
  instructions: ["portfolio-digest.md"],
  context: ["message"],
  // The account and our record; the trades waiting for the owner, a line each.
  calls: [{ tool: "get_positions", input: {} }, { tool: "get_stocks", input: { status: ["HOLDING"], detail: "line" } }, { tool: "get_trades", input: {} }],
  tools: ["web_search"],
  output: "One reply: 3 to 5 short paragraphs of plain prose, about 1,200 characters, saved as the digest on the home page.",
  writeup: {},
};
