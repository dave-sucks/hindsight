/**
 * The one write that ends a waiting card (docs/plans/TOOLS.md §5). A card ends on the owner's answer (approved,
 * declined), its analyst or the Portfolio Manager taking it back, a newer card of its kind, its watch ending, its
 * time (card-life.ts, pure), or an approval that finds nothing left to trade. Every one is the same write: the
 * order leaves AWAITING_APPROVAL only if it is still waiting, so two answers can't both land, and a buy taken down
 * takes the position it staged with it (a position never held). Whoever ends it says why in the order's own
 * columns and writes its own event and Activity line.
 */
import type { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";

/** The client the card is ended with: the transaction it belongs to. */
export type CardEndWriter = Pick<typeof prisma, "order" | "position">;

/** How a card ends: its new status and the columns that say why (a note, a reason, when the broker was told). */
export type CardEnd = Prisma.OrderUpdateManyMutationInput & {
  status: "APPROVED" | "PENDING" | "EXPIRED" | "WITHDRAWN" | "REJECTED" | "CANCELLED";
};

/** The ends that take a card down: a buy taken down takes its staged position with it. */
const TAKEN_DOWN = new Set<CardEnd["status"]>(["EXPIRED", "WITHDRAWN", "REJECTED", "CANCELLED"]);

/**
 * End the card if it still waits. `ended` false means it was answered first (nothing written); `cancelledPosition`
 * says a buy's staged position went with it.
 */
export async function endCard(
  tx: CardEndWriter,
  card: { id: string; positionId: string; intent: string | null },
  end: CardEnd,
  now: Date,
): Promise<{ ended: boolean; cancelledPosition: boolean }> {
  const { count } = await tx.order.updateMany({ where: { id: card.id, status: "AWAITING_APPROVAL" }, data: end });
  if (count === 0) return { ended: false, cancelledPosition: false };
  if (!TAKEN_DOWN.has(end.status) || (card.intent ?? "OPEN") !== "OPEN") return { ended: true, cancelledPosition: false };
  const staged = await tx.position.updateMany({
    where: { id: card.positionId, status: "PENDING_APPROVAL" },
    data: { status: "CANCELLED", closedAt: now, closeReason: "MANUAL" },
  });
  return { ended: true, cancelledPosition: staged.count > 0 };
}
