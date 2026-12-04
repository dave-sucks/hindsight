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

export interface HoldingThesisRow {
  triggers: unknown;
  bet: string | null;
}

/**
 * The HOLDING theses behind an account's positions, looked up by analyst and
 * stock: the position's own analyst's, else any HOLDING thesis on the stock.
 */
export async function loadHoldingTheses(
  accountId: string,
  symbols: string[],
): Promise<(analystId: string | null | undefined, symbol: string) => HoldingThesisRow | null> {
  const unique = Array.from(new Set(symbols));
  const rows = unique.length
    ? await prisma.thesis
        .findMany({
          where: { accountId, ticker: { in: unique }, status: "HOLDING" },
          orderBy: { createdAt: "desc" },
          select: { ticker: true, triggers: true, bet: true, researchRun: { select: { agentConfigId: true } } },
        })
        .catch(() => [])
    : [];
  const byKey = new Map<string, HoldingThesisRow>();
  for (const t of rows ?? []) {
    const row = { triggers: t.triggers, bet: t.bet ?? null };
    const key = `${t.researchRun?.agentConfigId ?? ""}:${t.ticker}`;
    if (!byKey.has(key)) byKey.set(key, row);
    if (!byKey.has(t.ticker)) byKey.set(t.ticker, row);
  }
  return (analystId, symbol) => byKey.get(`${analystId ?? ""}:${symbol}`) ?? byKey.get(symbol) ?? null;
}

/**
 * Each position's floor from its triggers, by position id. Fail-open: a lookup that fails reads as no floor.
 *
 * A position that names its thesis (its opening Order's `thesisId`) reads that thesis and no other. A buy still
 * waiting (`status` not OPEN) has no floor trigger yet: it reads as none, and the caller shows its Order's floor.
 * Only an older position with neither falls back to the stock's HOLDING thesis by analyst, then by stock. The
 * fallback by stock once showed Tech Leaders' NVDA $148 for PEAD's waiting $190 buy (review of #1248).
 */
export async function loadHoldingFloors(
  accountId: string,
  positions: Array<{ id: string; analystId: string | null; symbol: string; direction: string | null; avgCost: number; peakPrice?: number | null; status?: string | null; thesisId?: string | null }>,
  prices: Record<string, number | undefined> = {},
): Promise<Map<string, number | null>> {
  const live = positions.filter((p) => p.status == null || p.status === "OPEN");
  const ids = Array.from(new Set(live.map((p) => p.thesisId).filter((x): x is string => !!x)));
  const [thesisOf, named] = await Promise.all([
    loadHoldingTheses(accountId, live.filter((p) => !p.thesisId).map((p) => p.symbol)).catch(() => () => null),
    ids.length
      ? prisma.thesis.findMany({ where: { accountId, id: { in: ids } }, select: { id: true, triggers: true } }).catch(() => [])
      : Promise.resolve([]),
  ]);
  const byId = new Map((named ?? []).map((t) => [t.id, t.triggers]));
  const out = new Map<string, number | null>();
  for (const p of positions) {
    if (!live.includes(p)) {
      out.set(p.id, null);
      continue;
    }
    const thesis = p.thesisId ? (byId.has(p.thesisId) ? { triggers: byId.get(p.thesisId) } : null) : thesisOf(p.analystId, p.symbol);
    out.set(
      p.id,
      thesis
        ? holdingFloor({ direction: p.direction, avgCost: p.avgCost, price: prices[p.symbol], peakPrice: p.peakPrice, triggers: thesis.triggers })
        : null,
    );
  }
  return out;
}
