/**
 * Each position's first buy: the first filled opening order on it, its shares,
 * its fill price and when it filled, which can be the morning after the position
 * was approved. A position's orders join by its id, never by its stock. The
 * stock table's Since and a sold position's S&P start from it.
 */
import { prisma } from "@/lib/prisma";

export interface FirstBuy {
  shares: number;
  price: number;
  /** When it filled; null when that wasn't saved. */
  at: Date | null;
}

/** By position id: the first filled buy. A position with no filled buy on record is left out. */
export async function firstBuysOf(positionIds: readonly string[]): Promise<Map<string, FirstBuy>> {
  const ids = Array.from(new Set(positionIds));
  if (!ids.length) return new Map();
  const orders = await prisma.order.findMany({
    where: { positionId: { in: ids }, intent: "OPEN", status: "FILLED" },
    orderBy: { createdAt: "asc" },
    select: { positionId: true, filledQty: true, quantity: true, filledPrice: true, filledAt: true },
  });
  const out = new Map<string, FirstBuy>();
  for (const o of orders) {
    if (!o.positionId || out.has(o.positionId) || o.filledPrice == null) continue;
    out.set(o.positionId, { shares: o.filledQty ?? o.quantity, price: o.filledPrice, at: o.filledAt });
  }
  return out;
}
