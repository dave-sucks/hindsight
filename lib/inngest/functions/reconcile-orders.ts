/**
 * Reconcile Pending Orders — Workstream A v2.
 *
 * Two recovery paths:
 *
 *   1. PENDING + alpacaOrderId set
 *      We submitted to Alpaca and got an id back, but our 5s in-process poll
 *      didn't see a fill. Look up by id and resolve to FILLED / CANCELLED /
 *      REJECTED / still-pending.
 *
 *   2. PENDING + alpacaOrderId NULL + idempotencyKey set  (new in DB-first)
 *      The DB-first write committed but the Alpaca call either never returned
 *      or crashed before we stored the alpacaOrderId. Look up by
 *      client_order_id (the idempotencyKey we sent on submit) and adopt
 *      whatever Alpaca actually has — or mark REJECTED if Alpaca has no
 *      record (the call never landed).
 *
 * FILLED handling dispatches on Order.intent:
 *   OPEN          → update Position.avgCost to real fill, log OPENED, and the stock onto Holding
 *   CLOSE         → Position.status=CLOSED with realized P&L, log CLOSED, and the stock off Holding
 *   PARTIAL_CLOSE → Position.quantity -= filledQty, realize partial P&L
 *   ADD           → Position.quantity += filledQty, recompute avgCost
 *   (null/legacy) → fall back to side-based dispatch (BUY=open, SELL=close)
 *
 * Runs every 5 minutes 4 AM – 8 PM ET, Mon–Fri.
 */

import { takeOffFilled } from "@/lib/agent/triggers/filled";
import { inngest } from "@/lib/inngest/client";
import { prisma } from "@/lib/prisma";
import {
  getOrder,
  getOrderByClientOrderId,
  type AlpacaCredentials,
  type AlpacaOrder,
} from "@/lib/alpaca";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { SEND_IN_FLIGHT_MS } from "@/lib/actions/closeTrade.actions";
import {
  cancelOrphanedSellProposals,
  lockPositionRow,
} from "@/lib/proposals/position-lock";
import { randomUUID } from "node:crypto";
import { acceptedOps, applyTriggerOps } from "@/lib/agent/triggers/ops";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";
import type { Trigger } from "@/lib/agent/triggers/types";
import { autoStopFillOps, loadAutoStop } from "@/lib/trading/auto-stop";
import { sendBuyFilled } from "@/lib/proposals/after-buy";
import { armHeldLadderOnFill, closeThesisForPosition } from "@/lib/proposals/thesis-flips";
import { MANUAL_RATIONALE } from "@/lib/trading/manual-order-rules";

const FIVE_MIN_CRON = "TZ=America/New_York */5 4-19 * * 1-5";

interface PendingOrderRow {
  id: string;
  userId: string;
  environment: string;
  positionId: string;
  symbol: string;
  side: string;
  quantity: number;
  alpacaOrderId: string | null;
  idempotencyKey: string | null;
  /** When the send left: an approval's stamp, or the row's creation for a buy placed with no card (a string once through a step). */
  alpacaSubmittedAt?: Date | string | null;
  createdAt?: Date | string | null;
  intent: string | null;
  closeReason: string | null;
  closeSource: string | null;
  /** A sale's words, for the stock's line when the sale fills here. */
  rationale?: string | null;
  /** The triggers a proposal answered: a filled trim or add takes them off the stock (lib/agent/triggers/filled). */
  thesisId?: string | null;
  triggerIds?: string[];
}

/** Sent in the last two minutes (an approval's stamp, or the row's creation for a buy with no card): its send may still land. */
function stillLanding(order: Pick<PendingOrderRow, "alpacaSubmittedAt" | "createdAt">, now: Date): boolean {
  const sentAt = order.alpacaSubmittedAt ?? order.createdAt;
  return !!sentAt && now.getTime() - new Date(sentAt).getTime() < SEND_IN_FLIGHT_MS;
}

export const reconcileOrders = inngest.createFunction(
  {
    id: "reconcile-pending-orders",
    name: "Reconcile Pending Orders",
    retries: 0,
  },
  { cron: FIVE_MIN_CRON },
  async ({ step }) => {
    // 1. Fetch every PENDING order. We can recover orders even without an
    // alpacaOrderId now, as long as they have an idempotencyKey.
    const pending = await step.run("fetch-pending-orders", async () => {
      return prisma.order.findMany({
        where: {
          status: "PENDING",
          OR: [
            { alpacaOrderId: { not: null } },
            { idempotencyKey: { not: null } },
          ],
        },
        select: {
          id: true,
          userId: true,
          environment: true,
          positionId: true,
          symbol: true,
          side: true,
          quantity: true,
          alpacaOrderId: true,
          idempotencyKey: true,
          alpacaSubmittedAt: true,
          createdAt: true,
          intent: true,
          closeReason: true,
          closeSource: true,
          rationale: true,
          thesisId: true,
          triggerIds: true,
        },
      });
    });

    if (pending.length === 0) {
      return { checked: 0, reason: "no-pending-orders" };
    }

    // Group by (userId, environment) so each cohort hits the matching
    // Alpaca account. A user may hold pending orders in both PAPER and LIVE
    // simultaneously; using one set of creds for both would query the wrong
    // host for half of them and miss every match.
    const byUserEnv = new Map<string, PendingOrderRow[]>();
    for (const o of pending) {
      const key = `${o.userId}|${o.environment}`;
      const arr = byUserEnv.get(key) ?? [];
      arr.push(o);
      byUserEnv.set(key, arr);
    }

    let filled = 0;
    let cancelled = 0;
    let rejected = 0;
    let adopted = 0;
    let stillPending = 0;
    let errors = 0;

    for (const [key, orders] of byUserEnv) {
      const [userId, environment] = key.split("|") as [string, "PAPER" | "LIVE"];
      const creds: AlpacaCredentials | undefined =
        (await resolveAlpacaCredentials(userId, environment)) ?? undefined;

      for (const order of orders) {
        await step.run(`reconcile-${order.id}`, async () => {
          try {
            // Resolve Alpaca's view of this order.
            let alpacaOrder: AlpacaOrder | null;
            let didAdopt = false;

            if (order.alpacaOrderId) {
              alpacaOrder = await getOrder(order.alpacaOrderId, creds);
            } else if (order.idempotencyKey) {
              // DB-first commit landed but Alpaca call result was lost.
              // Ask Alpaca: do you have anything with this client_order_id?
              alpacaOrder = await getOrderByClientOrderId(order.idempotencyKey, creds);
              // Sent in the last two minutes and not at the broker yet: the send may still land, so it is not taken as
              // never sent (the same grace cancelPosition gives, SEND_IN_FLIGHT_MS). The next pass reads it again.
              if (!alpacaOrder && stillLanding(order, new Date())) {
                stillPending++;
                return;
              }
              if (!alpacaOrder) {
                // Alpaca has no record — the submit never landed. Safe to mark REJECTED.
                console.error(
                  `CRITICAL-SYNC-RECOVERED [reconcile-orders] PENDING order ${order.id} has no Alpaca match by idem=${order.idempotencyKey.slice(0, 8)}; marking REJECTED. intent=${order.intent ?? "?"} symbol=${order.symbol}`,
                );
                await markOrderRejectedAndCancelPosition(order, "no Alpaca record by client_order_id");
                rejected++;
                return;
              }
              didAdopt = true;
              await prisma.order.update({
                where: { id: order.id },
                data: {
                  alpacaOrderId: alpacaOrder.id,
                  alpacaConfirmedAt: new Date(),
                },
              });
              adopted++;
            } else {
              // Should not happen given our query — but be defensive.
              stillPending++;
              return;
            }

            const status = alpacaOrder.status;

            // ── FILLED ────────────────────────────────────────────────────
            if (status === "filled" && alpacaOrder.filled_avg_price) {
              const fillPrice = parseFloat(alpacaOrder.filled_avg_price);
              const fillQty = alpacaOrder.filled_qty
                ? parseFloat(alpacaOrder.filled_qty)
                : order.quantity;
              const filledAt = alpacaOrder.filled_at
                ? new Date(alpacaOrder.filled_at)
                : new Date();

              if (await applyFill(order, fillPrice, fillQty, filledAt)) filled++;
              return;
            }

            // ── CANCELLED / REJECTED / EXPIRED ────────────────────────────
            if (["canceled", "cancelled", "expired", "rejected"].includes(status)) {
              // Partial-fill-on-terminal-status: Alpaca took some shares
              // before killing the rest. We must adopt the partial fill;
              // otherwise Alpaca holds shares the DB never sees (NVDA-2026-05).
              const partialQty = alpacaOrder.filled_qty
                ? parseFloat(alpacaOrder.filled_qty)
                : 0;
              const partialPrice = alpacaOrder.filled_avg_price
                ? parseFloat(alpacaOrder.filled_avg_price)
                : 0;
              if (partialQty > 0 && partialPrice > 0) {
                const partialFilledAt = alpacaOrder.filled_at
                  ? new Date(alpacaOrder.filled_at)
                  : new Date();
                if (await applyFill(order, partialPrice, partialQty, partialFilledAt)) filled++;
                return;
              }
              const finalStatus = status === "rejected" ? "REJECTED" : "CANCELLED";
              await markOrderTerminalAndMaybeCancelPosition(order, finalStatus, status);
              if (finalStatus === "REJECTED") rejected++;
              else cancelled++;
              return;
            }

            // ── Still pending ─────────────────────────────────────────────
            stillPending++;
            void didAdopt;
          } catch (err) {
            errors++;
            console.warn(
              `[reconcile-orders] failed to reconcile ${order.id} (alpaca=${order.alpacaOrderId ?? "null"} idem=${order.idempotencyKey?.slice(0, 8) ?? "null"}): ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        });
      }
    }

    return {
      checked: pending.length,
      filled,
      cancelled,
      rejected,
      adopted,
      stillPending,
      errors,
    };
  },
);

/**
 * A sale gets its post-trade write-up the moment it fills (DAV-304).
 *
 * `trade/closed` is what wakes the evaluator, and until now only
 * closeTrade.actions and the 5pm EOD sweep ever sent it. Every close that
 * lands through the approval seam — the principal approves a proposal, the
 * order goes to Alpaca, and THIS job applies the fill — waited for the
 * sweep. SMMT sold 2026-09-21 at 11:18 ET for +$1,157.94 and its write-up
 * appeared at 17:01, so for the rest of the trading day the best trade of
 * the month read as a sale nobody had graded.
 *
 * Fires only when the fill actually closed the position, and only when no
 * write-up exists yet. Fail-soft: a send that throws never turns a good
 * fill into a reconcile error.
 */
async function maybeEvaluateClosedPosition(order: PendingOrderRow): Promise<void> {
  if ((order.intent ?? (order.side === "BUY" ? "OPEN" : "CLOSE")) !== "CLOSE") return;
  try {
    const position = await prisma.position.findUnique({
      where: { id: order.positionId },
      select: {
        status: true,
        agentEvaluation: true,
        events: { where: { eventType: "EVALUATED" }, select: { id: true }, take: 1 },
      },
    });
    if (!position || position.status !== "CLOSED") return;
    if (position.agentEvaluation != null || position.events.length > 0) return;
    await inngest.send({ name: "trade/closed", data: { positionId: order.positionId } });
  } catch (err) {
    console.warn(
      `[reconcile-orders] could not request the post-trade write-up for ${order.positionId}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/**
 * A buy that fills here makes the stock a holding, the same move a sender
 * makes once the broker has the order (armHeldLadderOnFill): the watch
 * triggers off and the approved sale on. Without it, a buy whose send came back
 * uncertain (a timeout or a server error) but landed was filled here and left
 * the stock on Watching, where no sale trigger is read and After the buy, which
 * runs only on a holding, skipped it. A buy moved at its approval finds the
 * stock held and nothing changes. Fail-soft.
 */
async function moveStockOntoHolding(order: PendingOrderRow, fillPrice: number): Promise<void> {
  if ((order.intent ?? (order.side === "BUY" ? "OPEN" : "CLOSE")) !== "OPEN") return;
  try {
    const [position, buy] = await Promise.all([
      prisma.position.findUnique({
        where: { id: order.positionId },
        select: { status: true, analystId: true, symbol: true },
      }),
      // The buy's floor and its reason are on the order (g-floor-copy).
      prisma.order.findUnique({ where: { id: order.id }, select: { floor: true, floorReason: true, floorIsOwners: true } }),
    ]);
    if (!position || position.status !== "OPEN" || !position.analystId) return;
    const held = await prisma.thesis.count({
      where: { ticker: position.symbol, status: "HOLDING", researchRun: { agentConfigId: position.analystId } },
    });
    if (held > 0) return;
    await armHeldLadderOnFill({
      analystId: position.analystId,
      ticker: position.symbol,
      fillPrice,
      stopLoss: buy?.floor ?? null,
      // The Trade ticket's sale is yours, and so is one you typed in Edit & Approve, as its approval writes it.
      stopIsOwners: order.rationale === MANUAL_RATIONALE || buy?.floorIsOwners === true,
      stopReason: buy?.floorReason ?? null,
      positionId: order.positionId,
      via: "its fill",
    });
  } catch (err) {
    console.warn(
      `[reconcile-orders] ${order.symbol}'s buy filled; the stock could not be moved onto Holding: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/**
 * A whole sale that fills here moves the stock off Holding, the same flip a
 * sender makes when it sees the fill itself (closeThesisForPosition). Without
 * it, a sale whose fill came later than the sender's short wait (the Close
 * button while the market is shut, filled at the next open) closed the
 * position and left the stock reading Holding. A sale flipped at its approval
 * finds no holding here and nothing changes. It acts only when this fill closed
 * the position and the analyst has no other position open or waiting on the
 * stock, so a re-buy is never retired by an old sale. Fail-soft.
 */
async function moveStockOffHolding(order: PendingOrderRow, fillPrice: number): Promise<void> {
  if ((order.intent ?? (order.side === "BUY" ? "OPEN" : "CLOSE")) !== "CLOSE") return;
  try {
    const position = await prisma.position.findUnique({
      where: { id: order.positionId },
      select: { status: true, analystId: true, symbol: true, closeReason: true },
    });
    if (!position || position.status !== "CLOSED" || !position.analystId) return;
    const another = await prisma.position.count({
      where: { analystId: position.analystId, symbol: position.symbol, status: { in: ["OPEN", "PENDING_APPROVAL"] } },
    });
    if (another > 0) return;
    await closeThesisForPosition({
      analystId: position.analystId,
      ticker: position.symbol,
      positionId: order.positionId,
      closeReason: position.closeReason ?? order.closeReason ?? "MANUAL",
      rationale: order.rationale ?? null,
      priceAtTime: fillPrice,
    });
  } catch (err) {
    console.warn(
      `[reconcile-orders] ${order.symbol}'s sale filled; the stock could not be moved off Holding: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/**
 * After a reconciled CLOSE fill, void any stale sell proposals the agent
 * staged on the same position (a daily-run stop-close proposal that this fill
 * just made moot). Only for full CLOSE intents — a PARTIAL_CLOSE leaves the
 * position open, where other sell proposals can still be legitimate. Fail-soft.
 */
async function maybeCancelOrphanedSellProposals(order: PendingOrderRow): Promise<void> {
  const intent = order.intent ?? (order.side === "BUY" ? "OPEN" : "CLOSE");
  if (intent !== "CLOSE") return;
  await cancelOrphanedSellProposals(order.positionId, order.id);
}

/** A buy or an add that filled gets the run after it (lib/proposals/after-buy.ts). */
async function sendIfABuy(order: PendingOrderRow): Promise<void> {
  const intent = order.intent ?? (order.side === "BUY" ? "OPEN" : "CLOSE");
  if (intent === "OPEN" || intent === "ADD") await sendBuyFilled(order.id);
}

/** A fill applied once: the row flipped, a stale sale voided, and a buy's run asked for. A fill already applied does nothing. */
async function applyFill(order: PendingOrderRow, price: number, qty: number, at: Date): Promise<boolean> {
  if (!(await applyFillByIntent(order, price, qty, at))) return false;
  await maybeCancelOrphanedSellProposals(order);
  await sendIfABuy(order);
  return true;
}

/**
 * Apply a FILLED Alpaca order to the linked Position based on Order.intent.
 * Returns true if the row was actually flipped (idempotent — no-op if it was
 * already non-PENDING).
 */
async function applyFillByIntent(
  order: PendingOrderRow,
  fillPrice: number,
  fillQty: number,
  filledAt: Date,
): Promise<boolean> {
  const handled = await prisma.$transaction(async (tx) => {
    const updated = await tx.order.updateMany({
      where: { id: order.id, status: "PENDING" },
      data: {
        status: "FILLED",
        quantity: fillQty,
        filledPrice: fillPrice,
        filledQty: fillQty,
        filledAt,
      },
    });
    if (updated.count === 0) return false;

    // Take the position lock before reading it: this job and the agent's own
    // tools both apply fills, and a plain read-then-write loses one of two
    // fills that land together — the share count then reads high and the next
    // full close sells shares that are gone (DAV-283).
    await lockPositionRow(tx, order.positionId);
    const position = await tx.position.findUnique({
      where: { id: order.positionId },
    });
    if (!position) return true;

    // Dispatch on intent, fall back to side-based legacy behavior.
    const intent = order.intent ?? (order.side === "BUY" ? "OPEN" : "CLOSE");

    switch (intent) {
      case "OPEN": {
        if (position.status === "OPEN" && Math.abs(position.avgCost - fillPrice) > 0.01) {
          await tx.position.update({
            where: { id: position.id },
            data: { avgCost: fillPrice, quantity: fillQty, initialQty: fillQty },
          });
        }
        // Stop when buying put its sale under the price the buy was approved
        // at; the fill moves it under what was paid.
        await moveStopWhenBuyingToFill(tx, position.analystId, position.symbol, fillPrice, position.id);
        await tx.positionEvent.create({
          data: {
            positionId: position.id,
            eventType: "OPENED",
            description: `Reconciled: opening order filled at $${fillPrice.toFixed(2)} (${fillQty} shares)`,
            priceAt: fillPrice,
          },
        });
        break;
      }

      case "CLOSE": {
        if (position.status !== "OPEN") break;
        const realizedPnl =
          position.direction === "LONG"
            ? (fillPrice - position.avgCost) * position.quantity
            : (position.avgCost - fillPrice) * position.quantity;
        const positionCost = position.avgCost * position.quantity;
        const outcome: "WIN" | "LOSS" | "BREAKEVEN" =
          realizedPnl > 0.01 * positionCost
            ? "WIN"
            : realizedPnl < -0.01 * positionCost
              ? "LOSS"
              : "BREAKEVEN";
        const sign = realizedPnl >= 0 ? "+" : "";
        await tx.position.update({
          where: { id: position.id },
          data: {
            status: "CLOSED",
            closePrice: fillPrice,
            realizedPnl,
            outcome,
            closedAt: filledAt,
            // Audit fields. Precedence: an already-stamped Position value
            // (synchronous-fill close wrote it) wins; otherwise the
            // originating Order carries the real reason/source — every
            // intent="CLOSE" order is stamped at creation by
            // closeOpenPosition (the agent via close_position/manage_position,
            // an Auto-sell, or a manual UI close),
            // and that survives the proposal→approve seam. RECONCILED_FILL /
            // "reconcile" is the LAST resort — reserved for a true orphan
            // fill with no decision row behind it (e.g. the AMZN/TSM/NVDA/AMD
            // mystery closes on 2026-05-18). A real stop/target exit no
            // longer masquerades as a reconciliation artifact (the bug that
            // mislabeled Momentum Breakout's SMTC/MTSI/LRCX/MRVL 2026-06-17
            // and dropped them from win-rate/payoff/expectancy).
            closeReason:
              position.closeReason ??
              order.closeReason ??
              `RECONCILED_FILL ($${fillPrice.toFixed(2)})`,
            closeSource: position.closeSource ?? order.closeSource ?? "reconcile",
          },
        });
        await tx.positionEvent.create({
          data: {
            positionId: position.id,
            eventType: "CLOSED",
            description: `Reconciled: closing order filled at $${fillPrice.toFixed(2)}. P&L: ${sign}$${realizedPnl.toFixed(2)} — ${outcome}`,
            priceAt: fillPrice,
            pnlAt: realizedPnl,
          },
        });
        break;
      }

      case "PARTIAL_CLOSE": {
        if (position.status !== "OPEN") break;
        const newQty = Math.max(0, position.quantity - fillQty);
        const partialPnl =
          position.direction === "LONG"
            ? (fillPrice - position.avgCost) * fillQty
            : (position.avgCost - fillPrice) * fillQty;
        const sign = partialPnl >= 0 ? "+" : "";
        await tx.position.update({
          where: { id: position.id },
          data: { quantity: { decrement: fillQty } },
        });
        await tx.positionEvent.create({
          data: {
            positionId: position.id,
            eventType: "PARTIAL_CLOSE",
            description: `Reconciled: partial close filled. Sold ${fillQty} at $${fillPrice.toFixed(2)}. P&L: ${sign}$${partialPnl.toFixed(2)}. Remaining: ${newQty} shares.`,
            priceAt: fillPrice,
            pnlAt: partialPnl,
          },
        });
        break;
      }

      case "ADD": {
        if (position.status !== "OPEN") break;
        const newTotal = position.quantity + fillQty;
        const newAvg =
          newTotal > 0
            ? (position.avgCost * position.quantity + fillPrice * fillQty) / newTotal
            : position.avgCost;
        // Under the lock, so `position` is the live row: the new average is
        // computed from it and the share count grows by the fill.
        await tx.position.update({
          where: { id: position.id },
          data: { quantity: { increment: fillQty }, avgCost: newAvg },
        });
        await tx.positionEvent.create({
          data: {
            positionId: position.id,
            eventType: "ADDED",
            description: `Reconciled: add filled. Bought ${fillQty} at $${fillPrice.toFixed(2)}. New: ${newTotal} shares @ avg $${newAvg.toFixed(2)}.`,
            priceAt: fillPrice,
          },
        });
        break;
      }

      default:
        // Unknown intent — log and leave Position untouched.
        console.warn(
          `[reconcile-orders] order ${order.id} has unknown intent="${intent}"; FILLED with no Position mutation.`,
        );
    }

    return true;
  });

  // Outside the transaction, so a write-up is only requested for a fill that
  // actually committed (DAV-304). Here rather than at the two call sites
  // above: one place that knows a fill landed. The stock moves first, so the write-up reads it sold.
  if (handled) await moveStockOntoHolding(order, fillPrice);
  if (handled) await moveStockOffHolding(order, fillPrice);
  if (handled) await maybeEvaluateClosedPosition(order);
  // A filled trim or add uses up its trim or add triggers: the ones its proposal answered, and the stock's own that fired.
  if (handled && (order.intent === "PARTIAL_CLOSE" || order.intent === "ADD") && order.thesisId) {
    await takeOffFilled({ thesisId: order.thesisId, intent: order.intent, triggerIds: order.triggerIds ?? [], priceAtTime: fillPrice }).catch((err) =>
      console.error(`[reconcile-orders] order ${order.id} filled; its triggers could not be taken off:`, err instanceof Error ? err.message : err),
    );
  }
  return handled;
}

type TransactionClient = Omit<
  typeof prisma,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
>;

/**
 * Stop when buying wrote the holding's sale a set % under the price the buy
 * was approved at; once the fill lands, that sale moves to the same % under
 * what was paid (lib/trading/auto-stop.ts). Nothing else on the stock moves:
 * what we paid is the position's, never the thesis's.
 *
 * Idempotent and fail-soft: no matching thesis, no such sale, or the same
 * price, writes nothing.
 */
async function moveStopWhenBuyingToFill(
  tx: TransactionClient,
  analystId: string,
  symbol: string,
  paidPrice: number,
  positionId: string,
): Promise<void> {
  const thesis = await tx.thesis.findFirst({
    where: {
      ticker: symbol,
      status: "HOLDING",
      researchRun: { agentConfigId: analystId },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, ticker: true, direction: true, triggers: true },
  });
  if (!thesis) return;
  // The price the buy was made at is on the row that made the stock a holding (armHeldLadderOnFill).
  const promoted = await tx.thesisUpdate.findFirst({
    where: { thesisId: thesis.id, tradeId: positionId, type: "STATUS_CHANGED" },
    orderBy: { timestamp: "desc" },
    select: { priceAtTime: true },
  });
  const boughtAt = promoted?.priceAtTime != null ? Number(promoted.priceAtTime) : null;
  if (boughtAt == null || Math.abs(boughtAt - paidPrice) <= 0.01) return;
  const stored = parseTriggersResilient(thesis.triggers).triggers as Trigger[];
  const stopOps = autoStopFillOps({ triggers: stored, direction: thesis.direction, boughtAt, paid: paidPrice, setting: await loadAutoStop(analystId) });
  if (!stopOps.length) return;
  const moved = applyTriggerOps({ stored, ops: stopOps, direction: thesis.direction, status: "HOLDING", actor: "SYSTEM", mintId: () => randomUUID() });
  // The moved sale is the holding's floor: the trigger is the only copy (g-floor-copy).
  await tx.thesis.update({ where: { id: thesis.id }, data: { triggers: moved.triggers as unknown as object } });
  await tx.thesisUpdate.create({
    data: {
      thesisId: thesis.id,
      type: "UPDATED",
      summary: `${thesis.ticker} stop when buying moved under what was paid — $${paidPrice.toFixed(2)}`,
      fieldChanges: { triggerOps: { from: null, to: acceptedOps(moved.results) } },
      priceAtTime: paidPrice,
    },
  });
}

/**
 * Mark a CANCELLED/EXPIRED/REJECTED Alpaca order in the DB. For OPEN-intent
 * orders that never had a successful fill on the same Position, also cancel
 * the Position so it doesn't sit OPEN forever.
 */
async function markOrderTerminalAndMaybeCancelPosition(
  order: PendingOrderRow,
  finalStatus: "CANCELLED" | "REJECTED",
  alpacaStatus: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const updated = await tx.order.updateMany({
      where: { id: order.id, status: "PENDING" },
      data: { status: finalStatus, alpacaConfirmedAt: new Date() },
    });
    if (updated.count === 0) return;

    const intent = order.intent ?? (order.side === "BUY" ? "OPEN" : "CLOSE");
    if (intent !== "OPEN") return;

    const position = await tx.position.findUnique({
      where: { id: order.positionId },
    });
    if (!position || position.status !== "OPEN") return;

    // Only cancel the Position if no opening fill ever landed on it.
    const filledOpen = await tx.order.findFirst({
      where: {
        positionId: position.id,
        status: "FILLED",
        OR: [{ intent: "OPEN" }, { intent: null, side: "BUY" }],
      },
      select: { id: true },
    });
    if (filledOpen) return;

    await tx.position.update({
      where: { id: position.id },
      data: {
        status: "CANCELLED",
        closedAt: new Date(),
        closeReason: "MANUAL",
        realizedPnl: 0,
      },
    });
    await tx.positionEvent.create({
      data: {
        positionId: position.id,
        eventType: "CLOSED",
        description: `Reconciled: opening order ${alpacaStatus}. Position cancelled.`,
        priceAt: position.avgCost,
        pnlAt: 0,
      },
    });
  });
}

/**
 * Used when Alpaca returns 404 on a client_order_id lookup — the submit
 * never reached the broker. Mark the Order REJECTED and, for OPEN intents
 * that never had a fill, cancel the empty Position.
 */
async function markOrderRejectedAndCancelPosition(
  order: PendingOrderRow,
  reasonText: string,
): Promise<void> {
  await markOrderTerminalAndMaybeCancelPosition(order, "REJECTED", `rejected (${reasonText})`);
}

// Re-export for tests that exercise the fill application directly, without
// standing up Inngest (same pattern as trigger-evaluator's __test__).
export const __test__ = { applyFillByIntent, applyFill, maybeEvaluateClosedPosition, stillLanding };
