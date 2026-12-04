/**
 * The orders a run made, as its own records name them: a trade it filled
 * (its TradeDecision rows) and one it proposed or placed (its run events).
 * An Order carries no run, and another run on the same stock (a trigger run
 * during a morning run, the Portfolio Manager's) can make one in the same
 * minutes.
 *
 * A trade tool that found the same trade already waiting writes its event
 * with `kept: true` (sell, trim and add's "already waits"): that order is
 * another run's, so it is not this run's to put a note on
 * (`putNotesOnRunProposals`, lib/proposals/auto-writeup.ts) nor its answer on
 * the stock (`complete_run`, lib/agent/tools/complete-run.ts).
 */

import { prisma } from "@/lib/prisma";

/** The run events that name the order a run proposed or placed. */
const ORDER_EVENTS = ["trade_placed", "position_close_proposed", "position_modify_proposed", "move_proposed"];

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

export async function ordersOfRun(runId: string): Promise<Set<string>> {
  const [decisions, events] = await Promise.all([
    prisma.tradeDecision.findMany({ where: { runId, orderId: { not: null } }, select: { orderId: true } }),
    prisma.runEvent.findMany({ where: { runId, type: { in: ORDER_EVENTS } }, select: { payload: true } }),
  ]);
  const ids = new Set<string>();
  for (const d of decisions) if (d.orderId) ids.add(d.orderId);
  for (const e of events) {
    const p = (e.payload ?? {}) as { orderId?: unknown; order_id?: unknown; kept?: unknown };
    if (p.kept === true) continue;
    const id = typeof p.orderId === "string" ? p.orderId : typeof p.order_id === "string" ? p.order_id : null;
    if (id) ids.add(id);
  }
  return ids;
}
