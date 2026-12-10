/**
 * The database a replayed case's gained reads are answered from
 * (./frozen-reads.ts), read-only: one account's book, as of the case's
 * moment. Orders' proposal prices, when they were proposed and answered
 * (`answeredAt`, lib/thesis/activity-feed.ts) and their fills, the stored daily bars
 * (lib/discovery/pick-grades-load.ts) and the status changes on the book's
 * stocks up to the moment.
 */
import { prisma } from "@/lib/prisma";
import { loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { answeredAt } from "@/lib/thesis/activity-feed";
import type { AsOf, OrderAsOf, StatusChange } from "./frozen-reads";

export function asOfDatabase(book: { accountId: string; environment: "PAPER" | "LIVE" }, at: Date): AsOf {
  return {
    async orders(orderIds) {
      const rows = await prisma.order.findMany({
        where: { id: { in: orderIds } },
        select: { id: true, status: true, proposedPrice: true, proposedAt: true, alpacaConfirmedAt: true, expiresAt: true, updatedAt: true, filledPrice: true, filledAt: true },
      });
      const iso = (d: Date | null) => d?.toISOString() ?? null;
      return new Map(rows.map((r): [string, OrderAsOf] => [r.id, { proposedPrice: r.proposedPrice, proposedAt: iso(r.proposedAt), answeredAt: iso(answeredAt(r)), filledPrice: r.filledPrice, filledAt: iso(r.filledAt) }]));
    },
    // Up to the moment's own day: nothing stored later is read.
    bars: (tickers, from) => loadDailyBars(tickers, from, etDateOf(at)),
    async statusChanges() {
      // Each change of a stock's status, read off its Activity: its own words and the status it went to.
      const rows = await prisma.thesisUpdate.findMany({
        where: { timestamp: { lte: at }, thesis: { accountId: book.accountId, researchRun: { environment: book.environment } } },
        select: { thesisId: true, timestamp: true, fieldChanges: true, rationale: true, thesis: { select: { ticker: true, researchRun: { select: { agentConfig: { select: { name: true } } } } } } },
        orderBy: { timestamp: "asc" },
      });
      return rows.flatMap((r): StatusChange[] => {
        const changes = r.fieldChanges as { status?: { to?: unknown }; retiredReason?: { to?: unknown } } | null;
        const to = changes?.status?.to;
        const retiredReason = typeof changes?.retiredReason?.to === "string" ? changes.retiredReason.to : null;
        const analyst = r.thesis.researchRun?.agentConfig?.name ?? null;
        return typeof to === "string" ? [{ thesisId: r.thesisId, ticker: r.thesis.ticker, at: r.timestamp, to, why: r.rationale, retiredReason, analyst }] : [];
      });
    },
  };
}
