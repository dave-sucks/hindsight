/**
 * Trade-as-Proposal — approve/reject execution.
 *
 * The approve handler is intentionally minimal: it submits the proposed
 * Order's payload to Alpaca with the stored idempotencyKey, flips Order
 * AWAITING_APPROVAL → PENDING (and Position PENDING_APPROVAL → OPEN for
 * buy proposals), and returns. The existing `reconcile-orders` cron
 * (every 5 min Mon-Fri, 4 AM-8 PM ET) handles every post-fill case
 * (OPEN / ADD / CLOSE / PARTIAL_CLOSE) by dispatching on Order.intent
 * — so we don't duplicate that logic here.
 *
 * Why this is safe:
 *   - The same idempotencyKey was stored on the AWAITING_APPROVAL Order
 *     at proposal time. Reconcile recovers any in-flight submit via
 *     getOrderByClientOrderId — so a network hiccup on the approve path
 *     doesn't lose the fill.
 *   - PAPER fills are typically immediate; LIVE fills are typically
 *     within seconds. The 5-min cron cadence is the safety net, not the
 *     primary fill path.
 *
 * The reject handler is even simpler: flip Order to REJECTED, cancel the
 * staged Position if intent=OPEN, write a PROPOSAL_REJECTED ThesisUpdate
 * so the agent reads it on its next run.
 *
 * See docs/plans/TRADE_AS_PROPOSAL.md.
 */

import { prisma } from "@/lib/prisma";
import { cashProblem } from "@/lib/trading/margin";
import {
  placeMarketOrder,
  closePositionPartial,
  getLatestPrice,
  getOrder,
  type AlpacaCredentials,
} from "@/lib/alpaca";
import { cleanTerms, orderTermsProblem, termsColumns, termsOf, type OrderTerms } from "@/lib/trading/order-terms";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { THE_WATCH_ENDED, watchEndedForBuy } from "@/lib/proposals/watch-ends";
import { getLiveQuote } from "@/lib/market-data/live-quote";
import { readPrice } from "@/lib/market-data/quote-age";
import {
  promoteThesisOnApproval,
  closeThesisOnApproval,
} from "@/lib/proposals/thesis-flips";
import {
  cancelOrphanedSellProposals,
  lockPositionBuys,
  lockPositionSales,
} from "@/lib/proposals/position-lock";
import { mostInOneStock } from "@/lib/agent/position-sizing";

export interface ProposalApprovalResult {
  ok: true;
  orderId: string;
  positionId: string;
  alpacaOrderId: string;
  intent: string;
}

export interface ProposalRejectionResult {
  ok: true;
  orderId: string;
  positionId: string;
  rejectionMessage: string | null;
}

/**
 * Principal edits applied at approve time — "Edit & Approve" (the DELL case:
 * the agent proposed 6 shares, the principal wants 12). Only OPEN/ADD honor a
 * quantity change; only OPEN honors the stop (the staged position's exit,
 * which flow into the held-side trigger regen). All optional; omitted fields
 * keep the proposed values. CLOSE/PARTIAL_CLOSE ignore edits — a "don't close,
 * adjust instead" intent is a reject + a thesis-sheet level edit, not this path.
 */
export interface ProposalApprovalEdits {
  quantity?: number;
  stopLoss?: number;
  /** The ticket's order: its type, limit or stop price and time in force (expert review 1.13-5). Left out, the card's own. */
  terms?: OrderTerms;
}

export class ProposalExecutionError extends Error {
  code:
    | "NOT_FOUND"
    | "NOT_AWAITING"
    | "EXPIRED"
    | "ALPACA_REJECTED"
    | "ALPACA_UNCERTAIN"
    | "UNKNOWN_INTENT"
    | "SALE_UNDER_WAY"
    | "NOTHING_HELD"
    // A buy on a watch that ended while its card waited (lib/proposals/watch-ends.ts): withdrawn, never sent.
    | "WATCH_ENDED"
    | "NO_ROOM_IN_POSITION"
    | "POSITION_CLOSED"
    | "WRONG_BOOK"
    | "NOT_ENOUGH_CASH"
    // The ticket names an order the broker can't take (lib/trading/order-terms.ts).
    | "BAD_TERMS"
    // A move (lib/proposals/move.ts): the analyst already holds the stock, research on it is under way, or the owner switched it off.
    | "ALREADY_HELD"
    | "RESEARCH_RUNNING"
    | "ANALYST_OFF";
  retryable: boolean;
  constructor(code: ProposalExecutionError["code"], message: string, retryable = false) {
    super(message);
    this.name = "ProposalExecutionError";
    this.code = code;
    this.retryable = retryable;
  }
}

/**
 * The price an order filled at, if it fills in the next few seconds (a market order nearly always does; a limit
 * may not). Null when it hasn't, or can't be read: reconcile-orders applies a later fill.
 */
async function fillSoon(alpacaOrderId: string, creds: AlpacaCredentials | undefined): Promise<number | null> {
  for (let i = 0; i < 3; i++) {
    const o = await Promise.resolve()
      .then(() => getOrder(alpacaOrderId, creds))
      .catch(() => null);
    // Unreadable, or done without a fill: the reconcile job has it from here.
    if (!o || ["canceled", "cancelled", "expired", "rejected"].includes(o.status)) return null;
    if (o.status === "filled" && o.filled_avg_price) return parseFloat(o.filled_avg_price);
    if (i < 2) await new Promise((r) => setTimeout(r, 1_000));
  }
  return null;
}

function classifyAlpacaError(err: unknown): "rejected" | "uncertain" {
  const e = err as { statusCode?: number; status?: number; message?: string };
  const code = e?.statusCode ?? e?.status;
  if (typeof code === "number" && code >= 400 && code < 500) return "rejected";
  return "uncertain";
}

/**
 * Approve a proposal — submit it to Alpaca and flip the staged rows live.
 *
 * Throws ProposalExecutionError on validation failure or Alpaca rejection.
 * On success: Order is PENDING (with alpacaOrderId); for buy proposals,
 * Position is OPEN. The reconcile-orders cron will pick up the fill.
 */
export async function approveProposal(
  orderId: string,
  actorUserId: string,
  edits?: ProposalApprovalEdits,
  /** The Trade button's own buy: the stop on its ticket is the owner's. */
  via?: { tradeTicket: true },
): Promise<ProposalApprovalResult> {
  // A move to another analyst sends nothing to the broker: it moves the holding (lib/proposals/move.ts).
  const kind = await prisma.order.findUnique({ where: { id: orderId }, select: { intent: true } });
  if (kind?.intent === "MOVE") {
    const { approveMove } = await import("@/lib/proposals/move");
    const moved = await approveMove(orderId, actorUserId);
    return { ok: true, orderId: moved.orderId, positionId: moved.positionId, alpacaOrderId: "", intent: moved.intent };
  }
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      position: {
        select: {
          id: true,
          accountId: true,
          userId: true,
          analystId: true,
          symbol: true,
          direction: true,
          status: true,
          environment: true,
          avgCost: true,
          analyst: { select: { name: true, tradingEnvironment: true } },
        },
      },
    },
  });
  if (!order) {
    throw new ProposalExecutionError("NOT_FOUND", `Order ${orderId} not found`);
  }
  if (order.status !== "AWAITING_APPROVAL") {
    throw new ProposalExecutionError(
      "NOT_AWAITING",
      `Order ${orderId} is ${order.status}, not AWAITING_APPROVAL`,
    );
  }
  if (order.expiresAt && order.expiresAt < new Date()) {
    throw new ProposalExecutionError(
      "EXPIRED",
      `Proposal ${orderId} expired at ${order.expiresAt.toISOString()}`,
    );
  }
  if (!order.idempotencyKey) {
    throw new ProposalExecutionError(
      "NOT_FOUND",
      `Order ${orderId} missing idempotencyKey — cannot resubmit safely`,
    );
  }

  const intent = order.intent ?? "OPEN";

  // ── "Edit & Approve" — apply principal edits to the staged rows BEFORE the
  //    Alpaca submit. Quantity edits honored for OPEN/ADD; target/stop only
  //    for OPEN (they become the held position's exits + drive trigger regen).
  const canEditQty = intent === "OPEN" || intent === "ADD";
  const effectiveQty =
    edits?.quantity != null && edits.quantity > 0 && canEditQty
      ? edits.quantity
      : order.quantity;
  // The buy's floor is on its order; a stop you type in Edit & Approve replaces it.
  const effectiveStop =
    edits?.stopLoss != null && edits.stopLoss > 0 && intent === "OPEN"
      ? edits.stopLoss
      : order.floor;
  const qtyEdited = effectiveQty !== order.quantity;
  // The order sent: the ticket's terms if you changed them, else the card's fill-in (expert review 1.13-5).
  const terms = edits?.terms ? cleanTerms(edits.terms) : termsOf(order);

  const positionEnvironment = order.position.environment as "PAPER" | "LIVE";
  // A new buy lands in its analyst's own book: one proposed before a promote or demote is not sent in the old one (2026-11-19).
  const analyst = order.position.analyst as { name: string; tradingEnvironment: string } | null | undefined;
  if (intent === "OPEN" && analyst && (analyst.tradingEnvironment === "LIVE" ? "LIVE" : "PAPER") !== positionEnvironment) {
    const name = (b: string) => (b === "LIVE" ? "Live" : "Paper");
    throw new ProposalExecutionError(
      "WRONG_BOOK",
      `This buy was proposed on ${name(positionEnvironment)} and ${analyst.name} now trades on ${name(analyst.tradingEnvironment)}. Decline it; a new run proposes it in the right account.`,
    );
  }
  const creds: AlpacaCredentials | undefined =
    (await resolveAlpacaCredentials(order.position.userId, positionEnvironment)) ??
    undefined;

  // 1. Flip the staged rows from "awaiting approval" to "pending fill" in a
  //    single transaction. For OPEN proposals the Position also goes
  //    PENDING_APPROVAL → OPEN here so the duplicate-position check, the
  //    portfolio queries, and the heartbeat all see a real holding from this
  //    moment on. For closes/adds/partial-closes the Position stays OPEN
  //    and only the Order flips.
  //
  //    A sale takes the position lock first: a full close already sent
  //    refuses any other sale, and a sent trim refuses a full close — either
  //    pair sells shares that are already sold (SMMT 2026-09-15 had two
  //    450-share close proposals on a 450-share position). A sale then sells
  //    only what is still held: a full close the shares held now, a trim no
  //    more than is held and not already in a sent trim — a trim may have
  //    filled since the proposal was queued (DAV-282). Nothing left → the
  //    proposal is cancelled, not sent. The flip only lands on a row still
  //    AWAITING_APPROVAL, so two clicks on one proposal can't both submit.
  const promotedAt = new Date();
  const isSale = intent === "CLOSE" || intent === "PARTIAL_CLOSE";

  // An add buys at what the stock costs now, and adds go to winners — so the
  // room left in it is measured at the live price, not at what the shares we
  // already own cost us. One read, before the transaction; a quote that fails
  // falls back to average cost and never refuses the trade (DAV-283). A new
  // buy is bought at it too: its stop-when-buying floor is priced off it.
  let livePrice: number | null = null;
  if (intent === "ADD" || intent === "OPEN") {
    livePrice = await getLatestPrice(order.symbol, creds).catch(() => null);
    if (livePrice == null || !Number.isFinite(livePrice) || livePrice <= 0) livePrice = null;
    // Use margin off (the owner's setting): the buy is paid from the cash there is now. It was checked when it was
    // proposed; cash spent while it waited is checked here, before anything is sent (lib/trading/margin.ts).
    const short = await cashProblem({
      accountId: order.position.accountId,
      userId: order.position.userId,
      environment: positionEnvironment,
      creds,
      symbol: order.symbol,
      side: order.side === "SELL" ? "SELL" : "BUY",
      cost: effectiveQty * (livePrice ?? Number(order.position.avgCost)),
    });
    if (short) throw new ProposalExecutionError("NOT_ENOUGH_CASH", `${short} Nothing was bought.`);
  }
  const staged = await prisma.$transaction(async (tx) => {
    let submitQty = effectiveQty;
    if (intent === "ADD") {
      // The "most in one stock" limit was checked when this add was queued.
      // Two adds that each fit then can stop fitting once one is sent, so the
      // room left is measured again here, under the lock (DAV-283).
      const buys = await lockPositionBuys(tx, order.position.id, orderId);
      // The position this add belongs to has to still exist. A stop fires, a
      // tactical run closes the stock, or Dave closes it by hand, and the add
      // sits in the queue untouched — approving it later buys shares at the
      // broker that no position row covers. Nothing would ever apply that
      // fill: reconcile-orders skips an ADD whose position isn't OPEN, so the
      // shares carry no stop, no trigger and no thesis, and every run, the
      // book-health numbers and the scorecard are blind to them. The sale
      // path already refuses on the same ground; this is that rule for buys.
      if (buys.status !== "OPEN") {
        const cancelled = await tx.order.updateMany({
          where: { id: orderId, status: "AWAITING_APPROVAL" },
          data: {
            status: "CANCELLED",
            alpacaConfirmedAt: promotedAt,
            rejectionMessage: `Auto-cancelled — the ${order.symbol} position was closed before this add was approved.`,
          },
        });
        if (cancelled.count === 0) {
          throw new ProposalExecutionError("NOT_AWAITING", `Order ${orderId} is no longer AWAITING_APPROVAL`);
        }
        return {
          kind: "cancelled" as const,
          cancelled: {
            code: "POSITION_CLOSED" as const,
            message: `The ${order.symbol} position was closed before this add was approved — the proposal was cancelled, nothing was bought.`,
          },
        };
      }
      const analyst = buys.analystId
        ? await tx.agentConfig.findUnique({
            where: { id: buys.analystId },
            select: { tradeSize: true, maxPositionTotal: true },
          })
        : null;
      // The analyst's own setting; a proposal with no analyst has none, and code applies no cap of its own.
      const cap = mostInOneStock({ maxPositionTotal: analyst?.maxPositionTotal ?? undefined }) ?? Number.POSITIVE_INFINITY;
      // Held shares at cost (as the limit is checked when the add is queued),
      // shares still being bought at what they will cost.
      const price = livePrice ?? buys.costPrice;
      const room = cap - buys.heldValue - buys.sentShares * price;
      const fits = price > 0 ? Math.floor(room / price) : 0;
      if (fits < 1) {
        const cancelled = await tx.order.updateMany({
          where: { id: orderId, status: "AWAITING_APPROVAL" },
          data: {
            status: "CANCELLED",
            alpacaConfirmedAt: promotedAt,
            rejectionMessage: `Auto-cancelled — ${order.symbol} is already at the most this analyst may hold in one stock ($${cap.toFixed(0)}).`,
          },
        });
        if (cancelled.count === 0) {
          throw new ProposalExecutionError("NOT_AWAITING", `Order ${orderId} is no longer AWAITING_APPROVAL`);
        }
        return {
          kind: "cancelled" as const,
          cancelled: {
            code: "NO_ROOM_IN_POSITION" as const,
            message: `${order.symbol} is already at the most this analyst may hold in one stock ($${cap.toFixed(0)}) — the add was cancelled, nothing was bought.`,
          },
        };
      }
      submitQty = Math.min(effectiveQty, fits);
    }
    if (isSale) {
      const sales = await lockPositionSales(tx, order.position.id, orderId);
      const underWay = intent === "CLOSE" ? (sales.sentClose ?? sales.sentTrim) : sales.sentClose;
      if (underWay) {
        throw new ProposalExecutionError(
          "SALE_UNDER_WAY",
          `A ${underWay.intent === "CLOSE" ? "close" : "trim"} of ${order.symbol} is already submitted (order ${underWay.id}) — not sending another sell until it resolves.`,
        );
      }
      submitQty = intent === "CLOSE" ? sales.held : Math.min(order.quantity, sales.sellable);
      if (submitQty <= 0) {
        const cancelled = await tx.order.updateMany({
          where: { id: orderId, status: "AWAITING_APPROVAL" },
          data: {
            status: "CANCELLED",
            alpacaConfirmedAt: promotedAt,
            rejectionMessage: `Auto-cancelled — no ${order.symbol} shares are left to sell.`,
          },
        });
        if (cancelled.count === 0) {
          throw new ProposalExecutionError("NOT_AWAITING", `Order ${orderId} is no longer AWAITING_APPROVAL`);
        }
        return {
          kind: "cancelled" as const,
          cancelled: {
            code: "NOTHING_HELD" as const,
            message: `No ${order.symbol} shares are left to sell — the proposal was cancelled.`,
          },
        };
      }
    }
    // A buy on a watch that has ended has nothing left to buy on: the card is withdrawn, never sent. Read under the
    // watch's lock, which the write that ends a watch also takes (lib/proposals/watch-ends.ts).
    if (intent === "OPEN" && order.thesisId && (await watchEndedForBuy(tx, order.thesisId))) {
      const withdrawn = await tx.order.updateMany({ where: { id: orderId, status: "AWAITING_APPROVAL" }, data: { status: "WITHDRAWN", withdrawnReason: THE_WATCH_ENDED } });
      if (withdrawn.count === 0) throw new ProposalExecutionError("NOT_AWAITING", `Order ${orderId} is no longer AWAITING_APPROVAL`);
      await tx.position.updateMany({ where: { id: order.position.id, status: "PENDING_APPROVAL" }, data: { status: "CANCELLED", closedAt: promotedAt, closeReason: "MANUAL" } });
      return {
        kind: "cancelled" as const,
        cancelled: { code: "WATCH_ENDED" as const, message: `${order.symbol} is no longer watched, so its buy was withdrawn and nothing was bought.` },
      };
    }
    const badTerms = orderTermsProblem(terms, { quantity: submitQty });
    if (badTerms) throw new ProposalExecutionError("BAD_TERMS", badTerms);
    const flipped = await tx.order.updateMany({
      where: { id: orderId, status: "AWAITING_APPROVAL" },
      data: {
        status: "PENDING",
        alpacaSubmittedAt: promotedAt,
        ...termsColumns(terms),
        ...(submitQty !== order.quantity ? { quantity: submitQty } : {}),
      },
    });
    if (flipped.count === 0) {
      throw new ProposalExecutionError(
        "NOT_AWAITING",
        `Order ${orderId} is no longer AWAITING_APPROVAL`,
      );
    }
    if (intent === "OPEN" && order.position.status === "PENDING_APPROVAL") {
      await tx.position.update({
        where: { id: order.position.id },
        data: {
          status: "OPEN",
          openedAt: promotedAt,
          // Apply principal edits to the staged position. avgCost stays the
          // proposal estimate; reconcile-orders corrects it to the real fill.
          ...(qtyEdited ? { quantity: effectiveQty, initialQty: effectiveQty } : {}),
          ...(effectiveStop !== order.floor ? { initialStop: effectiveStop } : {}),
        },
      });
      if (effectiveStop !== order.floor) {
        // Your stop is the buy's floor now; the analyst's reason went with its own price.
        await tx.order.update({ where: { id: order.id }, data: { floor: effectiveStop, floorReason: null, floorIsOwners: true } });
      }
    }
    await tx.positionEvent.create({
      data: {
        positionId: order.position.id,
        eventType: intent === "OPEN" ? "OPENED" : "PRICE_CHECK",
        description: `Proposal approved by user ${actorUserId}; submitting ${intent} of ${submitQty} shares to Alpaca (idem=${order.idempotencyKey!.slice(0, 8)}).`,
        priceAt: order.position.avgCost,
      },
    });
    return { kind: "go" as const, submitQty };
  });
  if (staged.kind === "cancelled") {
    throw new ProposalExecutionError(staged.cancelled.code, staged.cancelled.message);
  }
  const { submitQty } = staged;
  // A resize is what the room left forced, not what the principal edited.
  const resized = submitQty !== effectiveQty;
  const resizeNote = isSale ? "the shares left to sell" : "the room left in this stock";

  // 2. Submit to Alpaca using the SAME idempotencyKey stored at proposal
  //    time. If this call fails uncertainly (network/5xx), the Order stays
  //    PENDING and reconcile-orders recovers by client_order_id on the
  //    next pass — same recovery guarantee place_trade / closeOpenPosition
  //    rely on today.
  const side = order.side.toLowerCase() as "buy" | "sell";
  let alpacaOrderId: string;
  try {
    if (intent === "PARTIAL_CLOSE") {
      const ap = await closePositionPartial(
        order.symbol,
        submitQty,
        side,
        creds,
        positionEnvironment,
        order.idempotencyKey,
        terms,
      );
      alpacaOrderId = ap.id;
    } else {
      // OPEN / ADD / CLOSE all submit the (possibly edited) qty on the ticket's terms.
      const ap = await placeMarketOrder(
        {
          symbol: order.symbol,
          qty: submitQty,
          side,
          clientOrderId: order.idempotencyKey,
          terms,
        },
        creds,
        positionEnvironment,
      );
      alpacaOrderId = ap.id;
    }
  } catch (submitErr) {
    const outcome = classifyAlpacaError(submitErr);
    const msg = submitErr instanceof Error ? submitErr.message : String(submitErr);
    if (outcome === "rejected") {
      // Definitive 4xx — Alpaca says no. Mark Order REJECTED. For OPEN, also
      // roll the Position back from OPEN to CANCELLED so the portfolio
      // doesn't carry a phantom holding.
      await prisma.$transaction(async (tx) => {
        await tx.order.update({
          where: { id: orderId },
          data: { status: "REJECTED", alpacaConfirmedAt: new Date() },
        });
        if (intent === "OPEN") {
          await tx.position.update({
            where: { id: order.position.id },
            data: { status: "CANCELLED", closedAt: new Date(), closeReason: "MANUAL" },
          });
        }
      });
      throw new ProposalExecutionError(
        "ALPACA_REJECTED",
        `Alpaca rejected the approved trade: ${msg}`,
      );
    }
    // Uncertain — leave PENDING; reconcile will recover.
    console.error(
      `CRITICAL-SYNC-UNCERTAIN [approveProposal] Alpaca submit uncertain for order ${orderId} idem=${order.idempotencyKey.slice(0, 8)}: ${msg}. Reconcile will recover by client_order_id.`,
    );
    throw new ProposalExecutionError(
      "ALPACA_UNCERTAIN",
      `Alpaca submit uncertain (${msg}). Reconcile will recover within ~5 min.`,
      true,
    );
  }

  // 3. Stamp the Alpaca order id on the Order so reconcile-orders can pick
  //    it up directly (skipping the client_order_id lookup path).
  await prisma.order.update({
    where: { id: orderId },
    data: { alpacaOrderId, alpacaConfirmedAt: new Date() },
  });

  // 3.2. Alpaca accepted a full close — the other sell proposals on this
  //      position are moot. Only now: had Alpaca refused, they'd still be the
  //      principal's to approve. Until this point the lock already refuses them.
  if (intent === "CLOSE") {
    await cancelOrphanedSellProposals(
      order.position.id,
      orderId,
      `a full close of this position (order ${orderId}) was approved and sent`,
    );
  }

  // 3.5. Flip the thesis at the fill, never at the broker's acceptance (expert review 1.13-5): a limit or a
  //      Good till cancelled order may work for hours or days, and one that never fills must leave the stock
  //      as it was. A fill seen in the next few seconds flips it here; a later one is reconcile-orders'
  //      (moveStockOntoHolding, moveStockOffHolding). ADD and PARTIAL_CLOSE don't change thesis status.
  //      See lib/proposals/thesis-flips.ts.
  const fill = intent === "OPEN" || intent === "CLOSE" ? await fillSoon(alpacaOrderId, creds) : null;
  if (intent === "OPEN" && fill != null) {
    await promoteThesisOnApproval({
      analystId: order.position.analystId,
      ticker: order.position.symbol,
      positionId: order.position.id,
      // The price it filled at.
      entryPrice: fill,
      // A buy placed by hand may name no floor: the thesis keeps its own.
      // Never the entry, which would arm a sale at the buy price.
      stopLoss: effectiveStop ?? null,
      // A price you typed is your sale: the Trade ticket's, or one you changed in Edit & Approve.
      // The analyst's reason goes only with its own price.
      stopIsOwners: via?.tradeTicket === true || effectiveStop !== order.floor,
      stopReason: order.floorReason,
    });
  } else if (intent === "CLOSE" && fill != null) {
    await closeThesisOnApproval({
      analystId: order.position.analystId,
      ticker: order.position.symbol,
      positionId: order.position.id,
      // Use the originating decision's reason (STOP/TARGET/etc.) carried on the
      // Order, not a blanket MANUAL — keeps the thesis CLOSED audit row aligned
      // with the Position.closeReason that reconcile-orders stamps on fill.
      closeReason: order.closeReason ?? "MANUAL",
      rationale: order.rationale,
    });
  }

  // 4. Audit row + RunEvent for the approval event. The Position lifecycle
  //    events (OPENED/CLOSED with PnL/etc.) get written by reconcile-orders
  //    when the fill lands — we don't pre-empt them here.
  //
  //    AWAITED, deliberately. This used to be a fire-and-forget
  //    `void (async () => …)()` — on Vercel the function freezes the moment
  //    the response returns, so the write usually never ran: only 39 of ~132
  //    approvals ever landed a PROPOSAL_APPROVED row (GAPS P2 audit hole,
  //    prerequisite for P1-33). Still non-fatal — the approval itself already
  //    executed; a failed audit write logs loudly and the response stays ok.
  try {
    await writeThesisUpdate({
      thesisId: await findRelatedThesisId(order.position.analystId, order.position.symbol),
      type: "PROPOSAL_APPROVED",
      summary: `Approved ${intent} on ${order.symbol}${qtyEdited ? ` (edited ${order.quantity}→${effectiveQty} sh)` : ""}${resized ? ` (${effectiveQty}→${submitQty} sh — ${resizeNote})` : ""} — submitted to Alpaca (idem=${order.idempotencyKey!.slice(0, 8)})`,
      fieldChanges: {
        proposal: {
          from: { orderId, status: "AWAITING_APPROVAL", quantity: order.quantity },
          to: {
            orderId,
            status: "APPROVED",
            intent,
            quantity: submitQty,
            ...(qtyEdited || resized ? { proposedQuantity: order.quantity } : {}),
            ...(qtyEdited ? { edited: true } : {}),
            approvedAt: promotedAt.toISOString(),
            approvedBy: actorUserId,
            alpacaOrderId,
          },
        },
      },
    });
  } catch (err) {
    console.error(
      `[approveProposal] ThesisUpdate(PROPOSAL_APPROVED) write failed for order ${orderId}:`,
      err instanceof Error ? err.message : err,
    );
  }

  return {
    ok: true,
    orderId,
    positionId: order.position.id,
    alpacaOrderId,
    intent,
  };
}

/**
 * Reject a proposal — flip the staged rows to terminal state and persist
 * the user's optional rejection message as a ThesisUpdate so the agent
 * reads it on its next run.
 */
export async function rejectProposal(
  orderId: string,
  rejectionMessage: string | null,
  actorUserId: string,
): Promise<ProposalRejectionResult> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      position: {
        select: {
          id: true,
          accountId: true,
          analystId: true,
          symbol: true,
          status: true,
        },
      },
    },
  });
  if (!order) {
    throw new ProposalExecutionError("NOT_FOUND", `Order ${orderId} not found`);
  }
  if (order.status !== "AWAITING_APPROVAL") {
    throw new ProposalExecutionError(
      "NOT_AWAITING",
      `Order ${orderId} is ${order.status}, not AWAITING_APPROVAL`,
    );
  }

  const intent = order.intent ?? "OPEN";
  const rejectedAt = new Date();
  const trimmedMessage = rejectionMessage?.trim() || null;

  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: orderId },
      data: {
        status: "REJECTED",
        rejectionMessage: trimmedMessage,
        alpacaConfirmedAt: rejectedAt,
      },
    });
    // For OPEN: the Position was staged as PENDING_APPROVAL. Cancel it so
    // the portfolio view doesn't show a phantom. For CLOSE/ADD/PARTIAL_CLOSE:
    // the Position stays OPEN — only the proposed order is rejected.
    if (intent === "OPEN" && order.position.status === "PENDING_APPROVAL") {
      await tx.position.update({
        where: { id: order.position.id },
        data: { status: "CANCELLED", closedAt: rejectedAt, closeReason: "MANUAL" },
      });
    }
    await tx.positionEvent.create({
      data: {
        positionId: order.position.id,
        eventType: intent === "OPEN" ? "CLOSED" : "PRICE_CHECK",
        description: `Proposal rejected by user ${actorUserId}${trimmedMessage ? `: ${trimmedMessage.slice(0, 200)}` : " (no message)"}.`,
        priceAt: null,
      },
    });
  });

  // The agent reads thesis history via get_theses(include_history: true)
  // — the rationale text below is the durable signal it sees on its next
  // run. Verbatim user wording is preserved; structural metadata lives in
  // fieldChanges.
  //
  // AWAITED, deliberately — the old fire-and-forget IIFE was killed by the
  // Vercel freeze on ~78% of rejects (22 PROPOSAL_REJECTED rows vs 101
  // rejected orders), which also silently dropped the P1-29 reject-with-note
  // review flag below. Non-fatal: the reject itself already landed in the tx
  // above; an audit failure logs loudly and the response stays ok.
  try {
    const thesisId = await findRelatedThesisId(
      order.position.analystId,
      order.position.symbol,
    );
    // The price when you declined, as the trigger check reads one; none without a quote.
    const { quote } = await getLiveQuote(order.symbol, { caller: "other", now: rejectedAt });
    // P1-29: a reject WITH a written comment reaches the agent through the
    // PROPOSAL_REJECTED audit row written below. Until a run answers it,
    // get_theses puts the row on the full work list, and for 30 days the
    // note travels verbatim in the row's `context` block (stock-context.ts),
    // whatever lands after it. The agent responds with judgment — no forcing
    // needsAction kind. A no-comment reject doesn't flag a review; the
    // cross-day cooldown already suppresses re-proposal.
    await writeThesisUpdate({
      thesisId,
      type: "PROPOSAL_REJECTED",
      summary: `Rejected ${intent} proposal on ${order.symbol}${trimmedMessage ? ` — "${trimmedMessage.slice(0, 80)}"` : ""}`,
      priceAtTime: readPrice({ ticker: order.symbol, quote, now: rejectedAt }).price,
      // Your words, or nothing: a decline with no comment is the title alone.
      ...(trimmedMessage ? { rationale: trimmedMessage } : {}),
      fieldChanges: {
        proposal: {
          from: { orderId, status: "AWAITING_APPROVAL" },
          to: {
            orderId,
            status: "REJECTED",
            intent,
            quantity: order.quantity,
            rejectedAt: rejectedAt.toISOString(),
            rejectedBy: actorUserId,
            userMessage: trimmedMessage,
          },
        },
      },
    });
  } catch (err) {
    console.error(
      `[rejectProposal] ThesisUpdate(PROPOSAL_REJECTED) write failed for order ${orderId}:`,
      err instanceof Error ? err.message : err,
    );
  }

  return {
    ok: true,
    orderId,
    positionId: order.position.id,
    rejectionMessage: trimmedMessage,
  };
}

/**
 * Resolve the most recent thesis row associated with this (analyst, ticker)
 * pair. Used to attach PROPOSAL_APPROVED / PROPOSAL_REJECTED / EXPIRED audit
 * rows to the right thesis so the agent's get_theses(include_history) and the
 * thesis sheet's Activity tab see them.
 *
 * Two-step lookup: live statuses first, then the most recent thesis of ANY
 * status. The fallback is load-bearing for CLOSE approvals — the approval
 * flips the thesis to RETIRED *before* this audit write, so a live-only
 * lookup throws on exactly the sells (that throw, combined with the old
 * fire-and-forget swallow, was half the ~78% PROPOSAL_* drop rate).
 *
 * Still throws when NO thesis exists at all — a proposal can't be created
 * without one (place_trade requires thesis_id; the other proposal paths come
 * from manage_position on an existing position whose Position.analystId we
 * trust).
 */
export async function findRelatedThesisId(
  analystId: string,
  ticker: string,
): Promise<string> {
  const live = await prisma.thesis.findFirst({
    where: {
      ticker,
      researchRun: { agentConfigId: analystId },
      status: { in: ["HOLDING", "WATCHING", "PROMOTED"] },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (live) return live.id;

  const any = await prisma.thesis.findFirst({
    where: {
      ticker,
      researchRun: { agentConfigId: analystId },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (!any) {
    throw new Error(
      `No thesis found for analyst=${analystId} ticker=${ticker} — cannot attach proposal audit row`,
    );
  }
  return any.id;
}
