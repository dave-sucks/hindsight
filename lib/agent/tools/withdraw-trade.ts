/**
 * withdraw_trade — take back the trade on a stock that waits for the owner,
 * when the analyst no longer wants it (one card per stock,
 * lib/proposals/one-card.ts). The order comes down WITHDRAWN, "its analyst
 * withdrew it", and the run's note on the stock says why in its Activity.
 * To change the trade instead, the run proposes the one it wants now, which
 * replaces it. Before 2026-12-01 a run could only write that it no longer
 * backed a card (PANW's buy, Nov 30; NVDA's sale, Nov 18), and the card
 * stayed.
 */
import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { notExpired } from "@/lib/proposals/position-lock";
import { tradeWords, WITHDRAWN_BY_ANALYST } from "@/lib/proposals/one-card";
import { TRADE_WITHDRAWN_EVENT } from "@/lib/proposals/run-orders";

const schema = z.object({ ticker: z.string().describe("The stock whose waiting trade to withdraw.") });

const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

export const withdrawTrade = defineTool({
  description: "Withdraws the trade on a stock that waits for the owner, when you no longer want it made. Your note on the stock says why.",
  schema,
  // A one-stock run withdraws its own stock's trade.
  schemaFor: (ctx) => (ctx.runStock ? schema.omit({ ticker: true }) : schema),
  fromRun: (ctx) => (ctx.runStock ? { ticker: ctx.runStock.ticker } : null),
  ui: "tool-ui" as const,
  gateLog: "withdraw_trade",
  groupId: "Executing",
  progressLabel: (args) => `Withdrawing the trade on $${String(args.ticker ?? "").toUpperCase()}`,
  execute: async (args, ctx) => {
    const ticker = args.ticker.toUpperCase().trim();
    const now = new Date();
    const waiting = await prisma.order.findMany({
      where: {
        userId: ctx.userId,
        symbol: ticker,
        status: "AWAITING_APPROVAL",
        environment: ctx.runEnvironment ?? "PAPER",
        ...(ctx.analystId ? { position: { analystId: ctx.analystId } } : {}),
        ...notExpired(now),
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, intent: true, quantity: true, positionId: true, createdAt: true },
    });
    if (waiting.length === 0) {
      const msg = `No trade on $${ticker} waits for the owner.`;
      return {
        summary: msg,
        data: { success: false, ticker, status: "FAILED" as const, message: msg, items: [{ kind: "ticker" as const, ticker, tag: "Nothing waits", text: msg }] },
        sources: [],
      };
    }
    await prisma.$transaction(async (tx) => {
      for (const o of waiting) {
        const { count } = await tx.order.updateMany({ where: { id: o.id, status: "AWAITING_APPROVAL" }, data: { status: "WITHDRAWN", withdrawnReason: WITHDRAWN_BY_ANALYST } });
        // A proposed buy staged a position that was never held; it goes with its card.
        if (count > 0 && (o.intent ?? "OPEN") === "OPEN") {
          await tx.position.updateMany({ where: { id: o.positionId, status: "PENDING_APPROVAL" }, data: { status: "CANCELLED", closedAt: now, closeReason: "MANUAL" } });
        }
      }
    });
    // The run's own record of what it withdrew: its note goes on these orders and no other (putNotesOnRunWithdrawals).
    if (ctx.runId && !ctx.dryRun) {
      try {
        await prisma.runEvent.create({ data: { runId: ctx.runId, type: TRADE_WITHDRAWN_EVENT, title: `Withdrew the trade on ${ticker}`, payload: { ticker, orderIds: waiting.map((o) => o.id) } } });
      } catch (err) {
        console.warn("[tool] withdraw_trade event write failed:", err);
      }
    }
    const what = waiting.map((o) => `${tradeWords(o.intent, o.quantity)}, waiting since ${day(o.createdAt)}`).join("; ");
    const msg = `Withdrew ${what}. Your note on $${ticker} says why.`;
    return {
      summary: `Withdrew the trade on $${ticker}`,
      data: {
        success: true,
        ticker,
        status: "WITHDRAWN" as const,
        orderIds: waiting.map((o) => o.id),
        message: msg,
        items: [{ kind: "ticker" as const, ticker, tag: "Withdrawn", text: msg }],
      },
      sources: [],
    };
  },
});
