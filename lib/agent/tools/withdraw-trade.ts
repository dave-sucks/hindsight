/**
 * withdraw_trade — take back the trade on a stock that waits for the owner,
 * when the run no longer wants it (one card per stock,
 * lib/proposals/one-card.ts). The order comes down WITHDRAWN, with who took
 * it back ("its analyst withdrew it", or the Portfolio Manager), and the
 * run's note on the stock says why in its Activity. To change the trade
 * instead, the run proposes the one it wants now, which replaces it. Before
 * 2026-12-01 a run could only write that it no longer backed a card (PANW's
 * buy, Nov 30; NVDA's sale, Nov 18), and the card stayed.
 *
 * An analyst's run takes back its own analyst's card. A run across the
 * account (the Portfolio Manager, change 5.7-7) may take back any analyst's,
 * and names whose when cards of more than one analyst wait on the stock.
 */
import { z } from "zod";
import { endCard } from "@/lib/proposals/card-end";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { notExpired } from "@/lib/proposals/position-lock";
import { tradeWords, WITHDRAWN_BY_ANALYST, WITHDRAWN_BY_MANAGER } from "@/lib/proposals/one-card";
import { TRADE_WITHDRAWN_EVENT } from "@/lib/proposals/run-orders";
import { actingText, withReplyLines } from "@/lib/agent/reply-lines";
import { shortDate } from "@/lib/agent/position-line";
import { readNow, triggerNow } from "@/lib/agent/triggers/true-now";
import type { ToolContext } from "@/lib/agent/tool-context";

const schema = z.object({
  ticker: z.string().describe("The stock whose waiting trade to withdraw."),
  analyst: z.string().optional().describe("Whose trade, by the analyst's name, when trades of more than one analyst wait on the stock."),
});

const failed = (ticker: string, msg: string, tag: string) => ({
  summary: msg,
  data: { success: false, ticker, status: "FAILED" as const, message: msg, items: [{ kind: "ticker" as const, ticker, tag, text: msg }] },
  sources: [],
});

export const withdrawTrade = withReplyLines(defineTool({
  description: "Withdraws the trade on a stock that waits for the owner, when you no longer want it made. Your note on the stock says why.",
  schema,
  // A one-stock run withdraws its own stock's trade; an analyst's run, its own analyst's.
  schemaFor: (ctx) => {
    const own = ctx.analystId ? schema.omit({ analyst: true }) : schema;
    return ctx.runStock ? own.omit({ ticker: true }) : own;
  },
  fromRun: (ctx) => (ctx.runStock ? { ticker: ctx.runStock.ticker } : null),
  ui: "tool-ui" as const,
  // The model reads the trade's line and the stock's (lib/agent/reply-lines.ts); the page, the card.
  forModel: actingText,
  gateLog: "withdraw_trade",
  groupId: "Executing",
  progressLabel: (args) => `Withdrawing the trade on $${String(args.ticker ?? "").toUpperCase()}`,
  execute: async (args, ctx) => {
    const ticker = args.ticker.toUpperCase().trim();
    const now = new Date();
    const all = await prisma.order.findMany({
      where: {
        userId: ctx.userId,
        symbol: ticker,
        status: "AWAITING_APPROVAL",
        environment: ctx.runEnvironment ?? "PAPER",
        ...(ctx.analystId ? { position: { analystId: ctx.analystId } } : {}),
        ...notExpired(now),
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, intent: true, quantity: true, positionId: true, createdAt: true, thesisId: true, triggerIds: true, position: { select: { analyst: { select: { name: true } } } } },
    });
    if (all.length === 0) return failed(ticker, `No trade on $${ticker} waits for the owner.`, "Nothing waits");

    // Whose cards wait: a run across the account names one analyst when there are several.
    const whose = (o: (typeof all)[number]) => o.position?.analyst?.name ?? "an analyst";
    const card = (o: (typeof all)[number]) => `${tradeWords(o.intent, o.quantity)} by ${whose(o)}`;
    const named = !ctx.analystId && args.analyst?.trim() ? args.analyst.trim().toLowerCase() : null;
    const waiting = named ? all.filter((o) => whose(o).toLowerCase() === named) : all;
    if (waiting.length === 0) return failed(ticker, `No trade of ${args.analyst!.trim()} waits on $${ticker}. Waiting: ${all.map(card).join("; ")}.`, "Not found");
    if (!ctx.analystId && new Set(waiting.map(whose)).size > 1) {
      return failed(ticker, `Trades of more than one analyst wait on $${ticker}: ${waiting.map(card).join("; ")}. Name whose to withdraw (analyst).`, "Whose?");
    }

    const reason = ctx.analystId ? WITHDRAWN_BY_ANALYST : WITHDRAWN_BY_MANAGER;
    await prisma.$transaction(async (tx) => {
      for (const o of waiting) {
        // A proposed buy staged a position that was never held; it goes with its card.
        await endCard(tx, o, { status: "WITHDRAWN", withdrawnReason: reason }, now);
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
    const what = waiting.map((o) => `${ctx.analystId ? tradeWords(o.intent, o.quantity) : card(o)}, waiting since ${shortDate(o.createdAt)}`).join("; ");
    // A run across the account writes its note on the card's own thesis: the one it names.
    const thesis = ctx.analystId ? "" : [...new Set(waiting.map((o) => o.thesisId).filter(Boolean))].map((id) => ` (thesis ${id})`).join("");
    const madeBy = await madeByWords(waiting, ticker, ctx).catch(() => []);
    const msg = [`Withdrew ${what}.`, ...madeBy, `Your note on $${ticker}${thesis} says why.`].join(" ");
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
}));

/**
 * The triggers behind the trades it took back, as they stand: each still on the stock against the price, with when it
 * fired and when it fires next (`triggerNow`), or that it is no longer on the stock. A trade no trigger made says
 * nothing. A fact, never advice: AAON 2026-12-11, a buy withdrawn at 10:00 to wait for a clean reclaim; the trigger
 * that made it was still on the stock and bought it at 11:00 on 0.13x volume.
 */
export async function madeByWords(
  orders: Array<{ thesisId: string | null; triggerIds: string[] }>,
  ticker: string,
  ctx: Pick<ToolContext, "userId" | "analystId" | "alpacaCreds">,
): Promise<string[]> {
  const out: string[] = [];
  for (const thesisId of new Set(orders.map((o) => o.thesisId).filter((id): id is string => !!id))) {
    const ids = [...new Set(orders.filter((o) => o.thesisId === thesisId).flatMap((o) => o.triggerIds ?? []))];
    if (!ids.length) continue;
    const now = await readNow(thesisId, ctx, [], "all").catch(() => null);
    if (!now) continue;
    const on = now.stored.filter((t) => ids.includes(t.id));
    const gone = ids.length - on.length;
    if (on.length) out.push(`The trigger that made it is still on $${ticker}: ${on.map((t) => triggerNow(t, now.read)).join(" ")}`);
    if (gone) out.push(on.length ? `Another trigger that made it is no longer on $${ticker}.` : `The trigger that made it is no longer on $${ticker}.`);
  }
  return out;
}
