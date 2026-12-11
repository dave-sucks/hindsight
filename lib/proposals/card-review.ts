/**
 * A waiting card's newest word: the analyst's newest review of the stock since
 * the card was made, and the price it was proposed at (the owner, 2026-12-02).
 * A review since is a note from a run of the card's own analyst (the analyst
 * whose thesis the order is on: the thesis's run's agent config) that started
 * after the order; the run that proposed it wrote the card's own reason
 * (lib/proposals/auto-writeup.ts). Another agent's note (the Portfolio
 * Manager's, the look back's: account runs, with no analyst) is never the
 * card's word; it stays in the stock's Activity (ER-156: ABBV's card read the
 * Portfolio Manager's "I would approve the waiting half buy").
 * The card shows the review's note in place of that reason and reads "Updated
 * Dec 2 at $150.53" with the move since it was proposed; the reason it was
 * proposed with stays on its Proposed line in Activity. A thesis with no
 * analyst has no review to show.
 *
 * A card made before the order kept its price (2026-11-14) takes the price
 * from the note it was proposed with.
 */
import { prisma } from "@/lib/prisma";
import { getBars, type AlpacaCredentials } from "@/lib/alpaca";
import type { ProposalUpdate } from "@/lib/types/thesis-sheet";

export async function cardReview(
  order: { id: string; createdAt: Date; proposedPrice: number | null },
  thesisId: string,
  analystId: string | null,
): Promise<{ update: ProposalUpdate | null; proposedPrice: number | null }> {
  const [newest, proposing] = await Promise.all([
    analystId
      ? prisma.thesisUpdate.findFirst({
          where: { thesisId, type: { in: ["UPDATED", "REVIEWED"] }, rationale: { not: null }, run: { agentConfigId: analystId, startedAt: { gt: order.createdAt } } },
          orderBy: { timestamp: "desc" },
          select: { timestamp: true, priceAtTime: true, rationale: true },
        })
      : null,
    order.proposedPrice == null ? prisma.thesisUpdate.findFirst({ where: { tradeId: order.id }, select: { priceAtTime: true } }) : null,
  ]);
  const note = newest?.rationale?.trim();
  return {
    update: newest && note ? { at: newest.timestamp.toISOString(), price: newest.priceAtTime ?? null, note } : null,
    proposedPrice: order.proposedPrice ?? proposing?.priceAtTime ?? null,
  };
}

/**
 * The price each order was proposed at: its own; on a card older than the
 * saved price, the note it was proposed with; else the market's at the minute
 * it was placed (the first 1-minute bar from then). Missing when none is found.
 */
export async function proposedPriceOf(
  orders: Array<{ id: string; symbol?: string; createdAt: Date; proposedPrice: number | null }>,
  creds?: AlpacaCredentials,
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const o of orders) if (o.proposedPrice != null) out.set(o.id, o.proposedPrice);
  const missing = orders.filter((o) => o.proposedPrice == null);
  if (!missing.length) return out;
  try {
    const notes = await prisma.thesisUpdate.findMany({ where: { tradeId: { in: missing.map((o) => o.id) }, priceAtTime: { not: null } }, select: { tradeId: true, priceAtTime: true } });
    for (const n of notes) if (n.tradeId && n.priceAtTime != null && !out.has(n.tradeId)) out.set(n.tradeId, n.priceAtTime);
  } catch (err) {
    console.warn("[card-review] proposal notes lookup failed:", err);
  }
  const symbols = new Map<string, string>();
  const unsymboled = missing.filter((o) => !out.has(o.id) && !o.symbol).map((o) => o.id);
  if (unsymboled.length) {
    for (const r of await prisma.order.findMany({ where: { id: { in: unsymboled } }, select: { id: true, symbol: true } }).catch(() => [])) symbols.set(r.id, r.symbol);
  }
  await Promise.all(
    missing
      .filter((o) => !out.has(o.id))
      .map(async (o) => {
        const symbol = o.symbol ?? symbols.get(o.id);
        if (!symbol) return;
        try {
          const bars = await getBars(symbol, { start: o.createdAt.toISOString(), end: new Date(o.createdAt.getTime() + 15 * 60_000).toISOString(), timeframe: "1Min", limit: 1 }, creds);
          const close = bars[0]?.close;
          if (typeof close === "number" && close > 0) out.set(o.id, close);
        } catch (err) {
          console.warn(`[card-review] minute bar for ${symbol} at ${o.createdAt.toISOString()} unavailable:`, err instanceof Error ? err.message : err);
        }
      }),
  );
  return out;
}
