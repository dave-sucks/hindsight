"use server";

/**
 * The trade waiting for the owner's answer on each of these theses, as the
 * tag every surface draws (lib/trade-tag.ts): "Proposal · Buy". The chat's
 * thesis rows show it in place of the stock's status while it waits. Read-only,
 * the signed-in user's own orders; a thesis with nothing waiting is left out.
 */
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth/session";
import { notExpired } from "@/lib/proposals/position-lock";
import { tradeActionOf, type TradeTag } from "@/lib/trade-tag";

export async function getOpenProposalTags(thesisIds: string[]): Promise<Record<string, TradeTag>> {
  const user = await getSessionUser();
  if (!user) return {};
  const ids = Array.from(new Set(thesisIds.filter((id) => typeof id === "string" && id.length > 0))).slice(0, 100);
  if (ids.length === 0) return {};
  const orders = await prisma.order.findMany({
    where: { userId: user.id, status: "AWAITING_APPROVAL", thesisId: { in: ids }, ...notExpired(new Date()) },
    orderBy: { createdAt: "asc" },
    select: { thesisId: true, intent: true, side: true, position: { select: { direction: true } } },
  });
  const out: Record<string, TradeTag> = {};
  for (const o of orders) {
    const action = tradeActionOf(o.intent, o.side, o.position?.direction);
    // One trade per stock waits for the owner; the oldest is the one he sees.
    if (o.thesisId && action && !out[o.thesisId]) out[o.thesisId] = { action, state: "proposed" };
  }
  return out;
}
