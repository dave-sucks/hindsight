/**
 * A trade's facts, read from its order: what `proposalLine` (lib/agent/proposal-line.ts) writes a trade's line from.
 * One loader for every reader of a trade, so `get_trades` and the reply of a tool that made or changed one (ER-150,
 * PR 4) say it in the same words: one batched live quote for every stock and SPY, and one read of the stored closes.
 */
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { etDateOf } from "@/lib/market-data/intraday-window";
import type { DayBar } from "@/lib/discovery/pick-grades";
import { wasProposed } from "@/lib/proposals/staged";
import { moveOf } from "@/lib/proposals/move-card";
import { answeredAt } from "@/lib/thesis/activity-feed";
import { priceNowOf, proposalPrices, proposedOn, type PriceNow, type ProposalFacts } from "@/lib/agent/proposal-line";
import { playbookName } from "@/lib/agent/knowledge/setups";
import type { ToolContext } from "@/lib/agent/tool-context";

/** An order as a trade's line reads it: with its position and the analyst's name. */
export const ORDER_WITH_ANALYST = { position: { include: { analyst: { select: { name: true } } } } } as const;
export type OrderWithAnalyst = Prisma.OrderGetPayload<{ include: typeof ORDER_WITH_ANALYST }>;

/**
 * The orders' facts: each stock's and SPY's stored closes from a week before the oldest (its price then, when the
 * proposal price wasn't saved, and the S&P's start), and one batched live quote for all of them: the price in the
 * session, the last close after the bell (lib/market-data/live-quote.ts). Each order's playbook is its thesis's.
 */
export async function proposalFactsOf(orders: readonly OrderWithAnalyst[], ctx: Pick<ToolContext, "userId" | "alpacaCreds" | "runEnvironment">, nowAt: Date = new Date()): Promise<ProposalFacts[]> {
  if (orders.length === 0) return [];
  const symbols = [...new Set(orders.map((o) => o.symbol.toUpperCase()))];
  const oldest = new Date(Math.min(...orders.map((o) => proposedOn(o).getTime())));
  const from = etDateOf(new Date(oldest.getTime() - 7 * 86_400_000));
  const creds = ctx.alpacaCreds ?? (await resolveAlpacaCredentials(ctx.userId, ctx.runEnvironment ?? "PAPER")) ?? undefined;
  const thesisIds = [...new Set(orders.flatMap((o) => (o.thesisId ? [o.thesisId] : [])))];
  const [bars, quotes, theses] = await Promise.all([
    loadDailyBars([...symbols, BENCHMARK], from).catch(() => new Map<string, DayBar[]>()),
    getLiveQuotes([...symbols, BENCHMARK], { caller: "other", creds, now: nowAt }),
    thesisIds.length ? prisma.thesis.findMany({ where: { id: { in: thesisIds } }, select: { id: true, setupId: true } }) : Promise.resolve([]),
  ]);
  const setupOf = new Map(theses.map((t) => [t.id, t.setupId] as const));
  /** The price now: the quote (live in the session, else its session's close), or the last stored close. */
  const priceNow = (symbol: string): PriceNow | null => priceNowOf(quotes[symbol]?.quote, bars.get(symbol) ?? [], nowAt);
  const spy = bars.get(BENCHMARK) ?? [];
  const spyNow = priceNow(BENCHMARK)?.price ?? null;
  return orders.map((o) => ({
    id: o.id,
    symbol: o.symbol.toUpperCase(),
    intent: o.intent,
    side: o.side,
    direction: o.position.direction,
    quantity: o.quantity,
    analyst: o.position.analyst?.name ?? null,
    analystId: o.position.analystId,
    moveTo: moveOf(o.move)?.toAnalyst ?? null,
    status: o.status,
    proposed: wasProposed(o),
    createdAt: o.createdAt.toISOString(),
    proposedAt: o.proposedAt?.toISOString() ?? null,
    answeredAt: wasProposed(o) ? (answeredAt(o)?.toISOString() ?? null) : null,
    proposedPrice: o.proposedPrice,
    // The S&P over the same days as the move: from the fill once filled.
    ...proposalPrices(proposedOn(o), bars.get(o.symbol.toUpperCase()) ?? [], spy, priceNow(o.symbol.toUpperCase()), spyNow, (o.status === "FILLED" && o.filledPrice != null ? o.filledAt : null) ?? proposedOn(o)),
    rationale: o.rationale,
    rejectionMessage: o.rejectionMessage,
    withdrawnReason: o.withdrawnReason,
    filledPrice: o.filledPrice,
    filledAt: o.filledAt?.toISOString() ?? null,
    expiresAt: o.expiresAt?.toISOString() ?? null,
    avgCost: o.position.avgCost,
    // The stock table's word for it (`playbookName`): an order on no thesis, like a thesis filed under none, says "none".
    playbook: playbookName(o.thesisId ? setupOf.get(o.thesisId) : null),
  }));
}

/** The facts of the orders named, on the run's own account: what `get_trades` writes each one's line and row from. */
export async function tradeFactsFor(orderIds: readonly string[], ctx: Pick<ToolContext, "userId" | "accountId" | "alpacaCreds" | "runEnvironment">): Promise<ProposalFacts[]> {
  if (!orderIds.length || !ctx.accountId) return [];
  const orders = await prisma.order.findMany({ where: { id: { in: [...orderIds] }, position: { accountId: ctx.accountId } }, include: ORDER_WITH_ANALYST, orderBy: { createdAt: "desc" } });
  return proposalFactsOf(orders, ctx);
}
