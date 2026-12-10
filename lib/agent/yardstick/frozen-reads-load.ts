/**
 * The database a replayed case's gained reads are answered from
 * (./frozen-reads.ts), read-only: one account's book, as of the case's
 * moment. Orders' proposal prices, the stored daily bars
 * (lib/discovery/pick-grades-load.ts) and the status changes on the book's
 * stocks up to the moment.
 */
import { prisma } from "@/lib/prisma";
import { loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { etDateOf } from "@/lib/market-data/intraday-window";
import type { AsOf, StatusChange } from "./frozen-reads";

export function asOfDatabase(book: { accountId: string; environment: "PAPER" | "LIVE" }, at: Date): AsOf {
  return {
    async proposedPrices(orderIds) {
      const rows = await prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, proposedPrice: true } });
      return new Map(rows.flatMap((r) => (r.proposedPrice != null ? [[r.id, r.proposedPrice] as [string, number]] : [])));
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
