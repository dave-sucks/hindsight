/**
 * activity-feed.server.ts — loads one stock's feed (activity-feed.ts) from the
 * database, for the two routes the sheet reads: the Activity tab (every
 * line) and the dossier (the newest 5 with a note). The agents' read loads the same
 * inputs in bulk in lib/agent/work-inputs.ts.
 *
 * Order → thesis: `Order.thesisId` when set (every order since 2026-08-18),
 * else the (analyst, ticker) fallback bounded to the thesis's lifetime, so a
 * re-minted ticker never inherits its predecessor's proposals. Close-side
 * paperwork can land up to three days after the thesis retires.
 */
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { activityFeed, type FeedItem, type ProposalOrder } from "@/lib/thesis/activity-feed";
import { inStockActivity, noteLine } from "@/lib/agent/shared-notes";
import { loadNotesSince } from "@/lib/agent/shared-notes.server";
import { appOf, isAppRun } from "@/lib/runs/app-run";

export const FEED_ORDER_SELECT = {
  id: true, status: true, intent: true, side: true, quantity: true, symbol: true, rationale: true, rejectionMessage: true,
  expiresAt: true, withdrawnReason: true, alpacaConfirmedAt: true, filledPrice: true, proposedPrice: true, createdAt: true, updatedAt: true, positionId: true,
  triggerIds: true, proposedAt: true, filledAt: true, move: true, position: { select: { avgCost: true } },
} as const;

/** A saved Activity line as the feed reads it: the stock's tab, and the homepage's notes on its orders (account-activity.server.ts). */
export const FEED_LINE_SELECT = {
  id: true, timestamp: true, type: true, summary: true, rationale: true, fieldChanges: true, priceAtTime: true,
  positionAtTime: true, triggerId: true, signalIds: true, runId: true, tradeId: true, run: { select: { mode: true, startedAt: true, agentConfig: { select: { name: true } } } },
  verdict: true, decision: true, decisionRefused: true, answersUpdateId: true, answers: { select: { timestamp: true } },
  triggerAction: true, triggerCondition: true,
} as const;

export interface FeedThesis {
  id: string;
  ticker: string;
  createdAt: Date;
  closedAt: Date | null;
  invalidatedAt: Date | null;
  analystId: string | null;
}

/** The newest `limit` lines of the stock's feed. */
export async function loadActivityFeed(thesis: FeedThesis, limit: number): Promise<FeedItem[]> {
  const updates = await prisma.thesisUpdate.findMany({
    where: { thesisId: thesis.id },
    orderBy: { timestamp: "desc" },
    take: limit,
    select: FEED_LINE_SELECT,
  });

  // A connected app's day has no analyst: its lines are the app's, by name.
  const appDays = [...new Set(updates.flatMap((u) => (u.runId && isAppRun(u.runId) ? [u.runId] : [])))];
  const apps = new Map(appDays.length ? (await prisma.researchRun.findMany({ where: { id: { in: appDays } }, select: { id: true, parameters: true } })).map((r) => [r.id, appOf(r)]) : []);
  const lines = updates.map((u) => {
    const app = apps.get(u.runId ?? "");
    return app && u.run ? { ...u, run: { ...u.run, agentConfig: { name: app } } } : u;
  });

  const terminalAt = thesis.closedAt ?? thesis.invalidatedAt ?? null;
  const graceEnd = terminalAt ? new Date(terminalAt.getTime() + 3 * 86_400_000) : null;
  const fallbackBase: Prisma.OrderWhereInput | null = thesis.analystId
    ? { thesisId: null, symbol: thesis.ticker, position: { analystId: thesis.analystId } }
    : null;
  const orders = await prisma.order.findMany({
    where: {
      OR: [
        { thesisId: thesis.id },
        ...(fallbackBase ? [{ ...fallbackBase, createdAt: { gte: thesis.createdAt, ...(terminalAt ? { lte: terminalAt } : {}) } }] : []),
        ...(fallbackBase && terminalAt && graceEnd
          ? [{ ...fallbackBase, intent: { in: ["CLOSE", "PARTIAL_CLOSE"] }, createdAt: { gt: terminalAt, lte: graceEnd } }]
          : []),
      ],
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: FEED_ORDER_SELECT,
  });

  // The shared notes that reach the stock (lib/agent/shared-notes.ts): a note
  // naming it, and a note to the account or its analyst written
  // while it was on the book. Each is one line.
  let notes: ReturnType<typeof noteLine>[] = [];
  try {
    const owner = await prisma.thesis.findUnique({ where: { id: thesis.id }, select: { userId: true } });
    if (owner) {
      const stock = { ticker: thesis.ticker, analystId: thesis.analystId, createdAt: thesis.createdAt, endedAt: terminalAt };
      notes = (await loadNotesSince(owner.userId, thesis.createdAt)).filter((n) => inStockActivity(n, stock)).map((n) => noteLine(n, thesis.ticker));
    }
  } catch {
    // A note is never worth failing the tab over.
  }

  return activityFeed({ updates: [...lines, ...notes], orders: orders as unknown as ProposalOrder[], limit });
}
