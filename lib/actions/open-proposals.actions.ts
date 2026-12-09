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
import { tradeActionOf, tradeLabel, type TradeTag } from "@/lib/trade-tag";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";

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

export interface OpenProposal {
  id: string;
  symbol: string;
  /** "Proposal · Buy", the label every surface draws. */
  label: string;
  positionId: string;
}

/**
 * Every trade waiting for the signed-in user's answer in the environment on
 * screen, oldest first. The app shell asks for it once a minute, so a
 * proposal that lands while the app is open shows without a refresh
 * (`components/ProposalWatch.tsx`). The environment comes back with them so
 * a switch between paper and live isn't read as new proposals. Null when
 * nobody is signed in, so the watcher can tell "none" from "couldn't ask".
 */
export async function getOpenProposals(): Promise<{ environment: string; proposals: OpenProposal[] } | null> {
  const user = await getSessionUser();
  if (!user) return null;
  const environment = await getCurrentEnvironment();
  const orders = await prisma.order.findMany({
    where: { userId: user.id, environment, status: "AWAITING_APPROVAL", ...notExpired(new Date()) },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { id: true, symbol: true, positionId: true, intent: true, side: true, position: { select: { direction: true } } },
  });
  const proposals = orders.flatMap((o) => {
    const action = tradeActionOf(o.intent, o.side, o.position?.direction);
    if (!action) return [];
    return [{ id: o.id, symbol: o.symbol, positionId: o.positionId, label: tradeLabel({ action, state: "proposed" }) }];
  });
  return { environment, proposals };
}
