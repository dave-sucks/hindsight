/**
 * What a sale made, worked out in one place for every path that fills one.
 *
 * A position's realized dollars (`Position.realizedPnl`) are every sale's: a trim adds what it made when it
 * fills, and the closing sale adds its own. The close then judges win or loss on the whole position, against
 * what the position paid for its shares, never on the closing sale alone. Before Dec 11 the close overwrote
 * the trims' dollars with its own, and the scorecard had to say a trimmed trade's dollars were short.
 */

import type { prisma } from "@/lib/prisma";

export type PositionOutcome = "WIN" | "LOSS" | "BREAKEVEN";

type Client = Pick<typeof prisma, "order">;

interface Sold {
  direction: string;
  avgCost: number;
}

/** What selling `qty` shares at `price` made, against the position's average cost. */
export function saleDollars(position: Sold, price: number, qty: number): number {
  return position.direction === "SHORT" ? (position.avgCost - price) * qty : (price - position.avgCost) * qty;
}

/** Win or loss on what a position made against what its shares cost; within 1% of the cost either way is breakeven. */
export function positionOutcome(realized: number, cost: number): PositionOutcome {
  return realized > 0.01 * cost ? "WIN" : realized < -0.01 * cost ? "LOSS" : "BREAKEVEN";
}

/**
 * A position at its closing sale: what every sale made (the trims already on it, `realizedPnl`, plus this one),
 * what its shares cost, and win or loss on the whole. The cost is what the position paid for its shares, its
 * filled buys and adds; a position with none on record (an old row) costs its average cost times the shares
 * this sale sells, which is the same number when nothing was trimmed.
 */
export async function closingResult(
  db: Client,
  position: Sold & { id: string; realizedPnl: number | null },
  price: number,
  qty: number,
): Promise<{ closing: number; realizedPnl: number; cost: number; outcome: PositionOutcome }> {
  const closing = saleDollars(position, price, qty);
  const realizedPnl = (position.realizedPnl ?? 0) + closing;
  const paid = (await positionCosts(db, [position.id])).get(position.id) ?? 0;
  const cost = paid > 0 ? paid : position.avgCost * qty;
  return { closing, realizedPnl, cost, outcome: positionOutcome(realizedPnl, cost) };
}

/**
 * What each position's buys and adds paid, by position id: the cost a sold position's percent is of
 * (soldPct). A position with no filled buy on record (an old row) is left out.
 */
export async function positionCosts(db: Client, positionIds: readonly string[]): Promise<Map<string, number>> {
  if (!positionIds.length) return new Map();
  const buys = await db.order.findMany({
    where: { positionId: { in: [...positionIds] }, intent: { in: ["OPEN", "ADD"] }, status: "FILLED" },
    select: { positionId: true, filledPrice: true, filledQty: true, quantity: true },
  });
  const paid = new Map<string, number>();
  for (const o of buys) {
    if (!o.positionId) continue;
    paid.set(o.positionId, (paid.get(o.positionId) ?? 0) + (o.filledPrice ?? 0) * (o.filledQty ?? o.quantity ?? 0));
  }
  for (const [id, v] of paid) if (!(v > 0)) paid.delete(id);
  return paid;
}

/** Every sale's dollars of what its buys paid (positionCosts), else of avgCost × quantity: a trim leaves fewer shares at the close. */
export function soldPct(p: { realizedPnl: number | null; avgCost: number; quantity: number | null }, paid?: number | null): number | null {
  if (p.realizedPnl == null || !Number.isFinite(p.realizedPnl)) return null;
  const cost = paid != null && paid > 0 ? paid : p.avgCost * (p.quantity ?? 0);
  return cost > 0 ? (p.realizedPnl / cost) * 100 : null;
}
