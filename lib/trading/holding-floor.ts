/**
 * holding-floor.ts — a holding's floor, read from its triggers: one place.
 *
 * A holding's floor is its own trigger, the tightest protective sale on its
 * HOLDING thesis (`computeLadderHealth`), the same one the stock's page and
 * the trigger check read. The position used to keep a copy (`stopLoss`), saved
 * at the buy and moved by some edits and not others: NVDA's said $236 while
 * its sale was at $148 (g-floor-copy, Dec 3). Every reader of a holding's
 * floor reads it here. A buy that hasn't filled has no floor trigger yet: its
 * proposed floor is on its Order (`Order.floor`).
 */

import { prisma } from "@/lib/prisma";
import { computeLadderHealth } from "@/lib/agent/ladder-health";
import type { Trigger } from "@/lib/agent/triggers/types";
import { thesisOfPositions } from "@/lib/trading/position-thesis";

/** The holding's floor price from its triggers, or null when it has none. A floor the price has passed still counts here. */
export function holdingFloor(p: {
  direction: string | null | undefined;
  avgCost: number | null;
  /** Today's price; the average cost when there is none. */
  price?: number | null;
  peakPrice?: number | null;
  triggers: unknown;
  now?: Date;
}): number | null {
  const price = p.price != null && p.price > 0 ? p.price : p.avgCost;
  return (
    computeLadderHealth({
      direction: p.direction,
      avgCost: p.avgCost,
      currentPrice: price,
      peakPrice: p.peakPrice ?? null,
      triggers: (Array.isArray(p.triggers) ? p.triggers : []) as Trigger[],
      now: p.now ?? new Date(),
    })?.floor?.price ?? null
  );
}

/**
 * Each position's floor from its triggers, by position id. Fail-open: a lookup that fails reads as no floor.
 *
 * A position reads the thesis its orders name (`thesisOfPositions`, the one link) and no other: never the stock's
 * HOLDING thesis by analyst or by stock, which once showed Tech Leaders' NVDA $148 for PEAD's waiting $190 buy
 * (review of #1248). A buy still waiting (`status` not OPEN) has no floor trigger yet: it reads as none, and the
 * caller shows its Order's floor.
 */
export async function loadHoldingFloors(
  accountId: string,
  positions: Array<{ id: string; symbol: string; direction: string | null; avgCost: number; peakPrice?: number | null; status?: string | null }>,
  prices: Record<string, number | undefined> = {},
): Promise<Map<string, number | null>> {
  const live = positions.filter((p) => p.status == null || p.status === "OPEN");
  const thesisOf = await thesisOfPositions(live.map((p) => p.id)).catch(() => new Map<string, string>());
  const ids = Array.from(new Set(thesisOf.values()));
  const named = ids.length
    ? await prisma.thesis.findMany({ where: { accountId, id: { in: ids } }, select: { id: true, triggers: true } }).catch(() => [])
    : [];
  const byId = new Map((named ?? []).map((t) => [t.id, t.triggers]));
  const out = new Map<string, number | null>();
  for (const p of positions) {
    if (!live.includes(p)) {
      out.set(p.id, null);
      continue;
    }
    const thesisId = thesisOf.get(p.id);
    const thesis = thesisId && byId.has(thesisId) ? { triggers: byId.get(thesisId) } : null;
    out.set(
      p.id,
      thesis
        ? holdingFloor({ direction: p.direction, avgCost: p.avgCost, price: prices[p.symbol], peakPrice: p.peakPrice, triggers: thesis.triggers })
        : null,
    );
  }
  return out;
}
