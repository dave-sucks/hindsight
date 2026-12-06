/**
 * A watch that ends takes its buys with it: nothing is left to buy on.
 *
 * A watch ends three ways, each retiring the thesis as dropped: a Stop watching
 * line fires (lib/agent/triggers/stop-watching.ts), an analyst stops watching
 * (the stop_watching tool), or you remove the stock from the watchlist
 * (removeWatchlistItem). Each does the same two things here:
 *
 *   - before the watch ends, a buy working at the broker (approved, not filled)
 *     is cancelled there (`cancelWorkingBuys`). A buy that filled first makes
 *     the stock a holding, so the watch does not end: the order sync records
 *     the fill and moves the stock onto Holding with its floor. Until
 *     2026-12-06 nothing cancelled it, and a fill after the watch ended left
 *     shares with no thesis and no floor (the fill moves only a stock still
 *     watched onto Holding, armHeldLadderOnFill).
 *   - in the write that ends the watch, a buy waiting for your approval is
 *     withdrawn and its staged position cancelled (`withdrawWaitingBuys`).
 *
 * Nothing here sells: a holding's shares are sold only by a sale.
 */
import { prisma } from "@/lib/prisma";
import { cancelPosition } from "@/lib/actions/closeTrade.actions";

type TransactionClient = Omit<typeof prisma, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">;

/** Why a watch's buys went, in a few words: on the cancelled position, and after "Withdrawn:" on a waiting card. */
export const ANALYST_STOPPED_WATCHING = "its analyst stopped watching the stock";
export const YOU_REMOVED_THE_WATCH = "you removed the stock from the watchlist";

/**
 * Cancel at the broker every buy this watch has working. Comes back `refused`, in words,
 * when the watch must stay: a buy filled before the cancel landed, or the broker could not
 * confirm the cancel (nothing is guessed; the order sync settles it).
 */
export async function cancelWorkingBuys(thesisId: string, why: string): Promise<{ cancelled: number } | { refused: string }> {
  const working = await prisma.order.findMany({
    where: { thesisId, intent: "OPEN", status: "PENDING", position: { status: "OPEN" } },
    select: { positionId: true, symbol: true },
  });
  const positions = [...new Map(working.map((o) => [o.positionId, o.symbol])).entries()];
  let cancelled = 0;
  for (const [positionId, symbol] of positions) {
    try {
      const out = await cancelPosition(positionId, { source: "watch-ended", words: `The buy was cancelled: ${why}.` });
      // Nothing left waiting: the order sync settled it a moment ago.
      if (out && "refused" in out) continue;
      cancelled++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[watch-ends] ${symbol}'s working buy could not be cancelled; the watch stays: ${msg}`);
      return {
        refused: /raced an Alpaca fill/.test(msg)
          ? `${symbol}'s buy filled before it could be cancelled: the shares are bought, so ${symbol} is a holding, not a watch. The order sync records the fill within 5 minutes.`
          : `${symbol}'s buy is working at the broker and the cancel could not be confirmed, so the watch stays. The order sync settles it within 5 minutes.`,
      };
    }
  }
  return { cancelled };
}

/** In the write that ends the watch: each buy waiting for approval withdrawn, its staged position cancelled. */
export async function withdrawWaitingBuys(tx: TransactionClient, thesisId: string, why: string, now: Date): Promise<number> {
  const waiting = await tx.order.findMany({
    where: { thesisId, intent: "OPEN", status: "AWAITING_APPROVAL" },
    select: { id: true, positionId: true },
  });
  let withdrawn = 0;
  for (const o of waiting) {
    const { count } = await tx.order.updateMany({ where: { id: o.id, status: "AWAITING_APPROVAL" }, data: { status: "WITHDRAWN", withdrawnReason: why } });
    if (count === 0) continue;
    withdrawn++;
    await tx.position.updateMany({ where: { id: o.positionId, status: "PENDING_APPROVAL" }, data: { status: "CANCELLED", closedAt: now, closeReason: "MANUAL" } });
  }
  return withdrawn;
}
