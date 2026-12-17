/**
 * The position lock, and what it protects: how much of a position can still
 * be sold or bought, and the proposals a sale makes moot.
 *
 * SMMT 2026-09-15 (LIVE): the $17.40 floor and the 8% trail fired on the same
 * check and two runs each staged a full 450-share close 180 ms apart — the old
 * duplicate check was a plain read before the write, so both got past it.
 * `lockPositionSales` locks the position row first, so two writers on one
 * position take turns and the second sees the first's order.
 */

import { prisma } from "@/lib/prisma";
import { endCard } from "@/lib/proposals/card-end";

/** A proposal past its expiry can't be approved, so from then on it waits for nothing (the sweeper marks it EXPIRED within 30 min). */
export const notExpired = (now: Date) => ({ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] });

/**
 * What waits for the owner: a trade awaiting his answer whose close hasn't come. The one rule every reader of what
 * waits uses (`get_trades`, the stock table's cell, the approvals screen, the one-trade-per-stock check): a `where` to spread (its `AND` holds the close, so a caller's own `AND` joins it).
 */
export const waitingNow = (now: Date) => ({ status: "AWAITING_APPROVAL" as const, AND: [notExpired(now)] });

/** The same rule on an order already read. */
export const isWaiting = (o: { status: string; expiresAt?: Date | string | null }, now: Date): boolean =>
  o.status === "AWAITING_APPROVAL" && (o.expiresAt == null || new Date(o.expiresAt).getTime() > now.getTime());

/** A sale still under way: sent to Alpaca, or proposed and not past its expiry. */
export const saleUnderWay = (now: Date) => [{ status: "PENDING" as const }, { status: "AWAITING_APPROVAL" as const, ...notExpired(now) }];

type TransactionClient = Omit<
  typeof prisma,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
>;

/**
 * Lock the position row for the rest of the transaction, then read what can
 * still be sold: the shares held (0 unless OPEN), the sells already sent to
 * Alpaca (PENDING) and a full close waiting for approval. `sellable` is held
 * minus the shares in sent trims; a sent full close leaves nothing. Call it
 * first inside every transaction that queues, sizes or approves a sale — the
 * lock is what makes the read and the write one step.
 *
 * A trim is a plain market sell (closePositionPartial), same as a full close,
 * so either one sized past what is held opens a short on a margin account.
 */
export async function lockPositionRow(
  tx: TransactionClient,
  positionId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "Position" WHERE id = ${positionId} FOR NO KEY UPDATE`;
}

export async function lockPositionSales(
  tx: TransactionClient,
  positionId: string,
  exceptOrderId?: string,
) {
  await lockPositionRow(tx, positionId);
  const position = await tx.position.findUnique({
    where: { id: positionId },
    select: { status: true, quantity: true },
  });
  const open = await tx.order.findMany({
    where: {
      positionId,
      OR: saleUnderWay(new Date()),
      intent: { in: ["CLOSE", "PARTIAL_CLOSE"] },
      ...(exceptOrderId ? { id: { not: exceptOrderId } } : {}),
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, status: true, intent: true, quantity: true, expiresAt: true, rationale: true, idempotencyKey: true },
  });
  const sent = open.filter((o) => o.status === "PENDING");
  const sentClose = sent.find((o) => o.intent === "CLOSE") ?? null;
  const sentTrims = sent.filter((o) => o.intent === "PARTIAL_CLOSE");
  const held = position?.status === "OPEN" ? position.quantity : 0;
  const inSentTrims = sentTrims.reduce((n, o) => n + o.quantity, 0);
  return {
    held,
    sellable: sentClose ? 0 : Math.max(0, held - inSentTrims),
    sentClose,
    sentTrim: sentTrims[0] ?? null,
    waitingClose:
      open.find((o) => o.status === "AWAITING_APPROVAL" && o.intent === "CLOSE") ?? null,
  };
}

/**
 * Cancel the still-AWAITING_APPROVAL proposals on a position that a sale made
 * moot — it closed by another path (an Auto-sell, a tactical run,
 * the user; SMTC + MTSI, 2026-06-17), or Alpaca just accepted an approved
 * full close of it.
 *
 * Adds are swept alongside sales (DAV-298). An add left in the queue after
 * its position closed is worse than a stale sale: approving it buys shares at
 * the broker that no position row covers, so they carry no stop, no trigger
 * and no thesis, and every run, the book-health numbers and the scorecard are
 * blind to them.
 *
 * Call this AFTER the sale is committed / accepted (fail-soft side effect — a
 * cleanup failure must not undo a real sale). Idempotent: a no-op when there
 * are no open proposals to cancel.
 */
export async function cancelOrphanedSellProposals(
  positionId: string,
  /** The order that actually sold — never cancel it. */
  exceptOrderId?: string,
  why = "position closed by another path before this proposal was approved",
): Promise<number> {
  try {
    return await prisma.$transaction(async (tx) => {
      const waiting = await tx.order.findMany({
        where: {
          positionId,
          status: "AWAITING_APPROVAL",
          // A move of a holding that is gone has nothing left to move (review of #1246).
          intent: { in: ["CLOSE", "PARTIAL_CLOSE", "ADD", "MOVE"] },
          ...(exceptOrderId ? { id: { not: exceptOrderId } } : {}),
        },
        select: { id: true, positionId: true, intent: true },
      });
      // Each ends through the one card-ending write (./card-end.ts); none is a buy, so no staged position goes with it.
      const now = new Date();
      let count = 0;
      for (const card of waiting) {
        const { ended } = await endCard(tx, card, { status: "CANCELLED", alpacaConfirmedAt: now, rejectionMessage: `Auto-cancelled — ${why}.` }, now);
        if (ended) count++;
      }
      if (count > 0) {
        await tx.positionEvent.create({
          data: {
            positionId,
            eventType: "PRICE_CHECK",
            description: `Auto-cancelled ${count} pending proposal(s) — ${why}.`,
            priceAt: null,
          },
        });
      }
      return count;
    });
  } catch (err) {
    console.warn(
      `[cancelOrphanedSellProposals] failed for position ${positionId}:`,
      err instanceof Error ? err.message : err,
    );
    return 0;
  }
}

/**
 * Under the position lock: what this analyst already has in this stock — the
 * value of the shares held, at cost, and the shares in adds already sent to
 * Alpaca and not yet filled. The "most in one stock" limit is checked against
 * this at approval, because two adds queued while both fit can stop fitting
 * once one of them is sent (DAV-283).
 *
 * Held shares are valued at cost, the way the limit is checked when an add is
 * queued. Shares still being bought are the caller's to value — at the live
 * price, which is what they will actually cost.
 */
export async function lockPositionBuys(
  tx: TransactionClient,
  positionId: string,
  exceptOrderId?: string,
) {
  await lockPositionRow(tx, positionId);
  const position = await tx.position.findUnique({
    where: { id: positionId },
    select: { status: true, quantity: true, avgCost: true, analystId: true },
  });
  // Adds only: a position's own opening buy is already in its share count,
  // so counting that order too would charge the same shares twice.
  const sent = await tx.order.findMany({
    where: {
      positionId,
      status: "PENDING",
      intent: "ADD",
      ...(exceptOrderId ? { id: { not: exceptOrderId } } : {}),
    },
    select: { quantity: true },
  });
  const costPrice = position?.avgCost ?? 0;
  const held = position && position.status !== "CLOSED" ? position.quantity : 0;
  return {
    costPrice,
    /** OPEN / CLOSED / PENDING_APPROVAL — an add to anything but OPEN buys shares nothing tracks. */
    status: position?.status ?? null,
    analystId: position?.analystId ?? null,
    heldValue: held * costPrice,
    sentShares: sent.reduce((n, o) => n + o.quantity, 0),
  };
}
