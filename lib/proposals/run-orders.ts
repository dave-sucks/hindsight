/**
 * The orders a run made (`Order.runId`), and the ones it withdrew. A trade
 * tool that found the same trade already waiting made none: that order is
 * another run's, so it is not this run's to put a note on
 * (`putNotesOnRunProposals`, lib/proposals/auto-writeup.ts) nor its answer on
 * the stock (`owedStocks`, lib/agent/work-list-check.ts).
 */

import { prisma } from "@/lib/prisma";

/** An order that never went anywhere: cancelled or refused by the broker before it was a proposal, or dropped because the same trade already waited. */
const NEVER_MADE = { status: { in: ["CANCELLED", "REJECTED"] }, proposedAt: null };

/** The run event withdraw_trade writes, naming the orders the run withdrew. */
export const TRADE_WITHDRAWN_EVENT = "trade_withdrawn";

/** The orders a run withdrew, as its own withdraw_trade events name them. */
export async function ordersWithdrawnByRun(runId: string): Promise<Set<string>> {
  const events = await prisma.runEvent.findMany({ where: { runId, type: TRADE_WITHDRAWN_EVENT }, select: { payload: true } });
  const ids = new Set<string>();
  for (const e of events) {
    const p = (e.payload ?? {}) as { orderIds?: unknown };
    if (Array.isArray(p.orderIds)) for (const id of p.orderIds) if (typeof id === "string") ids.add(id);
  }
  return ids;
}

/** The orders a run made, newest first. */
export async function runOrders(runId: string): Promise<Array<{ id: string; thesisId: string | null; intent: string | null }>> {
  return prisma.order.findMany({
    where: { runId, NOT: NEVER_MADE },
    orderBy: { createdAt: "desc" },
    select: { id: true, thesisId: true, intent: true },
  });
}

export async function ordersOfRun(runId: string): Promise<Set<string>> {
  return new Set((await runOrders(runId)).map((o) => o.id));
}
