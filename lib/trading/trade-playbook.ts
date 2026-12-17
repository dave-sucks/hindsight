/**
 * The playbook a trade was made on, one rule for every reader: a trade's line and get_trades' playbook filter
 * (lib/agent/proposal-facts-load.ts, lib/agent/tools/get-trades.ts), and the record by playbook (the sold positions,
 * lib/performance/load-setup-scorecard.ts). Its order's own, kept with a buy's expectation since Dec 4, 2026
 * (lib/agent/expectation.ts); else the stock's playbook at that moment, read off its recorded playbook changes; else,
 * with no change ever recorded, the stock's playbook, the one it has had throughout.
 */
import { prisma } from "@/lib/prisma";
import { parseExpectation } from "@/lib/agent/expectation";

/** A recorded change of a stock's playbook. */
export interface PlaybookChange {
  at: Date;
  from: string | null;
  to: string | null;
}

/** The playbook at a moment: the order's own, else the changes around it, else the stock's. Pure. */
export function playbookAt(at: Date, own: string | null | undefined, changes: readonly PlaybookChange[], stocks: string | null): string | null {
  if (own) return own;
  const before = changes.filter((c) => c.at <= at).pop();
  if (before) return before.to;
  const after = changes.find((c) => c.at > at);
  if (after) return after.from;
  return stocks;
}

const idOf = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** Each stock's recorded playbook changes, oldest first, and its playbook now, by thesis id. */
export async function playbooksOfTheses(thesisIds: readonly string[]): Promise<Map<string, { now: string | null; changes: PlaybookChange[] }>> {
  const ids = [...new Set(thesisIds)];
  if (!ids.length) return new Map();
  const [theses, updates] = await Promise.all([
    prisma.thesis.findMany({ where: { id: { in: ids } }, select: { id: true, setupId: true } }),
    prisma.thesisUpdate.findMany({ where: { thesisId: { in: ids }, type: "UPDATED" }, orderBy: { timestamp: "asc" }, select: { thesisId: true, timestamp: true, fieldChanges: true } }),
  ]);
  const out = new Map(theses.map((t) => [t.id, { now: t.setupId, changes: [] as PlaybookChange[] }]));
  for (const u of updates) {
    const change = (u.fieldChanges as { setupId?: { from?: unknown; to?: unknown } } | null)?.setupId;
    if (change && u.thesisId) out.get(u.thesisId)?.changes.push({ at: u.timestamp, from: idOf(change.from), to: idOf(change.to) });
  }
  return out;
}

/** Each order's playbook, by order id: an order on no thesis has its own, else none. */
export async function playbooksOfOrders(orders: ReadonlyArray<{ id: string; thesisId: string | null; expectation: unknown; createdAt: Date; proposedAt?: Date | null }>): Promise<Map<string, string | null>> {
  const stocks = await playbooksOfTheses(orders.flatMap((o) => (o.thesisId ? [o.thesisId] : [])));
  return new Map(
    orders.map((o) => {
      const own = parseExpectation(o.expectation)?.setupId ?? null;
      const stock = o.thesisId ? stocks.get(o.thesisId) : undefined;
      return [o.id, playbookAt(o.proposedAt ?? o.createdAt, own, stock?.changes ?? [], stock?.now ?? null)] as const;
    }),
  );
}
