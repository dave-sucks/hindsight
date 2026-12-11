// Server-only. The two actions a browser may call are in trade.actions.ts, behind sign-in.
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  placeMarketOrder,
  getOrder,
  getLatestPrice,
  cancelOrder,
  type AlpacaCredentials,
  type AlpacaOrder,
} from "@/lib/alpaca";
import { sendEmail } from "@/lib/email";
import { getEmailRecipients } from "@/lib/emails/recipients";
import { tradeClosedHtml } from "@/lib/emails/trade-closed";
import {
  approvalRequired,
  cardWaitDays,
  notifyProposalPending,
} from "@/lib/proposals/maybe-await-approval";
import { staged, type FiredLine } from "@/lib/proposals/staged";
import { CARD_WAIT_DAYS_DEFAULT } from "@/lib/proposals/card-life";
import {
  cancelOrphanedSellProposals,
  lockPositionRow,
  lockPositionSales,
} from "@/lib/proposals/position-lock";
import { closingResult, type PositionOutcome } from "@/lib/trading/sale-result";
import { findRelatedThesisId } from "@/lib/proposals/execute";
import { makeRoomFor, tradeWords } from "@/lib/proposals/one-card";
import { isInsideMorningBatch } from "@/lib/email-suppression";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ClosedPositionResult {
  positionId: string;
  orderId: string;
  alpacaOrderId: string | null;
  closePrice: number;
  /** What every sale of the position made, its trims included (lib/trading/sale-result.ts); 0 until the sale fills. */
  realizedPnl: number;
  /** What the position paid for the shares its sales sold, the base of its percent; 0 until the sale fills. */
  cost: number;
  outcome: PositionOutcome;
  fillStatus: "FILLED" | "PENDING";
  placedAt: Date;
  filledAt: Date | null;
}

/**
 * Trade-as-Proposal — returned when the Account requires approval for
 * sells in this environment AND the close was autonomous (an agent or an
 * Auto-sell), not a manual UI click. The
 * Position stays OPEN; a pending
 * Order(AWAITING_APPROVAL) carries the close intent until the user approves
 * (then the approve handler submits to Alpaca with the same idempotencyKey)
 * or rejects (then the order goes REJECTED and the position stays OPEN).
 * See docs/plans/TRADE_AS_PROPOSAL.md.
 */
export interface ProposalCreatedSummary {
  positionId: string;
  orderId: string;
  /** The close the card waits until (lib/proposals/card-life.ts). */
  expiresAt: Date | null;
  rationale: string | null;
  idempotencyKey: string;
}

/**
 * Discriminated union for closeOpenPosition's two outcomes.
 *
 * The closed branch carries all the existing ClosedPositionResult fields
 * via intersection so post-narrow code keeps using outcome.realizedPnl /
 * outcome.closePrice / etc. without restructuring.
 */
export type CloseOpenPositionOutcome =
  | (ClosedPositionResult & { kind: "closed" })
  | { kind: "proposed"; proposal: ProposalCreatedSummary; /** A sale already waited, so it stays and none was made (one-card.ts): its shares. */ alreadyWaiting?: { quantity: number; intent?: string | null; analyst?: string | null } };

/** Who triggered the close — determines audit trail source label.
 *
 * The Trade-as-Proposal gate (see closeOpenPosition body) fires for every
 * AUTONOMOUS source — "agent" AND "price_monitor" (an Auto-sell: the stored
 * name is older than On fire; the hourly job sells nothing since #464) — routing them through human approval when the Account's sell toggle for
 * the environment is on. Only "user" (a manual UI click) bypasses the gate:
 * the human is clicking the button, so it is self-approved.
 *
 * History: until 2026-06-05 the gate fired only for "agent", so the cron
 * auto-executed live sells with no approval (MRVL sold in a LIVE account
 * despite requireApprovalSellsLive=true). A pre-clearance requirement means
 * NO automated sell may execute without an approval step. */
export type CloseSource = "agent" | "price_monitor" | "user";

// ─── Audit helpers ────────────────────────────────────────────────────────────

function buildCloseReason(
  source: CloseSource,
  reason: "TARGET" | "STOP" | "TIME" | "MANUAL",
  symbol: string,
  closePrice: number,
): string {
  if (source === "price_monitor") {
    // The trigger's own line names the floor (the caller's auditReason); this is the fallback.
    if (reason === "STOP") {
      return `${symbol} fell to its floor and closed at $${closePrice.toFixed(2)} by an Auto-sell.`;
    }
    if (reason === "TIME") {
      return `Hold duration expired. ${symbol} closed at $${closePrice.toFixed(2)} by an Auto-sell.`;
    }
    return `${symbol} closed at $${closePrice.toFixed(2)} by an Auto-sell (${reason}).`;
  }
  if (source === "user") {
    return `${symbol} manually closed at $${closePrice.toFixed(2)} via the UI.`;
  }
  return `${symbol} closed at $${closePrice.toFixed(2)} by the agent (${reason}).`;
}

/**
 * Classify an Alpaca submit error — same shape as place_trade.
 *
 *   "rejected"  — 4xx with a definitive "no" (validation, market closed, etc).
 *                 Safe to mark Order REJECTED; Position stays OPEN since we
 *                 never touched it. Caller decides what to do next.
 *   "uncertain" — Network failure, timeout, 5xx. The order may or may not
 *                 have landed. Leave Order PENDING; reconcile-orders will
 *                 look it up by client_order_id.
 *   "missing"   — 404 "position does not exist". Alpaca says there's nothing
 *                 to close; our DB is out of sync. Heartbeat will surface it
 *                 as a stale row — no inline mutation here.
 */
function classifyAlpacaError(err: unknown): "rejected" | "uncertain" | "missing" {
  const e = err as { statusCode?: number; status?: number; message?: string };
  const code = e?.statusCode ?? e?.status;
  const msg = e?.message ?? "";
  if (code === 404 || msg.includes("position does not exist")) return "missing";
  if (typeof code === "number" && code >= 400 && code < 500) return "rejected";
  return "uncertain";
}

// ─── Action ───────────────────────────────────────────────────────────────────

/**
 * Close an open position — DB-first.
 *
 * Lifecycle (mirrors place_trade):
 *   1. Generate idempotencyKey, create PENDING closing Order in DB tx.
 *      Position stays OPEN — we don't mark it CLOSED until Alpaca fills.
 *   2. Submit market order to Alpaca with client_order_id = idempotencyKey.
 *      Three outcomes: ok, rejected (4xx), uncertain (5xx/network/timeout).
 *   3. Poll up to 5s for fill. On fill: mark Order FILLED + Position CLOSED
 *      in a single tx, using the real Alpaca fill price for realized P&L.
 *   4. If still pending after the poll: leave Order PENDING + Position OPEN;
 *      the reconcile-orders cron resolves via alpacaOrderId.
 *
 * Returning a "PENDING" fillStatus is a valid success — callers should not
 * assume the position is closed in the DB until they see fillStatus="FILLED".
 */
export async function closeOpenPosition(
  positionId: string,
  reason: "TARGET" | "STOP" | "TIME" | "MANUAL",
  alpacaCreds?: AlpacaCredentials | null,
  source: CloseSource = "agent",
  auditReason?: string,
  runId?: string,
  /**
   * propose: always a proposal, whatever the approval switch says (a paused analyst's sale that was set to ask for judgment).
   * triggerIds: the triggers whose fire this sale answers; firedLine: their line, priced when they fired (staged.ts).
   * proposedPrice: the live price the caller read, shown with the proposal.
   */
  opts?: { propose?: boolean; triggerIds?: string[]; firedLine?: FiredLine; proposedPrice?: number | null },
): Promise<CloseOpenPositionOutcome> {
  const position = await prisma.position.findUniqueOrThrow({
    where: { id: positionId },
  });

  if (position.status !== "OPEN") {
    throw new Error(`Position ${positionId} is not OPEN (status: ${position.status})`);
  }

  const positionEnvironment = (position.environment as "PAPER" | "LIVE") ?? "PAPER";

  const creds =
    alpacaCreds ??
    (await resolveAlpacaCredentials(position.userId, positionEnvironment)) ??
    undefined;
  const placedAt = new Date();
  const idempotencyKey = randomUUID();
  const closeSide: "buy" | "sell" = position.direction === "LONG" ? "sell" : "buy";

  // The thesis the order names (P1-33 Activity tab), best-effort: a close is never blocked by a missing
  // thesis, and a null names none (a position's thesis is the one its orders name, lib/trading/position-thesis.ts).
  const auditThesisId = position.analystId
    ? await findRelatedThesisId(position.analystId, position.symbol).catch(
        () => null,
      )
    : null;

  // ── Trade-as-Proposal ──
  // Every AUTONOMOUS close routes through human approval: "agent" AND an
  // Auto-sell ("price_monitor"). Only a manual UI
  // click ("user") bypasses — the human is literally clicking the button,
  // so it is self-approved. When the Account's sell toggle for this
  // environment is on, the order is created already AWAITING_APPROVAL and we
  // return before Alpaca; off, the close auto-executes as before.
  //
  // DO NOT narrow this back to `source === "agent"`. That bug auto-executed
  // a live trailing-stop sell (MRVL, 2026-06-05) despite
  // requireApprovalSellsLive=true — a compliance/pre-clearance violation.
  const needsApproval =
    source !== "user" &&
    (opts?.propose === true ||
      (await approvalRequired({
        accountId: position.accountId,
        intent: "CLOSE",
        environment: positionEnvironment,
      })));
  // The caller's words or none: a sale with no reason given has none.
  const rationale = auditReason ?? null;
  // It waits the owner's number of trading days; a trigger's keeps its fired line (staged.ts).
  const proposal = staged(opts?.triggerIds, placedAt, { waitDays: needsApproval ? await cardWaitDays(position.accountId) : CARD_WAIT_DAYS_DEFAULT, line: opts?.firedLine });

  // 1. DB tx — one full close at a time per position. The position row is
  //    locked, so the "is a sale already under way" check and the create are
  //    one step (SMMT 2026-09-15: two fires 180 ms apart each staged a
  //    450-share close past a plain read). A close already sent blocks
  //    everything. A proposal is one card per stock (one-card.ts): a sale
  //    already waiting stays and this makes none; a trim, add or buy waiting
  //    is replaced by this sale. A close sent now sells what is held and not
  //    already in a sent trim; a proposal is sized again when it is approved
  //    (DAV-282). Position stays OPEN — we don't mark it CLOSED until Alpaca
  //    fills.
  const created = await prisma.$transaction(async (tx) => {
    const sales = await lockPositionSales(tx, positionId);
    if (sales.sentClose) return { kind: "under_way" as const, existing: sales.sentClose };
    if (needsApproval && sales.held > 0) {
      const room = await makeRoomFor(tx, { thesisId: auditThesisId, positionId, stock: { symbol: position.symbol, userId: position.userId, environment: position.environment }, intent: "CLOSE", replacement: tradeWords("CLOSE", sales.held), triggerIds: opts?.triggerIds, now: placedAt });
      if (room.same) return { kind: "under_way" as const, existing: { ...room.same, status: "AWAITING_APPROVAL" } };
    }
    const quantity = needsApproval ? sales.held : sales.sellable;
    if (quantity <= 0) {
      if (sales.sentTrim) return { kind: "under_way" as const, existing: sales.sentTrim };
      throw new Error(`Position ${positionId} holds no shares to sell`);
    }

    const ord = await tx.order.create({
      data: {
        positionId,
        userId: position.userId,
        environment: positionEnvironment,
        symbol: position.symbol,
        side: closeSide.toUpperCase(),
        orderType: "MARKET",
        quantity,
        status: needsApproval ? "AWAITING_APPROVAL" : "PENDING",
        ...(needsApproval ? { ...proposal, rationale, proposedPrice: opts?.proposedPrice ?? null } : {}),
        alpacaOrderId: null,
        idempotencyKey,
        intent: "CLOSE",
        thesisId: auditThesisId,
        // Carry the originating decision so an async / proposal-approved fill
        // (resolved later by reconcile-orders) stamps the REAL reason on
        // Position.closeReason instead of "RECONCILED_FILL". The synchronous
        // fill branch (4b) sets Position.closeReason directly; this is the
        // belt for every path that doesn't fill within the 5s poll.
        closeReason: reason,
        closeSource: source,
        createdAt: placedAt,
      },
    });

    await tx.positionEvent.create({
      data: {
        positionId,
        eventType: "PRICE_CHECK",
        description: needsApproval
          ? `Close proposed (${reason}). Awaiting approval (idem=${idempotencyKey.slice(0, 8)}).`
          : `Close order submitted (${reason}). Awaiting Alpaca fill (idem=${idempotencyKey.slice(0, 8)}).`,
      },
    });

    return { kind: "created" as const, order: ord };
  });

  // A sale is already under way on this position — fold into it. Success-
  // shaped, not an error: a thrown error would fail the calling run's
  // declared-action check for a close that is, in fact, happening.
  if (created.kind === "under_way") {
    const { existing } = created;
    if (existing.status === "AWAITING_APPROVAL") {
      return {
        kind: "proposed" as const,
        proposal: {
          positionId,
          orderId: existing.id,
          expiresAt: existing.expiresAt,
          rationale: existing.rationale,
          idempotencyKey: existing.idempotencyKey ?? "",
        },
        alreadyWaiting: { quantity: existing.quantity, intent: "intent" in existing ? existing.intent : null, analyst: "analyst" in existing ? (existing.analyst as string | null | undefined) : null },
      };
    }
    return {
      kind: "closed" as const,
      positionId,
      orderId: existing.id,
      alpacaOrderId: null,
      closePrice: 0,
      realizedPnl: 0,
      cost: 0,
      outcome: "BREAKEVEN",
      fillStatus: "PENDING",
      placedAt,
      filledAt: null,
    };
  }
  const order = created.order;
  const saleQty = order.quantity;

  if (needsApproval) {
    notifyProposalPending(order.id);
    return {
      kind: "proposed" as const,
      proposal: { positionId, orderId: order.id, expiresAt: proposal.expiresAt, rationale, idempotencyKey },
    };
  }

  // 2. Submit to Alpaca with client_order_id = idempotencyKey.
  let alpacaOrderId: string | null = null;
  try {
    const alpacaOrder = await placeMarketOrder(
      {
        symbol: position.symbol,
        qty: saleQty,
        side: closeSide,
        clientOrderId: idempotencyKey,
      },
      creds,
      positionEnvironment,
    );
    alpacaOrderId = alpacaOrder.id;
    await prisma.order.update({
      where: { id: order.id },
      data: {
        alpacaOrderId,
        alpacaSubmittedAt: placedAt,
        alpacaConfirmedAt: new Date(),
      },
    });
  } catch (submitErr) {
    const outcome = classifyAlpacaError(submitErr);
    const msg = submitErr instanceof Error ? submitErr.message : String(submitErr);

    if (outcome === "rejected") {
      // Definitive 4xx no — the closing order never landed. Leave Position
      // OPEN; just mark the Order REJECTED so we don't carry a phantom
      // PENDING close.
      console.warn(
        `[closeOpenPosition] Alpaca rejected close for ${position.symbol} (idem=${idempotencyKey.slice(0, 8)}): ${msg}`,
      );
      await prisma.order.update({
        where: { id: order.id },
        data: {
          status: "REJECTED",
          alpacaSubmittedAt: placedAt,
          alpacaConfirmedAt: new Date(),
        },
      });
      throw new Error(`Alpaca rejected close: ${msg}`);
    }

    if (outcome === "missing") {
      // Alpaca has no position. DB is stale — heartbeat will flag it.
      // We do not mutate Position here (per design: detection-only, no
      // inline reconcile). Return the order to REJECTED state so the
      // PENDING close doesn't linger and we don't loop on it.
      console.error(
        `CRITICAL-SYNC-DRIFT [closeOpenPosition] Alpaca has no position for ${position.symbol} but DB row ${positionId} is OPEN. Heartbeat will surface this; no inline mutation. error=${msg}`,
      );
      await prisma.order.update({
        where: { id: order.id },
        data: {
          status: "REJECTED",
          alpacaSubmittedAt: placedAt,
          alpacaConfirmedAt: new Date(),
        },
      });
      throw new Error(
        `Alpaca has no position in ${position.symbol} — DB out of sync. Inspect SyncHealthSnapshot for stale row and reconcile manually.`,
      );
    }

    // Uncertain (5xx / network / timeout). The order may or may not have
    // landed. Leave Order PENDING; reconcile-orders looks it up by
    // client_order_id and adopts whatever Alpaca actually has.
    console.error(
      `CRITICAL-SYNC-UNCERTAIN [closeOpenPosition] Alpaca submit uncertain for ${position.symbol} (idem=${idempotencyKey.slice(0, 8)}): ${msg}. Reconcile will recover via client_order_id.`,
    );
    await prisma.order.update({
      where: { id: order.id },
      data: { alpacaSubmittedAt: placedAt },
    });

    return {
      kind: "closed" as const,
      positionId,
      orderId: order.id,
      alpacaOrderId: null,
      closePrice: 0,
      realizedPnl: 0,
      cost: 0,
      outcome: "BREAKEVEN",
      fillStatus: "PENDING",
      placedAt,
      filledAt: null,
    };
  }

  // 3. Poll up to 5s for fill.
  let closePrice = 0;
  let didFill = false;
  let filledAt: Date | null = null;
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline && alpacaOrderId) {
    const probed = await getOrder(alpacaOrderId, creds);
    if (probed.status === "filled" && probed.filled_avg_price) {
      closePrice = parseFloat(probed.filled_avg_price);
      didFill = true;
      filledAt = probed.filled_at ? new Date(probed.filled_at) : new Date();
      break;
    }
    if (["cancelled", "expired", "rejected"].includes(probed.status)) {
      // Alpaca accepted then killed it. Mark Order CANCELLED; Position
      // stays OPEN since the close never executed.
      await prisma.order.update({
        where: { id: order.id },
        data: { status: "CANCELLED", alpacaConfirmedAt: new Date() },
      });
      throw new Error(`Alpaca close order ${probed.status}`);
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }

  // 4a. Still pending — leave Order PENDING + Position OPEN. reconcile-orders
  // will pick this up by alpacaOrderId.
  if (!didFill) {
    try {
      closePrice = await getLatestPrice(position.symbol, creds);
    } catch {
      closePrice = position.avgCost;
    }
    return {
      kind: "closed" as const,
      positionId,
      orderId: order.id,
      alpacaOrderId,
      closePrice,
      realizedPnl: 0,
      cost: 0,
      outcome: "BREAKEVEN",
      fillStatus: "PENDING",
      placedAt,
      filledAt: null,
    };
  }

  // 4b. Filled — finalize the Position CLOSED with the real Alpaca price. Its dollars are every sale's, the
  // trims already on it plus this one, and win or loss is judged on the whole (sale-result.ts), read under the lock.
  const finalFilledAt = filledAt ?? new Date();
  let realizedPnl = 0;
  let outcome = "BREAKEVEN" as PositionOutcome;
  let positionCost = position.avgCost * saleQty;
  let closing = 0;

  await prisma.$transaction(async (tx) => {
    // Claim the fill first, as the order check does (reconcile-orders.ts): it may have applied this fill while
    // we waited, and then the position already has this sale's dollars and its outcome.
    const claimed = await tx.order.updateMany({
      where: { id: order.id, status: "PENDING" },
      data: { status: "FILLED", filledPrice: closePrice, filledQty: saleQty, filledAt: finalFilledAt },
    });
    await lockPositionRow(tx, positionId);
    const live = await tx.position.findUnique({ where: { id: positionId }, select: { realizedPnl: true, outcome: true } });
    ({ closing, realizedPnl, outcome, cost: positionCost } = await closingResult(tx, { ...position, realizedPnl: live?.realizedPnl ?? null }, closePrice, saleQty));
    if (claimed.count === 0) {
      realizedPnl = live?.realizedPnl ?? 0;
      outcome = (live?.outcome ?? "BREAKEVEN") as PositionOutcome;
    }
    const sign = realizedPnl >= 0 ? "+" : "";

    if (claimed.count > 0) await tx.position.update({
      where: { id: positionId },
      data: {
        status: "CLOSED",
        closePrice,
        closeReason: reason,
        closeSource: source,
        realizedPnl,
        outcome,
        closedAt: finalFilledAt,
      },
    });

    if (claimed.count > 0) await tx.positionEvent.create({
      data: {
        positionId,
        eventType: "CLOSED",
        description: `Position closed (${reason}) at $${closePrice.toFixed(2)}. P&L: ${sign}$${realizedPnl.toFixed(2)} — ${outcome}`,
        priceAt: closePrice,
        // This sale's dollars, as a trim's event carries its own.
        pnlAt: closing,
      },
    });

    const generatedReason =
      auditReason ??
      buildCloseReason(source, reason, position.symbol, closePrice);
    await tx.positionManagementAction.create({
      data: {
        positionId,
        runId: runId ?? null,
        actionType: "FULL_CLOSE",
        source,
        reason: generatedReason,
        fillPrice: closePrice,
        fillQty: saleQty,
        alpacaOrderId,
      },
    });
  });

  // 4c. Flip the paired thesis ACTIVE → CLOSED + write the CLOSED audit row
  //     (P1-18). This is the ONLY close path that truly closes the position
  //     now (fillStatus FILLED) — the proposed/AWAITING_APPROVAL path
  //     returned early above (kind:"proposed") and its flip happens later via
  //     closeThesisOnApproval when the user approves, so we never double-flip.
  //
  //     Centralizing the flip here means EVERY direct-fill close — agent
  //     close_position / manage_position, an Auto-sell ("price_monitor"),
  //     and manual UI closes ("user") — reflects the
  //     close on the thesis consistently. Before this, a cron trailing-stop
  //     close on an approval-OFF book left the thesis ACTIVE with no position.
  //
  //     Scoped by the position's own analystId so we only touch this
  //     analyst's thesis. Idempotent + fail-soft: the helper no-ops if the
  //     agent tool already flipped the thesis, and never throws (the fill is
  //     already committed). PENDING fills (4a) intentionally skip this — the
  //     position isn't CLOSED yet; reconcile-orders flips on actual fill
  //     (moveStockOffHolding).
  if (position.analystId) {
    const { closeThesisForPosition } = await import("@/lib/proposals/thesis-flips");
    // The analyst's words on the sale, or none: the title says what sold.
    const flipRationale = auditReason ?? null;
    await closeThesisForPosition({
      analystId: position.analystId,
      ticker: position.symbol,
      positionId,
      closeReason: reason,
      rationale: flipRationale,
      priceAtTime: closePrice,
      runId,
    });
  }

  // 4d. Void any stale sell proposals on this now-closed position. The agent
  //     may have proposed a stop-close (Order→AWAITING_APPROVAL) that this
  //     direct fill just made moot. Fail-soft; never blocks the committed fill.
  await cancelOrphanedSellProposals(positionId, order.id);

  // 5. Post-close side effect (non-fatal): the trade-closed email below,
  //    fire-and-forget so every close path (agent close_position,
  //    manage_position full close, an Auto-sell, user-UI close) emails
  //    exactly once. Inline (not its own Inngest handler) prevents the
  //    double-send failure mode that would come with a duplicate event
  //    delivery.
  //
  // Suppression: if the close happened inside a MORNING_PLAN run during
  // the morning-cron window (Mon-Fri 7-11 AM ET), the 11 AM digest
  // covers it — skip the immediate email. Off-cycle closes (price-
  // monitor, user-UI, EOD-flatten, tactical-run agent closes) email
  // immediately. Gated on AgentConfig.emailAlerts for trade-closed too
  // so a "no emails for this analyst" opt-out actually means none.
  void (async () => {
    try {
      const run = runId
        ? await prisma.researchRun.findUnique({
            where: { id: runId },
            select: { mode: true },
          })
        : null;
      if (isInsideMorningBatch(run?.mode)) {
        return; // digest will cover it
      }
      const config = position.analystId
        ? await prisma.agentConfig.findUnique({
            where: { id: position.analystId },
            select: { emailAlerts: true, name: true },
          })
        : null;
      if (config && config.emailAlerts === false) return;
      // Every account member subscribed to TRADE_ACTIVITY gets the alert
      // (default: all members; per-member opt-out on /settings/team).
      // Falls back to position.userId only when the account has no
      // membership rows at all.
      const recipients = await getEmailRecipients(
        position.accountId,
        "TRADE_ACTIVITY",
        { fallbackUserId: position.userId },
      );
      if (recipients.length === 0) return;
      const pnlPct = positionCost > 0 ? (realizedPnl / positionCost) * 100 : 0;
      const daysHeld = Math.max(
        1,
        Math.round((Date.now() - new Date(position.openedAt).getTime()) / 86_400_000),
      );
      const isWin = outcome === "WIN";
      const sign2 = realizedPnl >= 0 ? "+" : "";
      const livePrefix = positionEnvironment === "LIVE" ? "[LIVE] " : "";
      const subject = isWin
        ? `${livePrefix}✅ ${position.symbol} closed ${sign2}${pnlPct.toFixed(1)}% — WIN`
        : `${livePrefix}⛔ ${position.symbol} closed ${sign2}${pnlPct.toFixed(1)}% — ${outcome}`;
      const html = tradeClosedHtml({
        ticker: position.symbol,
        direction: position.direction as "LONG" | "SHORT",
        qty: saleQty,
        entryPrice: position.avgCost,
        closePrice,
        currentPrice: closePrice,
        realizedPnl,
        realizedPnlPct: pnlPct,
        outcome,
        closeReason: reason,
        daysHeld,
        tradeId: positionId,
        analystName: config?.name ?? "Hindsight",
        environment: positionEnvironment,
        openedAt: position.openedAt,
        closedAt: new Date(),
      });
      await Promise.all(
        recipients.map((to) => sendEmail({ to, subject, html })),
      );
    } catch (err) {
      console.warn(
        "[closeOpenPosition] trade-closed email failed:",
        err instanceof Error ? err.message : err,
      );
    }
  })();

  return {
    kind: "closed" as const,
    positionId,
    orderId: order.id,
    alpacaOrderId,
    closePrice,
    realizedPnl,
    cost: positionCost,
    outcome,
    fillStatus: "FILLED",
    placedAt,
    filledAt: finalFilledAt,
  };
}

// ─── Cancel Position (pending orders that haven't been filled) ───────────────

/** Broker states after which an order does nothing more. */
const SETTLED = ["filled", "canceled", "cancelled", "expired", "rejected"];
const CANCEL_REREADS = 3;
const CANCEL_REREAD_MS = 300;
/** How long after an approval's send an order with no broker id may still be landing. */
export const SEND_IN_FLIGHT_MS = 2 * 60_000;

/**
 * Cancel a Position whose orders are still PENDING — used when the user
 * decides to abandon a trade before it fills.
 *
 * Safety rules:
 *   - Ask Alpaca to cancel each pending Order, then *re-fetch* Alpaca's
 *     view of that order. We never trust the cancel call's return; we trust
 *     getOrder. Alpaca's cancel is async — it can race a fill.
 *   - If any order actually FILLED on Alpaca (the cancel lost the race),
 *     refuse to cancel the Position and leave the order PENDING: the order
 *     sync (reconcile-orders, every 5 minutes) records the fill the one way
 *     fills are recorded, the stock moved onto Holding and its floor written.
 *     Marking it FILLED here skipped all of that and hid it from the sync.
 *     Throw so the caller knows the position is real now.
 *   - If we couldn't determine an order's terminal state (5xx/network),
 *     log CRITICAL-SYNC-UNCERTAIN and refuse to cancel the Position. The
 *     reconcile cron will resolve it next pass.
 *   - Only mark Position CANCELLED when *every* pending order is confirmed
 *     terminal (canceled/expired/rejected) on Alpaca's side.
 */
export async function cancelPosition(
  positionId: string,
  /** Who cancels, and the words on the row: your Cancel button, or a watch that ended (lib/proposals/watch-ends.ts). */
  by: { source: string; words: string } = { source: "user", words: "Position cancelled manually." },
): Promise<{ refused: string } | void> {
  const position = await prisma.position.findUniqueOrThrow({
    where: { id: positionId },
  });

  if (position.status !== "OPEN") {
    throw new Error(`Position ${positionId} is not OPEN (status: ${position.status})`);
  }

  // Cancel takes unfilled orders off, and the row goes only when nothing ever filled. With no order
  // waiting it once marked a filled holding cancelled and left the shares at the broker (2026-11-19).
  const everFilled = (await prisma.order.count({ where: { positionId, status: "FILLED" } })) > 0;
  const waiting = await prisma.order.count({ where: { positionId, status: "PENDING" } });
  if (waiting === 0) {
    return { refused: `${position.symbol} has no order waiting to fill, so there is nothing to cancel. Close the trade to sell it.` };
  }

  // The position's own book: Paper keys once looked a Live order up in the Paper account (2026-11-19).
  const book = position.environment === "LIVE" ? "LIVE" : "PAPER";
  const creds = await resolveAlpacaCredentials(position.userId, book);
  if (!creds) throw new Error(`This account's ${book === "LIVE" ? "Live" : "Paper"} Alpaca keys could not be read. Position not cancelled.`);

  const pendingOrders = await prisma.order.findMany({
    where: { positionId, status: "PENDING" },
    select: { id: true, alpacaOrderId: true, idempotencyKey: true, intent: true, side: true, quantity: true, alpacaSubmittedAt: true, createdAt: true },
  });

  // Issue cancel requests, then confirm Alpaca's actual state.
  type Confirmed = { orderId: string; finalAlpaca: AlpacaOrder | null; alpacaOrderId: string | null };
  const confirmations: Confirmed[] = [];

  for (const order of pendingOrders) {
    let alpacaId = order.alpacaOrderId;

    // No alpacaOrderId yet (DB-first crash gap). Try to recover via client_order_id.
    if (!alpacaId && order.idempotencyKey) {
      const { getOrderByClientOrderId } = await import("@/lib/alpaca");
      // Not found is null; a lookup that fails throws, and nothing is cancelled on a guess.
      const found = await getOrderByClientOrderId(order.idempotencyKey, creds);
      if (found) alpacaId = found.id;
    }

    // Sent in the last two minutes and not yet at the broker: the send may still land, so nothing is guessed. A buy
    // placed with no card is created PENDING and stamped only when its send returns: its creation is when it left.
    const sentAt = order.alpacaSubmittedAt ?? order.createdAt;
    if (!alpacaId && sentAt && Date.now() - sentAt.getTime() < SEND_IN_FLIGHT_MS) {
      throw new Error(`Order ${order.id} was sent moments ago and the broker hasn't confirmed it yet. Position not cancelled — try again in a minute.`);
    }

    if (!alpacaId) {
      // Truly never landed at Alpaca — safe to mark our row REJECTED.
      confirmations.push({ orderId: order.id, finalAlpaca: null, alpacaOrderId: null });
      continue;
    }

    try {
      await cancelOrder(alpacaId, creds, book);
    } catch {
      // 4xx "not cancellable" usually means already filled or cancelled —
      // fall through to the getOrder below to learn the truth.
    }

    // A cancel is asynchronous at the broker: while it still reads as working (pending_cancel), it is read again,
    // a few times, before the cancel is called unconfirmed.
    let finalAlpaca: AlpacaOrder | null = null;
    try {
      finalAlpaca = await getOrder(alpacaId, creds);
      for (let i = 0; i < CANCEL_REREADS && finalAlpaca && !SETTLED.includes(finalAlpaca.status); i++) {
        await new Promise((r) => setTimeout(r, CANCEL_REREAD_MS));
        finalAlpaca = await getOrder(alpacaId, creds);
      }
    } catch (err) {
      // Couldn't read back. We have no idea if it filled. Don't touch DB.
      console.error(
        `CRITICAL-SYNC-UNCERTAIN [cancelPosition] could not confirm Alpaca state for order ${order.id} (alpaca=${alpacaId}). Refusing to cancel position. error=${err instanceof Error ? err.message : String(err)}`,
      );
      throw new Error(
        `Could not confirm Alpaca state for ${order.id}. Position not cancelled — try again or wait for reconcile cron.`,
      );
    }

    confirmations.push({ orderId: order.id, finalAlpaca, alpacaOrderId: alpacaId });
  }

  // Inspect Alpaca's verdict on each.
  const stillOpen: typeof confirmations = [];
  const filledRaces: typeof confirmations = [];

  for (const c of confirmations) {
    if (!c.finalAlpaca) continue;
    const s = c.finalAlpaca.status;
    const done = ["canceled", "cancelled", "expired", "rejected"].includes(s);
    // An order that ended with shares bought is a fill, never dropped as cancelled. One still working is still open.
    if (s === "filled" || (done && parseFloat(c.finalAlpaca.filled_qty ?? "0") > 0)) filledRaces.push(c);
    else if (!done) stillOpen.push(c);
  }

  if (stillOpen.length > 0) {
    console.error(
      `CRITICAL-SYNC-UNCERTAIN [cancelPosition] ${stillOpen.length} order(s) still alive on Alpaca after cancel attempt; refusing to cancel position ${positionId}.`,
    );
    throw new Error(
      `Some orders did not cancel cleanly. Position not cancelled — try again or wait for reconcile cron.`,
    );
  }

  if (filledRaces.length > 0) {
    // The cancel lost a race: the broker filled first. The order stays PENDING for the order sync to record.
    console.error(
      `CRITICAL-SYNC-RECOVERED [cancelPosition] ${filledRaces.length} order(s) filled while cancelling position ${positionId}; left for the order sync to record, refusing to cancel.`,
    );
    throw new Error(
      `Cancel raced an Alpaca fill. ${filledRaces.length} order(s) filled before the cancel landed: the shares are bought, and the order sync records the fill within 5 minutes. Position remains OPEN.`,
    );
  }

  // All clear — every pending order is terminal on Alpaca's side. Safe to cancel.
  await prisma.$transaction(async (tx) => {
    for (const c of confirmations) {
      const aStatus = c.finalAlpaca?.status;
      const finalDbStatus =
        aStatus === "rejected" ? "REJECTED" : "CANCELLED";
      await tx.order.update({
        where: { id: c.orderId },
        data: {
          status: finalDbStatus,
          alpacaOrderId: c.alpacaOrderId,
          alpacaConfirmedAt: new Date(),
        },
      });
    }

    if (everFilled) {
      await tx.positionEvent.create({
        data: { positionId, eventType: "PRICE_CHECK", description: `${confirmations.length} pending order(s) cancelled. The holding is unchanged.` },
      });
      return;
    }

    await tx.position.update({
      where: { id: positionId },
      data: {
        status: "CANCELLED",
        closedAt: new Date(),
        closeReason: "MANUAL",
        closeSource: by.source,
        realizedPnl: 0,
      },
    });

    await tx.positionEvent.create({
      data: {
        positionId,
        eventType: "CLOSED",
        description: `${by.words} ${confirmations.length} pending order(s) confirmed cancelled on Alpaca.`,
        priceAt: position.avgCost,
        pnlAt: 0,
      },
    });
  });
}
