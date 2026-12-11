/**
 * load-setup-scorecard.ts — read closed trades for the setup scorecard
 * (./setup-scorecard), the Performance page's Trading tab (./facts) and the
 * trade-results tool.
 * Server-only.
 *
 * A position finds its thesis through its orders (the one link,
 * lib/trading/position-thesis.ts). Its opening TradeDecision's text still
 * carries the entry stop for positions opened before Position.initialStop
 * existed.
 *
 * Trades closed before SCORECARD_SINCE are left out: the seats were rebuilt
 * on 2026-05-27 and earlier trades ran on configs that no longer exist.
 */

import { prisma } from "@/lib/prisma";
import { thesisOfPositions } from "@/lib/trading/position-thesis";
import { parseStopFromDecision, recordByPlaybook, type ClosedTrade } from "@/lib/performance/setup-scorecard";

export const SCORECARD_SINCE = new Date("2026-05-27T00:00:00Z");

async function thesisByPosition(positionIds: string[]) {
  const [thesisOf, decisions] = await Promise.all([
    thesisOfPositions(positionIds),
    positionIds.length
      ? prisma.tradeDecision.findMany({
          where: { positionId: { in: positionIds }, decision: { in: ["INITIATE", "BUY"] } },
          orderBy: { createdAt: "asc" },
          select: { positionId: true, reasoning: true },
        })
      : Promise.resolve([]),
  ]);
  const first = new Map<string, string | null>();
  for (const d of decisions) if (d.positionId && !first.has(d.positionId)) first.set(d.positionId, d.reasoning);
  const thesisIds = Array.from(new Set(thesisOf.values()));
  const theses = thesisIds.length
    ? await prisma.thesis.findMany({ where: { id: { in: thesisIds } }, select: { id: true, setupId: true } })
    : [];
  const thesis = new Map(theses.map((t) => [t.id, t]));
  return (positionId: string) => {
    const thesisId = thesisOf.get(positionId) ?? null;
    const t = thesisId ? thesis.get(thesisId) : undefined;
    return { thesisId, setupId: t?.setupId ?? null, decisionText: first.get(positionId) ?? null };
  };
}

export async function loadClosedTrades(opts: {
  accountId: string;
  environment?: string;
  analystId?: string;
}): Promise<ClosedTrade[]> {
  const positions = await prisma.position.findMany({
    where: {
      accountId: opts.accountId,
      status: "CLOSED",
      closedAt: { gte: SCORECARD_SINCE },
      closePrice: { not: null },
      ...(opts.environment ? { environment: opts.environment } : {}),
      ...(opts.analystId ? { analystId: opts.analystId } : {}),
    },
    select: {
      id: true, symbol: true, direction: true, avgCost: true, initialStop: true, closePrice: true, peakPrice: true,
      realizedPnl: true, closeReason: true,
      openedAt: true, closedAt: true, environment: true, analystId: true, analyst: { select: { name: true } },
    },
  });
  const lookup = await thesisByPosition(positions.map((p) => p.id));
  // Which of these were trimmed before their final close. Position.realizedPnl
  // records only the closing leg, so a trimmed trade's dollars are incomplete
  // and must be named as such rather than quietly summed.
  const trimmedIds = new Set(
    positions.length
      ? (
          await prisma.order
            .findMany({
              where: {
                positionId: { in: positions.map((p) => p.id) },
                intent: "PARTIAL_CLOSE",
                status: "FILLED",
              },
              select: { positionId: true },
            })
            .catch(() => [])
        ).map((o) => o.positionId)
      : [],
  );
  return positions.map((p) => {
    const t = lookup(p.id);
    return {
      id: p.id,
      analystId: p.analystId,
      symbol: p.symbol,
      thesisId: t.thesisId,
      realizedPnl: p.realizedPnl,
      closeReason: p.closeReason,
      trimmed: trimmedIds.has(p.id),
      setupId: t.setupId,
      analyst: p.analyst.name,
      environment: p.environment,
      direction: p.direction,
      entry: p.avgCost,
      initialStop: p.initialStop ?? parseStopFromDecision(t.decisionText),
      close: p.closePrice as number,
      peak: p.peakPrice,
      openedAt: p.openedAt,
      closedAt: p.closedAt as Date,
    };
  });
}

/** The analyst's own record on each playbook, a line each by playbook id. Null when it couldn't be read: a record that can't be read says nothing. */
export async function loadRecordByPlaybook(opts: {
  accountId: string | null | undefined;
  analystId: string | null | undefined;
  environment?: string;
}): Promise<Record<string, string> | null> {
  if (!opts.accountId || !opts.analystId) return null;
  try {
    return recordByPlaybook(await loadClosedTrades({ accountId: opts.accountId, analystId: opts.analystId, environment: opts.environment }));
  } catch (err) {
    console.warn("[scorecard] record unavailable:", err instanceof Error ? err.message : err);
    return null;
  }
}
