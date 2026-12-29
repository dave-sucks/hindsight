/**
 * The one link from a position to its thesis: the thesis named on the position's orders. Every order has named
 * it since Aug 24, 2026; older orders took it from their position's first trade decision in one heal
 * (prisma/manual-sql/order_thesis_from_position_2026_12_11.sql). A position's orders never name two theses.
 *
 * Every reader finds a position's thesis, or a thesis's positions, here: never by analyst and stock, which mixes
 * a stock bought, sold and bought again, or held by two analysts, and never by the newest thesis on a ticker.
 * A position whose orders name no thesis has none.
 */
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { parseExpectation } from "@/lib/agent/expectation";
import { priceAbove } from "@/lib/agent/triggers/price-levels";

/** The link from the order table, oldest order first: each position once, with the thesis it names. */
async function links(where: Prisma.OrderWhereInput): Promise<Map<string, string>> {
  const orders = await prisma.order.findMany({
    where,
    orderBy: { createdAt: "asc" },
    distinct: ["positionId"],
    select: { positionId: true, thesisId: true },
  });
  return new Map(orders.flatMap((o) => (o.positionId && o.thesisId ? [[o.positionId, o.thesisId] as [string, string]] : [])));
}

/** Each position's thesis id, by position id. A position whose orders name no thesis is left out. */
export async function thesisOfPositions(positionIds: readonly string[]): Promise<Map<string, string>> {
  const ids = Array.from(new Set(positionIds));
  return ids.length ? links({ positionId: { in: ids }, thesisId: { not: null } }) : new Map();
}

/** A thesis's open position, by the one link: its id and account, what we paid, the high since and the day we bought. */
export async function openPositionOf(thesisId: string) {
  const ids = [...(await positionsOfTheses([thesisId])).keys()];
  return ids.length ? prisma.position.findFirst({ where: { id: { in: ids }, status: "OPEN" }, orderBy: { openedAt: "desc" }, select: { id: true, environment: true, avgCost: true, peakPrice: true, openedAt: true } }) : null;
}

/** The fire a buy or an add answers: a proposal names its trigger; one sent at once is named by the fire of the run that made it. Null when no trigger led to it. */
export async function fireBehind(order: { thesisId: string | null; triggerIds: string[]; decision: { runId: string | null } | null }) {
  const fire = order.triggerIds[0] ? { triggerId: order.triggerIds[0] } : order.decision?.runId ? { runId: order.decision.runId, triggerAction: { in: ["ENTER", "ADD"] } } : null;
  if (!fire || !order.thesisId) return null;
  return prisma.thesisUpdate.findFirst({
    where: { thesisId: order.thesisId, type: "TRIGGER_FIRED", ...fire },
    orderBy: { timestamp: "desc" },
    select: { summary: true, triggerAction: true, triggerCondition: true },
  });
}

/** The high of the flag a position was bought out of: the price its first buy's trigger waited for the stock to get above. Null when it was bought on another playbook, no trigger led to it, or it named no price. */
export async function boughtFlagHigh(positionId: string): Promise<number | null> {
  const buy = await prisma.order.findFirst({ where: { positionId, intent: "OPEN", status: "FILLED" }, orderBy: { createdAt: "asc" }, select: { thesisId: true, triggerIds: true, expectation: true, decision: { select: { runId: true } } } });
  return buy && parseExpectation(buy.expectation)?.setupId === "MOMENTUM_FLAG" ? priceAbove((await fireBehind(buy))?.triggerCondition) : null;
}

/** The positions of these theses (every one whose orders name one of them): thesis id by position id. */
export async function positionsOfTheses(thesisIds: readonly string[]): Promise<Map<string, string>> {
  const ids = Array.from(new Set(thesisIds));
  return ids.length ? links({ thesisId: { in: ids } }) : new Map();
}
