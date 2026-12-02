/**
 * A waiting card's newest word: the analyst's newest review of the stock since
 * the card was made, and the price it was proposed at (the owner, 2026-12-02).
 * A review since is a note from a run that started after the order; the run
 * that proposed it wrote the card's own reason (lib/proposals/auto-writeup.ts).
 * The card shows the review's note in place of that reason and reads "Updated
 * Dec 2 at $150.53" with the move since it was proposed; the reason it was
 * proposed with stays on its Proposed line in Activity.
 *
 * A card made before the order kept its price (2026-11-14) takes the price
 * from the note it was proposed with.
 */
import { prisma } from "@/lib/prisma";
import type { ProposalUpdate } from "@/lib/types/thesis-sheet";

export async function cardReview(
  order: { id: string; createdAt: Date; proposedPrice: number | null },
  thesisId: string,
): Promise<{ update: ProposalUpdate | null; proposedPrice: number | null }> {
  const [newest, proposing] = await Promise.all([
    prisma.thesisUpdate.findFirst({
      where: { thesisId, type: { in: ["UPDATED", "REVIEWED"] }, rationale: { not: null }, run: { startedAt: { gt: order.createdAt } } },
      orderBy: { timestamp: "desc" },
      select: { timestamp: true, priceAtTime: true, rationale: true },
    }),
    order.proposedPrice == null ? prisma.thesisUpdate.findFirst({ where: { tradeId: order.id }, select: { priceAtTime: true } }) : null,
  ]);
  const note = newest?.rationale?.trim();
  return {
    update: newest && note ? { at: newest.timestamp.toISOString(), price: newest.priceAtTime ?? null, note } : null,
    proposedPrice: order.proposedPrice ?? proposing?.priceAtTime ?? null,
  };
}
