/**
 * The add and the trim (`changePosition`): the add tool's whole job and the
 * sell tool's part sale (lib/agent/tools/add.ts, sell.ts). Until 2026-11-18
 * this was the manage_position tool, which the model called with an action;
 * each is now its own tool, and the model names neither an action nor a
 * reason code. It sits with the trade code, not the tools (expert review
 * 4.4-11): no agent calls it.
 * Every change writes a PositionManagementAction audit record.
 *
 * Selling the WHOLE holding is sell's other path (close_position until
 * 2026-11-18), never an action here: two paths that sell a whole position
 * means one silently loses whichever feature the other gains next (DAV-220).
 *
 * A level is not moved here: a level is a trigger (edit_triggers).
 *
 * A trim ALSO writes a ThesisUpdate row on the paired thesis (DAV-198) — the
 * thesis timeline is the activity log the analyst and the sheet read.
 */

import { randomUUID } from "node:crypto";
import { forHeldStock } from "@/lib/agent/analyst-scope";
import type { ToolContext } from "@/lib/agent/tool-context";
import { prisma } from "@/lib/prisma";
import { getAccount, getOrder, getLatestPrice, closePositionPartial, placeMarketOrder } from "@/lib/alpaca";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { addPositionValue, addShareCount, addWholeLine } from "@/lib/agent/tools/add-sizing";
import { holdingFloor } from "@/lib/trading/holding-floor";
import { loadAccountRisk } from "@/lib/agent/load-account-risk";
import { industryShareLine } from "@/lib/agent/portfolio-risk";
import { isExcluded } from "@/lib/agent/universe";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import {
  approvalRequired,
  cardWaitDays,
  maybeAwaitApproval,
  awaitingApprovalEnvelope,
  notifyProposalPending,
  recordProposalRunEvent,
} from "@/lib/proposals/maybe-await-approval";
import { lockPositionRow, lockPositionSales } from "@/lib/proposals/position-lock";
import { saleDollars } from "@/lib/trading/sale-result";
import { alreadyWaits, makeRoomFor, tradeWords } from "@/lib/proposals/one-card";
import { answeredLine, answers, staged as stagedSale } from "@/lib/proposals/staged";
import { termsColumns } from "@/lib/trading/order-terms";
import { fillInFor } from "@/lib/trading/fill-in";
import { CARD_WAIT_DAYS_DEFAULT } from "@/lib/proposals/card-life";
import { DEFAULT_TRIM_PCT } from "@/lib/agent/triggers/fire-mode";
import { findRelatedThesisId } from "@/lib/proposals/execute";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { mostInOneStock, sizeAdd } from "@/lib/agent/position-sizing";
import { cashProblem } from "@/lib/trading/margin";
import { sendBuyFilled } from "@/lib/proposals/after-buy";

/**
 * Classify an Alpaca submit error — same shape as place_trade / closeOpenPosition.
 *
 *   "rejected"  — 4xx with a definitive "no". Mark Order REJECTED; Position
 *                 unchanged (we never mutated it).
 *   "uncertain" — Network/5xx/timeout. Leave Order PENDING; reconcile-orders
 *                 looks it up by client_order_id and adopts whatever Alpaca
 *                 actually has.
 */
function classifyAlpacaError(err: unknown): "rejected" | "uncertain" {
  const e = err as { statusCode?: number; status?: number; message?: string };
  const code = e?.statusCode ?? e?.status;
  if (typeof code === "number" && code >= 400 && code < 500) return "rejected";
  return "uncertain";
}

type ManagePositionStatus = "NO_POSITION" | "CLOSED" | "PARTIAL_CLOSE" | "ADDED" | "FAILED" | "PROPOSED";

interface ManagePositionTicker {
  ticker: string;
  tag: string;
  summary: string;
  actionIcon: string;
}

interface ManagePositionData {
  success: boolean;
  ticker: string;
  action: string;
  status: ManagePositionStatus;
  message: string;
  tickers: ManagePositionTicker[];
  // Trade-as-Proposal — populated by proposal branches; ToolUIRenderer
  // reads this to dispatch the proposal kind to ProposalCard.
  // See docs/plans/TRADE_AS_PROPOSAL.md §6.1.
  items?: ToolUIItem[];
  // optional per-action fields
  /** The trade that already waits for the owner, when this one folded into it (one-card.ts). */
  orderId?: string;
  direction?: string;
  entryPrice?: number;
  closePrice?: number;
  realizedPnl?: number;
  pnlPct?: number;
  outcome?: string;
  closedQty?: number;
  remainingQty?: number;
  fillPrice?: number;
  partialPnl?: number;
  addedQty?: number;
  newTotalQty?: number;
  newAvgCost?: number;
  /** How an add was sized, for the agent; never on the proposal's reason. */
  sizing?: string[];
  trailPct?: number;
  portfolioUpdate?: { remainingSlots: number; remainingBuyingPower: number; openPositionCount: number };
}

type ManagePositionReturn = { summary: string; data: ManagePositionData; sources: never[] };


/** An add or a trim, as the add and sell tools ask for it (the model never names an action). */
export type PositionChange = {
  symbol: string;
  action: "partial_close" | "add_to_position";
  /** A trim's size, % of the holding. */
  close_pct?: number;
  /** Your chat's own words on it; a run's note on the stock is the reason (lib/proposals/auto-writeup.ts). */
  reason?: string;
  /** Your chat's dollar amount for an add; a run's add is sized by the analyst's rules (DAV-317). */
  add_notional?: number;
};

/** The add and the trim: the add tool's whole job, and the sell tool's part sale. */
export async function changePosition(args: PositionChange, ctx: ToolContext): Promise<ManagePositionReturn> {
  const ticker = args.symbol.toUpperCase().trim();
  // The Master Chat trims or adds for the stock's holder, in its book (analyst-scope.ts).
  const held = await forHeldStock(ctx, ticker);
  if (held.question) {
    return { summary: held.question, data: { success: false, ticker, action: args.action, status: "FAILED" as const, message: held.question, tickers: [{ ticker, tag: "Which?", summary: held.question, actionIcon: "failed" }] }, sources: [] };
  }
  ctx = held.ctx;

  // Scope by environment so a LIVE run never operates on a PAPER position
  // (and vice versa) — they live in different Alpaca accounts.
  const runEnvironment = ctx.runEnvironment ?? "PAPER";
  const position = await prisma.position.findFirst({
    where: {
      userId: ctx.userId,
      symbol: ticker,
      status: "OPEN",
      environment: runEnvironment,
      ...(ctx.analystId ? { analystId: ctx.analystId } : {}),
    },
    include: { analyst: { select: { name: true } } },
  });

  if (!position) {
    return {
      summary: `No open position in ${ticker}`,
      data: {
        success: false,
        ticker,
        action: args.action,
        status: "NO_POSITION" as const,
        message: `No open position in ${ticker}. No action taken.`,
        tickers: [{ ticker, tag: "N/A", summary: `No open position in ${ticker}`, actionIcon: "failed" }],
      },
      sources: [],
    };
  }

  const analystId = ctx.analystId || position.analystId;
  const creds =
    ctx.alpacaCreds ??
    (await resolveAlpacaCredentials(ctx.userId, runEnvironment)) ??
    undefined;

  // The thesis every order this tool creates names (P1-33 Activity tab), best-effort: a position without one still
  // trades, and a null names none (a position's thesis is the one its orders name, lib/trading/position-thesis.ts).
  const auditThesisId =
    analystId != null
      ? await findRelatedThesisId(analystId, ticker).catch(() => null)
      : null;

  try {
    switch (args.action) {
      // ── PARTIAL CLOSE ───────────────────────────────────────────────────
      case "partial_close": {
        // Unnamed, the trim that woke the run sells its own size.
        const pct = args.close_pct ?? (ctx.firedTrim?.ticker === ticker ? ctx.firedTrim.pct : DEFAULT_TRIM_PCT);
        const closeSide: "buy" | "sell" = position.direction === "LONG" ? "sell" : "buy";
        const idempotencyKey = randomUUID();
        const placedAt = new Date();
        // Trade-as-Proposal: sells flow through requireApprovalSells{Live,Paper}.
        // On, the trim is created already AWAITING_APPROVAL and we return
        // before Alpaca; off, it is sent below.
        const needsApproval = await approvalRequired({
          accountId: ctx.accountId,
          intent: "PARTIAL_CLOSE",
          environment: position.environment as "PAPER" | "LIVE",
        });
        // It waits the owner's number of trading days; a trigger run's keeps its fired line (staged.ts).
        const proposal = stagedSale(answers(ctx.firedTrigger, ticker, "SELL"), placedAt, {
          waitDays: needsApproval ? await cardWaitDays(ctx.accountId) : CARD_WAIT_DAYS_DEFAULT,
          line: answeredLine(ctx.firedTrigger, ticker, "SELL"),
        });
        const expiresAt = proposal.expiresAt;

        // 1. DB tx under the position lock (DAV-282): a trim is a market
        //    sell, so it never sells past what is held and not already in a
        //    sent trim, and never alongside a sent full close. The position
        //    itself is not touched until the fill.
        const staged = await prisma.$transaction(async (tx) => {
          const sales = await lockPositionSales(tx, position.id);
          const nothingLeft = { kind: "nothing_left" as const, sentClose: sales.sentClose };
          if (sales.sentClose || sales.held <= 0) return nothingLeft;
          const wanted = Math.max(1, Math.floor(sales.held * (pct / 100)));
          if (wanted >= sales.held) return { kind: "whole" as const };
          const quantity = Math.min(wanted, sales.sellable);
          if (quantity <= 0) return nothingLeft;
          // One card per stock: a trim already waiting stays; a sale, add or buy waiting is replaced by this trim.
          if (needsApproval) {
            const room = await makeRoomFor(tx, { thesisId: auditThesisId, positionId: position.id, stock: { symbol: position.symbol, userId: position.userId, environment: position.environment }, intent: "PARTIAL_CLOSE", replacement: tradeWords("PARTIAL_CLOSE", quantity), triggerIds: proposal.triggerIds, now: placedAt });
            if (room.same) return { kind: "same" as const, order: room.same };
          }
          const created = await tx.order.create({
            data: {
              positionId: position.id,
              userId: ctx.userId,
              environment: position.environment,
              symbol: ticker,
              side: closeSide.toUpperCase(),
              orderType: "MARKET",
              quantity,
              status: needsApproval ? "AWAITING_APPROVAL" : "PENDING",
              ...(needsApproval ? { ...proposal, rationale: args.reason, proposedPrice: await getLatestPrice(ticker, creds).catch(() => null) } : {}),
              alpacaOrderId: null,
              idempotencyKey,
              intent: "PARTIAL_CLOSE",
              thesisId: auditThesisId,
              createdAt: placedAt,
            },
          });
          return { kind: "created" as const, order: created, held: sales.held };
        });

        if (staged.kind === "whole") {
          return {
            summary: `That part is the whole holding: sell with percent 100`,
            data: {
              success: false, ticker, action: args.action, status: "FAILED" as const,
              message: "That percent would sell the whole holding. To sell it all, call sell with percent 100.",
              tickers: [{ ticker, tag: "Failed", summary: "Sell with percent 100 to sell it all", actionIcon: "failed" }],
            },
            sources: [],
          };
        }
        if (staged.kind === "same") {
          const waits = alreadyWaits(staged.order.intent ?? "PARTIAL_CLOSE", staged.order.quantity, ticker, staged.order.analyst);
          await recordProposalRunEvent({ runId: ctx.runId, type: "position_modify_proposed", ticker, orderId: staged.order.id, title: waits.title, payload: { kept: true } });
          return {
            summary: waits.summary,
            data: { success: true, ticker, action: args.action, status: "PROPOSED" as const, orderId: staged.order.id, message: waits.message, tickers: waits.tickers },
            sources: [],
          };
        }
        if (staged.kind === "nothing_left") {
          const why = staged.sentClose
            ? `a full close of ${ticker} is already sent (order ${staged.sentClose.id})`
            : `every ${ticker} share is already in a sent sell`;
          return {
            summary: `Nothing left to trim: ${ticker}`,
            data: {
              success: true, ticker, action: args.action, status: "NO_POSITION" as const,
              message: `No trim sent — ${why}.`,
              tickers: [{ ticker, tag: "Selling", summary: `No trim — ${why}`, actionIcon: "hold" }],
            },
            sources: [],
          };
        }
        const { order, held } = staged;
        const closeQty = order.quantity;

        if (needsApproval) {
          notifyProposalPending(order.id);
          const awaiting = {
            state: "awaiting_approval" as const,
            orderId: order.id,
            positionId: position.id,
            expiresAt,
            rationale: args.reason ?? null,
          };
          await recordProposalRunEvent({
            runId: ctx.runId,
            type: "position_modify_proposed",
            ticker,
            orderId: order.id,
            title: `Proposed trimming ${ticker} ${pct}%`,
          });
          return {
            summary: `Partial close proposed: ${ticker} (-${pct}%)`,
            data: {
              success: true, ticker, action: args.action, status: "PROPOSED" as const,
              closedQty: closeQty,
              remainingQty: held - closeQty,
              fillPrice: position.avgCost,
              partialPnl: 0,
              tickers: [],
              // Today's price, as on the card; the gain from our cost (expert review 4.1).
              ...awaitingApprovalEnvelope({
                awaiting,
                ticker,
                direction: position.direction as "LONG" | "SHORT",
                intent: "PARTIAL_CLOSE",
                shares: closeQty,
                estimatedPrice: order.proposedPrice != null && order.proposedPrice > 0 ? order.proposedPrice : position.avgCost,
                avgCost: position.avgCost,
              }),
            },
            sources: [],
          };
        }

        // 2. Submit to Alpaca with client_order_id = idempotencyKey.
        let alpacaOrderId: string | null = null;
        try {
          const alpacaOrder = await closePositionPartial(ticker, closeQty, closeSide, creds, position.environment as "PAPER" | "LIVE", idempotencyKey);
          alpacaOrderId = alpacaOrder.id;
          await prisma.order.update({
            where: { id: order.id },
            data: { alpacaOrderId, alpacaSubmittedAt: placedAt, alpacaConfirmedAt: new Date() },
          });
        } catch (submitErr) {
          const outcome = classifyAlpacaError(submitErr);
          const msg = submitErr instanceof Error ? submitErr.message : String(submitErr);
          if (outcome === "rejected") {
            await prisma.order.update({
              where: { id: order.id },
              data: { status: "REJECTED", alpacaSubmittedAt: placedAt, alpacaConfirmedAt: new Date() },
            });
            return {
              summary: `Partial close rejected: ${ticker}`,
              data: {
                success: false, ticker, action: args.action, status: "FAILED" as const,
                message: `Alpaca rejected partial close: ${msg}`,
                tickers: [{ ticker, tag: "Rejected", summary: msg, actionIcon: "failed" }],
              },
              sources: [],
            };
          }
          // Uncertain — leave PENDING, reconcile will recover via clientOrderId.
          console.error(
            `CRITICAL-SYNC-UNCERTAIN [manage_position:partial_close] ${ticker} (idem=${idempotencyKey.slice(0, 8)}): ${msg}. Reconcile will recover.`,
          );
          await prisma.order.update({
            where: { id: order.id },
            data: { alpacaSubmittedAt: placedAt },
          });
          return {
            summary: `Partial close pending: ${ticker} (status uncertain)`,
            data: {
              success: true, ticker, action: args.action, status: "PARTIAL_CLOSE" as const,
              closedQty: closeQty,
              remainingQty: held - closeQty,
              fillPrice: position.avgCost,
              partialPnl: 0,
              message: `Partial close submitted but status uncertain (${msg}). Reconcile cron will resolve.`,
              tickers: [{ ticker, tag: "Pending", summary: "Awaiting reconcile", actionIcon: "hold" }],
            },
            sources: [],
          };
        }

        // 3. Poll up to 5s for fill.
        let fillPrice: number | null = null;
        const deadline = Date.now() + 5_000;
        while (Date.now() < deadline && alpacaOrderId) {
          const polled = await getOrder(alpacaOrderId, creds);
          if (polled.status === "filled" && polled.filled_avg_price) {
            fillPrice = parseFloat(polled.filled_avg_price);
            break;
          }
          if (["cancelled", "expired", "rejected"].includes(polled.status)) {
            await prisma.order.update({
              where: { id: order.id },
              data: { status: "CANCELLED", alpacaConfirmedAt: new Date() },
            });
            return {
              summary: `Partial close ${polled.status}: ${ticker}`,
              data: {
                success: false, ticker, action: args.action, status: "FAILED" as const,
                message: `Alpaca partial close ${polled.status}`,
                tickers: [{ ticker, tag: polled.status, summary: `Alpaca ${polled.status}`, actionIcon: "failed" }],
              },
              sources: [],
            };
          }
          await new Promise((r) => setTimeout(r, 1_000));
        }

        // 4a. Still pending — leave Order PENDING, Position unchanged.
        if (fillPrice == null) {
          const lastPrice = await getLatestPrice(ticker, creds).catch(() => position.avgCost);
          return {
            summary: `Partial close pending: ${ticker} (${closeQty} shares awaiting fill)`,
            data: {
              success: true, ticker, action: args.action, status: "PARTIAL_CLOSE" as const,
              closedQty: closeQty,
              remainingQty: held - closeQty,
              fillPrice: lastPrice,
              partialPnl: 0,
              message: `Partial close submitted (${closeQty} shares of ${ticker}) — awaiting Alpaca fill.`,
              tickers: [{ ticker, tag: "Pending", summary: `${closeQty} shares awaiting fill`, actionIcon: "hold" }],
            },
            sources: [],
          };
        }

        // 4b. Filled — finalize the partial close.
        const newQty = held - closeQty;
        const partialPnl = saleDollars(position, fillPrice, closeQty);
        const pnlSign = partialPnl >= 0 ? "+" : "";

        await prisma.$transaction(async (tx) => {
          // Claim the fill first, as the order check does (reconcile-orders.ts): if it applied this fill while we
          // waited, the shares and dollars are already off the position.
          const claimed = await tx.order.updateMany({
            where: { id: order.id, status: "PENDING" },
            data: { status: "FILLED", filledPrice: fillPrice!, filledQty: closeQty, filledAt: new Date() },
          });
          if (claimed.count === 0) return;
          // Under the lock, so the trim's dollars add to what the position has made so far and the close counts
          // them (sale-result.ts). Decrement, not set: another sale may have landed since `held` was read.
          await lockPositionRow(tx, position.id);
          const live = await tx.position.findUnique({ where: { id: position.id }, select: { realizedPnl: true } });
          await tx.position.update({
            where: { id: position.id },
            data: { quantity: { decrement: closeQty }, realizedPnl: (live?.realizedPnl ?? 0) + partialPnl },
          });

          await tx.positionEvent.create({
            data: {
              positionId: position.id,
              eventType: "PARTIAL_CLOSE",
              description: `Partial close: sold ${closeQty} of ${held} shares (${pct}%) at $${fillPrice!.toFixed(2)}. P&L on portion: ${pnlSign}$${partialPnl.toFixed(2)}. Remaining: ${newQty} shares.`,
              priceAt: fillPrice!,
              pnlAt: partialPnl,
            },
          });

          await tx.positionManagementAction.create({
            data: {
              positionId: position.id,
              runId: ctx.runId ?? null,
              actionType: "PARTIAL_CLOSE",
              source: "agent",
              prevQty: held,
              newQty,
              reason: args.reason ?? "",
              alpacaOrderId,
              fillPrice: fillPrice!,
              fillQty: closeQty,
            },
          });

          if (ctx.runId) {
            await tx.runEvent.create({
              data: {
                runId: ctx.runId,
                type: "position_modified",
                title: `Partial close: ${ticker}`,
                message: `Sold ${closeQty} of ${held} shares (${pct}%) at $${fillPrice!.toFixed(2)}. ${pnlSign}$${partialPnl.toFixed(2)} realized. ${newQty} shares remain.`,
                payload: { ticker, action: "partial_close", closeQty, newQty, fillPrice, partialPnl, pct } as object,
              },
            });
          }

          await tx.tradeDecision.create({
            data: {
              runId: ctx.runId,
              analystId,
              userId: ctx.userId,
              accountId: ctx.accountId,
              symbol: ticker,
              decision: "PARTIAL_EXIT",
              reasoning: args.reason,
              positionId: position.id,
              orderId: order.id,
            },
          });
        });

        // DAV-198 — a trim is a plan change; put it on the thesis timeline,
        // not just the position audit tables. Non-fatal like every
        // writeThesisUpdate call — the fill already landed.
        if (auditThesisId) {
          await writeThesisUpdate({
            thesisId: auditThesisId,
            type: "UPDATED",
            summary: `Trimmed ${ticker} ${pct}% — sold ${closeQty} of ${held} shares at $${fillPrice.toFixed(2)} (${pnlSign}$${partialPnl.toFixed(2)})`,
            rationale: args.reason,
            fieldChanges: {
              position: {
                from: `${held} shares`,
                to: `${newQty} shares`,
              },
            },
            runId: ctx.runId ?? null,
            tradeId: position.id,
            priceAtTime: fillPrice,
          });
        }

        return {
          summary: `Partial close ${ticker}: sold ${pct}% (${closeQty} shares) ${pnlSign}$${partialPnl.toFixed(2)}`,
          data: {
            success: true,
            ticker,
            action: args.action,
            status: "PARTIAL_CLOSE" as const,
            closedQty: closeQty,
            remainingQty: newQty,
            fillPrice,
            partialPnl,
            message: `Sold ${closeQty} shares of ${ticker} at $${fillPrice.toFixed(2)}. ${pnlSign}$${partialPnl.toFixed(2)} realized. ${newQty} shares remain.`,
            tickers: [{ ticker, tag: `Partial (-${pct}%)`, summary: `Sold ${closeQty} shares @ $${fillPrice.toFixed(2)}. ${pnlSign}$${partialPnl.toFixed(2)} realized.`, actionIcon: partialPnl >= 0 ? "closed-win" : "closed-loss" }],
          },
          sources: [],
        };
      }

      // ── ADD TO POSITION ──────────────────────────────────────────────────
      case "add_to_position": {
        // Only the principal's chat may name the add. A run's add — and a
        // chat that names none — is sized by the analyst's rules below.
        const principalNotional =
          ctx.runMode === "PRINCIPAL_CHAT" && args.add_notional != null && args.add_notional > 0 ? args.add_notional : null;

        // ── PR #359 gate parity: exclusion + enabled ────────────────────
        // add_to_position is a buy that increases dollar exposure — must
        // honor the same hard gates place_trade enforces for new entries.
        // Historically this branch bypassed them, so a disabled analyst
        // could still grow its book via adds. See docs/plans/TRADE_AS_PROPOSAL.md §13.

        // Exclusion list — hard reject for any add on an excluded name.
        if (isExcluded(ticker, { exclusionList: ctx.exclusionList })) {
          const blockedMsg = `$${ticker} is on this analyst's exclusion list — cannot add to the position.`;
          return {
            summary: `Add blocked: $${ticker} — excluded`,
            data: {
              success: false, ticker, action: args.action, status: "FAILED" as const,
              message: blockedMsg,
              tickers: [{ ticker, tag: "Failed", summary: blockedMsg, actionIcon: "failed" }],
            },
            sources: [],
          };
        }

        // Enabled — a paused analyst cannot grow its exposure. Existing
        // positions stay manageable via partial_close / close_position / stops;
        // only NEW dollar exposure is blocked.
        if (ctx.analystId) {
          const analystEnabledCheck = await prisma.agentConfig.findUnique({
            where: { id: ctx.analystId },
            select: { enabled: true, name: true },
          });
          if (analystEnabledCheck && !analystEnabledCheck.enabled) {
            const blockedMsg =
              `Add blocked: analyst "${analystEnabledCheck.name}" is disabled — ` +
              `new dollar exposure is paused. Existing positions remain ` +
              `manageable (trims, exits, stops fire). Re-enable the analyst ` +
              `in settings to resume adds and new entries.`;
            return {
              summary: `Add blocked: $${ticker} — analyst paused`,
              data: {
                success: false, ticker, action: args.action, status: "FAILED" as const,
                message: blockedMsg,
                tickers: [{ ticker, tag: "Paused", summary: blockedMsg, actionIcon: "failed" }],
              },
              sources: [],
            };
          }
        }

        // What the shares will actually cost: today's price, not the price
        // we paid. On the approval path the order's share count is what
        // Alpaca is sent, so sizing an add off the entry-era average cost
        // spends more than asked on exactly the positions worth adding to
        // — a winner up 25% would buy 25% more stock than the dollar
        // figure on the approval card. Falls back to the average cost when
        // the quote fails, which is the old behaviour and no worse.
        const addPrice = await getLatestPrice(ticker, creds).catch(() => null);
        const sizingPrice = addPrice != null && addPrice > 0 ? addPrice : position.avgCost;

        // ── The add's size: half the analyst's trade size (DAV-317, g-sizing-ways) ─────
        // Trimmed to the room left under most in one stock, the holding valued
        // at today's price (sizeAdd, lib/agent/position-sizing.ts). The owner's
        // chat may name dollars; past most in one stock it is refused, whoever
        // asks. The floor decides when we sell; it sizes nothing.
        const direction = position.direction === "SHORT" ? "SHORT" : "LONG";
        // The account (equity) and the stock's triggers, for the reply's whole-holding line.
        const [accountRisk, triggerRow] = await Promise.all([
          loadAccountRisk({ accountId: ctx.accountId, environment: position.environment as "PAPER" | "LIVE", creds }).catch(() => null),
          auditThesisId
            ? prisma.thesis.findUnique({ where: { id: auditThesisId }, select: { triggers: true } }).catch(() => null)
            : Promise.resolve(null),
        ]);
        // The floor is the stock's own: its tightest protective sale on its triggers (expert review 4.1, g-floor-copy).
        const floor = holdingFloor({ direction, avgCost: position.avgCost, price: sizingPrice, peakPrice: position.peakPrice, triggers: triggerRow?.triggers });
        const sizeSettings = { tradeSize: ctx.tradeSize, maxPositionTotal: ctx.maxPositionTotal };
        const totalCap = mostInOneStock(sizeSettings);
        const currentValue = addPositionValue(position.quantity, sizingPrice);
        let notional: number;
        let addSizingLine: string;
        if (principalNotional != null) {
          notional = principalNotional;
          addSizingLine = `Sized by the owner: $${Math.round(notional).toLocaleString()}.`;
        } else {
          const sized = sizeAdd({ ...sizeSettings, heldValue: currentValue, price: sizingPrice });
          if ("refused" in sized) {
            return {
              summary: `Add refused: $${ticker}`,
              data: {
                success: false, ticker, action: args.action, status: "FAILED" as const,
                message: sized.refused,
                tickers: [{ ticker, tag: "Failed", summary: "Exceeds most-in-one-stock", actionIcon: "failed" }],
              },
              sources: [],
            };
          }
          notional = sized.notional;
          addSizingLine = sized.line;
        }

        // ── Most in one stock binds the owner's own number too ─────
        if (totalCap != null && currentValue + notional > totalCap + 0.005) {
          return {
            summary: `Add would exceed the most this analyst may hold in one stock`,
            data: {
              success: false, ticker, action: args.action, status: "FAILED" as const,
              message: `Adding $${Math.round(notional).toLocaleString()} to the current $${currentValue.toFixed(0)} position would take it past the most this analyst may hold in one stock ($${totalCap.toFixed(0)}, a setting on the analyst). Trim or wait rather than adding beyond it.`,
              tickers: [{ ticker, tag: "Failed", summary: "Exceeds most-in-one-stock", actionIcon: "failed" }],
            },
            sources: [],
          };
        }

        // Use margin off (the owner's setting): the add is paid from cash, whoever places it (lib/trading/margin.ts).
        const short = await cashProblem({ accountId: ctx.accountId, userId: ctx.userId, environment: runEnvironment, creds, symbol: ticker, side: position.direction === "LONG" ? "BUY" : "SELL", cost: notional });
        if (short) {
          return {
            summary: `Add blocked: $${ticker} — not enough cash`,
            data: { success: false, ticker, action: args.action, status: "FAILED" as const, message: short, tickers: [{ ticker, tag: "Failed", summary: short, actionIcon: "failed" }] },
            sources: [],
          };
        }

        const idempotencyKey = randomUUID();
        const placedAt = new Date();
        const addSide: "buy" | "sell" = position.direction === "LONG" ? "buy" : "sell";
        // The share count the approval path actually submits, so it is
        // sized at what the shares cost today.
        const approxQty = addShareCount(notional, addPrice, position.avgCost);
        // The whole position after the add, at today's price (expert review 4.1): its new average cost, and what
        // it loses at its floor, so the agent can see whether the add can turn the holding into a loss.
        const afterQty = position.quantity + approxQty;
        const afterAvg = afterQty > 0 ? (position.quantity * position.avgCost + approxQty * sizingPrice) / afterQty : position.avgCost;
        const wholeLine = addWholeLine({ ticker, direction, qty: afterQty, avgCost: afterAvg, price: sizingPrice, floor, equity: accountRisk?.equity ?? null, added: approxQty });
        // The stock's industry and sector, and their share of the account after the add (expert review 1.14-4).
        const heldGics = accountRisk?.open?.held.find((h) => h.symbol.toUpperCase() === ticker.toUpperCase())?.gics ?? null;
        const addShareLine = accountRisk?.open ? industryShareLine(accountRisk.open, heldGics, ticker, { equity: accountRisk.equity, tradeNotional: approxQty * sizingPrice, trade: "add" }) : null;
        const addSizing = [addSizingLine, wholeLine, ...(addShareLine ? [addShareLine] : [])];

        // The add's terms, the owner's fill-in (expert review 1.13-5): a Day limit at the price it fired at, or
        // the live price, plus his chase. Sent as is, or kept on the card.
        const terms = await fillInFor(ctx.accountId, {
          side: addSide.toUpperCase(),
          intent: "ADD",
          price: answeredLine(ctx.firedTrigger, ticker, "BUY")?.price ?? addPrice ?? sizingPrice,
        });

        // 1. DB tx — create PENDING order, do not mutate Position yet.
        const order = await prisma.order.create({
          data: {
            positionId: position.id,
            userId: ctx.userId,
            environment: position.environment,
            symbol: ticker,
            side: addSide.toUpperCase(),
            ...termsColumns(terms),
            quantity: approxQty,
            status: "PENDING",
            alpacaOrderId: null,
            idempotencyKey,
            intent: "ADD",
            thesisId: auditThesisId,
            createdAt: placedAt,
          },
        });

        // ── Trade-as-Proposal seam ──
        // Adds increase exposure, so requireApprovalBuys{Live,Paper} gates them.
        // When on, the helper flips the just-created Order →
        // AWAITING_APPROVAL + sends email; we return early before Alpaca.
        {
          const awaiting = await maybeAwaitApproval({
            accountId: ctx.accountId,
            positionId: position.id,
            orderId: order.id,
            intent: "ADD",
              environment: position.environment as "PAPER" | "LIVE",
            rationale: args.reason ?? null,
            triggerIds: answers(ctx.firedTrigger, ticker, "BUY"),
            firedLine: answeredLine(ctx.firedTrigger, ticker, "BUY"),
            proposedPrice: addPrice,
          });
          if (awaiting?.alreadyWaiting) {
            const waits = alreadyWaits(awaiting.alreadyWaiting.intent ?? "ADD", awaiting.alreadyWaiting.quantity, ticker, awaiting.alreadyWaiting.analyst);
            await recordProposalRunEvent({ runId: ctx.runId, type: "position_modify_proposed", ticker, orderId: awaiting.orderId, title: waits.title, payload: { kept: true } });
            return {
              summary: waits.summary,
              data: { success: true, ticker, action: args.action, status: "PROPOSED" as const, orderId: awaiting.orderId, message: waits.message, tickers: waits.tickers },
              sources: [],
            };
          }
          if (awaiting?.state === "awaiting_approval") {
            await recordProposalRunEvent({
              runId: ctx.runId,
              type: "position_modify_proposed",
              ticker,
              orderId: awaiting.orderId,
              title: `Proposed adding to ${ticker}`,
              payload: { sizing: addSizing },
            });
            return {
              summary: `Add proposed: ${ticker} +$${notional}`,
              data: {
                success: true, ticker, action: args.action, status: "PROPOSED" as const,
                addedQty: approxQty,
                newTotalQty: afterQty,
                fillPrice: sizingPrice,
                newAvgCost: Math.round(afterAvg * 100) / 100,
                sizing: addSizing,
                tickers: [],
                ...awaitingApprovalEnvelope({
                  awaiting,
                  ticker,
                  direction: position.direction as "LONG" | "SHORT",
                  intent: "ADD",
                  shares: approxQty,
                  // Today's price, as on the card; the holding's gain from our cost (expert review 4.1).
                  estimatedPrice: sizingPrice,
                  estimatedCost: notional,
                  avgCost: position.avgCost,
                }),
              },
              sources: [],
            };
          }
        }

        // 2. Submit to Alpaca with client_order_id = idempotencyKey.
        let alpacaOrderId: string | null = null;
        try {
          const addOrder = await placeMarketOrder({
            symbol: ticker,
            side: addSide,
            notional,
            clientOrderId: idempotencyKey,
            terms,
          }, creds, position.environment as "PAPER" | "LIVE");
          alpacaOrderId = addOrder.id;
          await prisma.order.update({
            where: { id: order.id },
            data: { alpacaOrderId, alpacaSubmittedAt: placedAt, alpacaConfirmedAt: new Date() },
          });
        } catch (submitErr) {
          const outcome = classifyAlpacaError(submitErr);
          const msg = submitErr instanceof Error ? submitErr.message : String(submitErr);
          if (outcome === "rejected") {
            await prisma.order.update({
              where: { id: order.id },
              data: { status: "REJECTED", alpacaSubmittedAt: placedAt, alpacaConfirmedAt: new Date() },
            });
            return {
              summary: `Add rejected: ${ticker}`,
              data: {
                success: false, ticker, action: args.action, status: "FAILED" as const,
                message: `Alpaca rejected add: ${msg}`,
                tickers: [{ ticker, tag: "Rejected", summary: msg, actionIcon: "failed" }],
              },
              sources: [],
            };
          }
          console.error(
            `CRITICAL-SYNC-UNCERTAIN [manage_position:add_to_position] ${ticker} (idem=${idempotencyKey.slice(0, 8)}): ${msg}. Reconcile will recover.`,
          );
          await prisma.order.update({
            where: { id: order.id },
            data: { alpacaSubmittedAt: placedAt },
          });
          return {
            summary: `Add pending: ${ticker} (status uncertain)`,
            data: {
              success: true, ticker, action: args.action, status: "ADDED" as const,
              addedQty: approxQty,
              newTotalQty: position.quantity + approxQty,
              fillPrice: position.avgCost,
              newAvgCost: position.avgCost,
              message: `Add submitted but status uncertain (${msg}). Reconcile cron will resolve.`,
              tickers: [{ ticker, tag: "Pending", summary: "Awaiting reconcile", actionIcon: "hold" }],
            },
            sources: [],
          };
        }

        // 3. Poll up to 5s for fill.
        let fillPrice: number | null = null;
        let fillQty: number | null = null;
        const deadline = Date.now() + 5_000;
        while (Date.now() < deadline && alpacaOrderId) {
          const polled = await getOrder(alpacaOrderId, creds);
          if (polled.status === "filled" && polled.filled_avg_price && polled.filled_qty) {
            fillPrice = parseFloat(polled.filled_avg_price);
            fillQty = parseFloat(polled.filled_qty);
            break;
          }
          if (["cancelled", "expired", "rejected"].includes(polled.status)) {
            await prisma.order.update({
              where: { id: order.id },
              data: { status: "CANCELLED", alpacaConfirmedAt: new Date() },
            });
            return {
              summary: `Add ${polled.status}: ${ticker}`,
              data: {
                success: false, ticker, action: args.action, status: "FAILED" as const,
                message: `Alpaca add ${polled.status}`,
                tickers: [{ ticker, tag: polled.status, summary: `Alpaca ${polled.status}`, actionIcon: "failed" }],
              },
              sources: [],
            };
          }
          await new Promise((r) => setTimeout(r, 1_000));
        }

        // 4a. Still pending — Position unchanged; reconcile will pick it up.
        if (fillPrice == null || fillQty == null) {
          return {
            summary: `Add pending: ${ticker} (awaiting fill)`,
            data: {
              success: true, ticker, action: args.action, status: "ADDED" as const,
              addedQty: approxQty,
              newTotalQty: position.quantity + approxQty,
              fillPrice: position.avgCost,
              newAvgCost: position.avgCost,
              message: `Add submitted ($${notional} of ${ticker}) — awaiting Alpaca fill.`,
              tickers: [{ ticker, tag: "Pending", summary: `$${notional} awaiting fill`, actionIcon: "hold" }],
            },
            sources: [],
          };
        }

        // 4b. Filled — update Position with real fill price/qty.
        const newTotalQty = position.quantity + fillQty;
        const newAvgCost = ((position.avgCost * position.quantity) + (fillPrice * fillQty)) / newTotalQty;

        await prisma.$transaction(async (tx) => {
          await tx.position.update({
            where: { id: position.id },
            data: { quantity: newTotalQty, avgCost: newAvgCost },
          });

          await tx.order.update({
            where: { id: order.id },
            data: {
              status: "FILLED",
              quantity: fillQty!,
              filledPrice: fillPrice!,
              filledQty: fillQty!,
              filledAt: new Date(),
            },
          });

          await tx.positionEvent.create({
            data: {
              positionId: position.id,
              eventType: "ADDED",
              description: `Added ${fillQty} shares at $${fillPrice!.toFixed(2)}. New position: ${newTotalQty} shares @ avg $${newAvgCost.toFixed(2)}.`,
              priceAt: fillPrice!,
            },
          });

          await tx.positionManagementAction.create({
            data: {
              positionId: position.id,
              runId: ctx.runId ?? null,
              actionType: "ADD_TO_POSITION",
              source: "agent",
              prevQty: position.quantity,
              newQty: newTotalQty,
              reason: args.reason ?? "",
              alpacaOrderId,
              fillPrice: fillPrice!,
              fillQty: fillQty!,
            },
          });

          if (ctx.runId) {
            await tx.runEvent.create({
              data: {
                runId: ctx.runId,
                type: "position_modified",
                title: `Added to ${ticker}`,
                message: `Added ${fillQty} shares at $${fillPrice!.toFixed(2)}. Now ${newTotalQty} shares @ avg $${newAvgCost.toFixed(2)}.`,
                payload: { ticker, action: "add_to_position", addedQty: fillQty, newTotalQty, fillPrice, newAvgCost, sizing: addSizing } as object,
              },
            });
          }

          await tx.tradeDecision.create({
            data: {
              runId: ctx.runId,
              analystId,
              userId: ctx.userId,
              accountId: ctx.accountId,
              symbol: ticker,
              decision: "ADD",
              reasoning: args.reason,
              positionId: position.id,
              orderId: order.id,
            },
          });
        });
        // The run after the fill writes the add's triggers (lib/proposals/after-buy.ts).
        await sendBuyFilled(order.id);

        return {
          summary: `Added to ${ticker}: +${fillQty} shares @ $${fillPrice.toFixed(2)}. Now ${newTotalQty} shares.`,
          data: {
            success: true, ticker, action: args.action, status: "ADDED" as const,
            addedQty: fillQty, newTotalQty, fillPrice, newAvgCost,
            sizing: addSizing,
            message: `Added ${fillQty} shares of ${ticker} at $${fillPrice.toFixed(2)}. Position is now ${newTotalQty} shares at avg cost $${newAvgCost.toFixed(2)}.`,
            tickers: [{ ticker, tag: "Added", summary: `+${fillQty} shares @ $${fillPrice.toFixed(2)}. ${newTotalQty} total.`, actionIcon: "buy" }],
          },
          sources: [],
        };
      }

      default:
        return {
          summary: `Unknown action`,
          data: {
            success: false, ticker, action: args.action, status: "FAILED" as const,
            message: `Unknown action: ${args.action}`,
            tickers: [{ ticker, tag: "Failed", summary: "Unknown action", actionIcon: "failed" }],
          },
          sources: [],
        };
    }
  } catch (err) {
    // Refresh portfolio context for the error response
    let portfolioUpdate: { remainingSlots: number; remainingBuyingPower: number; openPositionCount: number } | null = null;
    try {
      const currentOpenCount = await prisma.position.count({ where: { analystId, status: "OPEN" } });
      const postAccount = await getAccount(creds);
      portfolioUpdate = {
        remainingSlots: (ctx.maxOpenPositions ?? 5) - currentOpenCount,
        remainingBuyingPower: parseFloat(postAccount.buying_power),
        openPositionCount: currentOpenCount,
      };
    } catch { /* non-fatal */ }

    const msg = err instanceof Error ? err.message : "The position change failed";
    console.error(`[tool] manage_position FAILED for ${ticker} (${args.action}): ${msg}`);
    return {
      summary: `Position change failed: ${ticker}`,
      data: {
        success: false, ticker, action: args.action, status: "FAILED" as const,
        message: msg,
        ...(portfolioUpdate ? { portfolioUpdate } : {}),
        tickers: [{ ticker, tag: "Failed", summary: msg, actionIcon: "failed" }],
      },
      sources: [],
    };
  }
}
