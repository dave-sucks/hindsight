/**
 * Every trade waiting for one user's answer in one environment, oldest first,
 * as the label every surface draws ("Proposal · Buy"). Read by
 * GET /api/proposals, which the app shell asks once a minute
 * (`components/ProposalWatch.tsx`).
 */
import { prisma } from "@/lib/prisma";
import { notExpired } from "@/lib/proposals/position-lock";
import { tradeActionOf, tradeLabel } from "@/lib/trade-tag";

export interface OpenProposal {
  id: string;
  symbol: string;
  label: string;
  positionId: string;
}

export async function openProposals(userId: string, environment: string): Promise<OpenProposal[]> {
  const orders = await prisma.order.findMany({
    where: { userId, environment, status: "AWAITING_APPROVAL", ...notExpired(new Date()) },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { id: true, symbol: true, positionId: true, intent: true, side: true, position: { select: { direction: true } } },
  });
  return orders.flatMap((o) => {
    const action = tradeActionOf(o.intent, o.side, o.position?.direction);
    if (!action) return [];
    return [{ id: o.id, symbol: o.symbol, positionId: o.positionId, label: tradeLabel({ action, state: "proposed" }) }];
  });
}
