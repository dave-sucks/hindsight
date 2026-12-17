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
import { positionCosts } from "@/lib/trading/sale-result";
import { parseStopFromDecision, type ClosedTrade } from "@/lib/performance/setup-scorecard";
import { playbookAt, playbooksOfTheses } from "@/lib/trading/trade-playbook";
import { parseExpectation } from "@/lib/agent/expectation";

export const SCORECARD_SINCE = new Date("2026-05-27T00:00:00Z");

async function thesisByPosition(positionIds: string[]) {
  const [thesisOf, decisions, openings] = await Promise.all([
    thesisOfPositions(positionIds),
    positionIds.length
      ? prisma.tradeDecision.findMany({
          where: { positionId: { in: positionIds }, decision: { in: ["INITIATE", "BUY"] } },
          orderBy: { createdAt: "asc" },
          select: { positionId: true, reasoning: true },
        })
      : Promise.resolve([]),
    // Each position's opening buy: the playbook it was made on is the trade's (lib/trading/trade-playbook.ts).
    positionIds.length
      ? prisma.order.findMany({
          where: { positionId: { in: positionIds }, intent: "OPEN", status: "FILLED" },
          orderBy: { createdAt: "asc" },
          select: { positionId: true, expectation: true, createdAt: true, proposedAt: true },
        })
      : Promise.resolve([]),
  ]);
  const opening = new Map<string, (typeof openings)[number]>();
  for (const o of openings) if (o.positionId && !opening.has(o.positionId)) opening.set(o.positionId, o);
  const first = new Map<string, string | null>();
  for (const d of decisions) if (d.positionId && !first.has(d.positionId)) first.set(d.positionId, d.reasoning);
  const playbooks = await playbooksOfTheses(Array.from(new Set(thesisOf.values())));
  return (positionId: string, openedAt: Date) => {
    const thesisId = thesisOf.get(positionId) ?? null;
    const stock = thesisId ? playbooks.get(thesisId) : undefined;
    const buy = opening.get(positionId);
    const setupId = playbookAt(buy ? (buy.proposedAt ?? buy.createdAt) : openedAt, parseExpectation(buy?.expectation)?.setupId ?? null, stock?.changes ?? [], stock?.now ?? null);
    return { thesisId, setupId, decisionText: first.get(positionId) ?? null };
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
      id: true, symbol: true, quantity: true, direction: true, avgCost: true, initialStop: true, closePrice: true, peakPrice: true,
      realizedPnl: true, outcome: true, closeReason: true,
      openedAt: true, closedAt: true, environment: true, analystId: true, analyst: { select: { name: true } },
    },
  });
  const ids = positions.map((p) => p.id);
  const [lookup, paid] = await Promise.all([thesisByPosition(ids), positionCosts(prisma, ids).catch(() => new Map<string, number>())]);
  // Position.realizedPnl is every sale's dollars, trims included (lib/trading/sale-result.ts).
  return positions.map((p) => {
    const t = lookup(p.id, p.openedAt);
    return {
      id: p.id,
      analystId: p.analystId,
      symbol: p.symbol,
      quantity: p.quantity,
      thesisId: t.thesisId,
      realizedPnl: p.realizedPnl,
      cost: paid.get(p.id) ?? null,
      outcome: p.outcome,
      closeReason: p.closeReason,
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
