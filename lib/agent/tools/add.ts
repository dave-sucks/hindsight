/**
 * add — buy more of a stock we hold. Code sizes it: half the analyst's trade
 * size, trimmed to the room left under the most in one stock; only your chat
 * names a dollar amount. The work is `changePosition` (lib/trading/change-position.ts):
 * the exclusion list, a paused analyst, the approval switch.
 */
import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { changePosition } from "@/lib/trading/change-position";
import { actingText, withReplyLines } from "@/lib/agent/reply-lines";

const schema = z.object({
  ticker: z.string().describe("The stock to add to."),
  // Read by changePosition as the add's size; a run's add is half the analyst's trade size (DAV-317, g-sizing-ways).
  notional: z.number().positive().optional().describe("The dollar amount to add; left out, it is half the analyst's trade size."),
  // Read by changePosition as the add's reason (Order.rationale).
  note: z.string().optional().describe("Why you're adding, by How you write: what happened to the company and the stock, then the add; the owner reads it on the proposal and in the approval email."),
});

export const add = withReplyLines(defineTool({
  description: "Buys more of a stock we hold: half this analyst's trade size, or the room left under the most it may hold in one stock when that is less. With the approval switch on, the add waits for the owner.",
  schema,
  // A run never sizes a trade nor writes its reason here: its note on the stock is the reason (lib/proposals/auto-writeup.ts).
  schemaFor: (ctx) => (ctx.runMode === "PRINCIPAL_CHAT" ? schema : ctx.runStock ? schema.pick({}) : schema.pick({ ticker: true })),
  // A one-stock run adds to its own stock.
  fromRun: (ctx) => (ctx.runStock ? { ticker: ctx.runStock.ticker } : null),
  ui: "tool-ui" as const,
  // The model reads the trade's line and the stock's (lib/agent/reply-lines.ts); the page, the card.
  forModel: actingText,
  gateLog: "add",
  groupId: "Executing",
  progressLabel: (args) => `Adding to ${args.ticker.toUpperCase()}`,
  execute: (args, ctx) =>
    changePosition({ symbol: args.ticker, action: "add_to_position", add_notional: args.notional, reason: args.note }, ctx),
}));
