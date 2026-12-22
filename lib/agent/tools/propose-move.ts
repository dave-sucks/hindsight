/**
 * propose_move — propose moving a stock we hold to another analyst (g-who-moves, the owner's yes on Dec 3). Which
 * analyst holds a stock decides who sells it and how big it may get, which are the owner's settings, so the move is a
 * card the owner approves or rejects like a trade (lib/proposals/move.ts). Any agent that reviews a stock may propose
 * one. A playbook switch within the same analyst is the Writer's, and needs no card (dispatch_thesis_research).
 *
 * The run's note on the stock is the card's reason, as for a trade (putNotesOnRunProposals, auto-writeup.ts).
 */
import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { SETUP_IDS } from "@/lib/agent/knowledge/setups";
import { stageMove, moveWords } from "@/lib/proposals/move";
import { notifyProposalPending, recordProposalRunEvent } from "@/lib/proposals/maybe-await-approval";
import { actingText, withReplyLines } from "@/lib/agent/reply-lines";

const schema = z.object({
  ticker: z.string().describe("The stock we hold, e.g. MU."),
  analyst: z.string().describe("The analyst to move it to, by its name."),
  playbook: z
    .enum(SETUP_IDS)
    .optional()
    .describe("The one of that analyst's playbooks the stock fits, when you can name it. That analyst's research agent decides once the move is approved."),
});

export const proposeMove = withReplyLines(defineTool({
  description:
    "Proposes moving a stock we hold to another analyst, which the owner approves or rejects like a trade. " +
    "Once approved, the new analyst's rules and sizing apply, its triggers stay as they are (the floor included), and that analyst's research agent files it under one of its playbooks. " +
    "Your note on the stock says why; it becomes the proposal's reason. One proposal waits per stock, and a move never replaces a trade: while a trade waits on the stock, no move is made and the reply says what waits. " +
    "Switching the playbook within the same analyst is not a move: the analyst's run that sees the stock does it when it edits the stock's triggers.",
  schema,
  // A one-stock run proposes for its own stock.
  schemaFor: (ctx) => (ctx.runStock ? schema.omit({ ticker: true }) : schema),
  fromRun: (ctx) => (ctx.runStock ? { ticker: ctx.runStock.ticker } : null),
  ui: "tool-ui" as const,
  // The model reads the trade's line and the stock's (lib/agent/reply-lines.ts); the page, the card.
  forModel: actingText,
  gateLog: "propose_move",
  groupId: "Executing",
  progressLabel: (args) => `Proposing a move of $${String(args.ticker ?? "").toUpperCase()} to ${args.analyst ?? "another analyst"}`,
  execute: async (args, ctx) => {
    const ticker = args.ticker.toUpperCase().trim();
    const out = await stageMove(
      { userId: ctx.userId, accountId: ctx.accountId, analystId: ctx.analystId ?? null, runEnvironment: ctx.runEnvironment ?? null, runId: ctx.runId ?? null },
      { ticker, toAnalyst: args.analyst, setupId: args.playbook ?? null },
    );
    if (out.kind === "refused") {
      return {
        summary: `No move proposed for $${ticker}: ${out.message}`,
        data: { success: false, ticker, status: "FAILED" as const, message: out.message, items: [{ kind: "ticker" as const, ticker, tag: "Not proposed", text: out.message }] },
        sources: [],
      };
    }
    if (out.kind === "same") {
      const message = `A move of $${ticker}${out.analyst ? `, ${out.analyst}'s proposal,` : ""} already waits for the owner. It stays as it is: no second proposal is made.${out.note ? ` ${out.note}` : ""}`;
      await recordProposalRunEvent({ runId: ctx.runId, type: "move_proposed", ticker, orderId: out.orderId, title: `A move of ${ticker} already waits`, payload: { kept: true } });
      return {
        summary: `$${ticker}: a move already waits for the owner`,
        data: { success: true, ticker, status: "PROPOSED" as const, orderId: out.orderId, message, items: [{ kind: "ticker" as const, ticker, tag: "Waiting", text: message }] },
        sources: [],
      };
    }
    const words = moveWords(out.card, ticker);
    // The event first: the approval email reads it to know this run will write the card's reason (writeupComing).
    await recordProposalRunEvent({ runId: ctx.runId, type: "move_proposed", ticker, orderId: out.orderId, title: `Proposed: ${words}` });
    notifyProposalPending(out.orderId);
    const message = [
      `${words}: proposed, and waiting for the owner.`,
      out.note ?? null,
    ]
      .filter(Boolean)
      .join(" ");
    return {
      summary: `Proposed: ${words}`,
      data: { success: true, ticker, status: "PROPOSED" as const, orderId: out.orderId, message, items: [{ kind: "ticker" as const, ticker, tag: "Move proposed", text: message }] },
      sources: [],
    };
  },
}));
