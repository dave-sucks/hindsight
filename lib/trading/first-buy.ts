/**
 * Each position's first buy: the first filled opening order on it, its shares
 * and its fill price. A position's orders join by its id, never by its stock.
 * get_positions names it in full; the stock table's Since starts from it.
 */
import { prisma } from "@/lib/prisma";

/** By position id: the first filled buy's shares and price. A position with no filled buy on record is left out. */
export async function firstBuysOf(positionIds: readonly string[]): Promise<Map<string, { shares: number; price: number }>> {
  const ids = Array.from(new Set(positionIds));
  if (!ids.length) return new Map();
  const orders = await prisma.order.findMany({
    where: { positionId: { in: ids }, intent: "OPEN", status: "FILLED" },
    orderBy: { createdAt: "asc" },
    select: { positionId: true, filledQty: true, quantity: true, filledPrice: true },
  });
  const out = new Map<string, { shares: number; price: number }>();
  for (const o of orders) {
    if (!o.positionId || out.has(o.positionId) || o.filledPrice == null) continue;
    out.set(o.positionId, { shares: o.filledQty ?? o.quantity, price: o.filledPrice });
  }
  return out;
}
