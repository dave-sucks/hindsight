/**
 * proposal-pending email — sent when an agent stages an
 * Order(AWAITING_APPROVAL) and the Account has the matching
 * `requireApprovalFor{Buys,Sells}` toggle on. V1 is informational only
 * ("PEAD wants to buy 100 SMTC; review in app"); a future iteration can
 * add one-click magic-link approve/reject from the email itself, but
 * that needs signed tokens we don't have yet.
 *
 * Renders the unified trade-card primitive. CLOSE / PARTIAL_CLOSE intents
 * map to SELL; OPEN / ADD map to BUY. The yellow "Proposed" badge in the
 * header and the "Est." prefixes on prices are driven by `tense: PROPOSAL`.
 *
 * See docs/plans/TRADE_AS_PROPOSAL.md §6.5.
 */

import { prisma } from "@/lib/prisma";
import { asFiredLine, type FiredLine } from "@/lib/proposals/staged";
import { sendEmail } from "@/lib/email";
import { getEmailRecipients } from "@/lib/emails/recipients";
import { proposalHeadline } from "@/lib/emails/proposal-headline";
import { getLiveExitPrice } from "@/lib/proposals/exit-quote";
import {
  escapeHtml,
  renderTradeCard,
  tradeDetailUrl,
  tradesIndexUrl,
} from "./trade-card";
import { moveOf, moveWords } from "@/lib/proposals/move-card";
import { termsOf, termsWords } from "@/lib/trading/order-terms";

export interface ProposalPendingData {
  analystName: string;
  ticker: string;
  tickerName?: string | null;
  direction: "LONG" | "SHORT";
  intent: "OPEN" | "ADD" | "CLOSE" | "PARTIAL_CLOSE";
  qty: number;
  estimatedPrice: number;
  estimatedCost: number;
  /** For CLOSE / PARTIAL_CLOSE proposals — the original entry price; lets the card show entry → est. exit. */
  entryPrice?: number | null;
  /** Optional current live quote — useful when the proposal sits while the market moves. */
  currentPrice?: number | null;
  /**
   * Close proposals only: did we resolve a live exit quote? When false (quote
   * lookup failed / returned 0) the card renders Est. exit "—" and suppresses
   * P&L instead of showing a false $0 / +0.0% — the avgCost-as-exit bug.
   * Defaults to true.
   */
  exitPriceKnown?: boolean;
  /** Proposed stop on OPEN / ADD. */
  stopLoss?: number | null;
  /** The close the card waits until (lib/proposals/card-life.ts); null on a card staged before Dec 5, 2026. */
  expiresAt: Date | null;
  /** A trigger's card: the line it fired on, priced then. */
  firedLine?: FiredLine | null;
  /** The order it sends: "Limit $236.40, Day". */
  orderWords?: string | null;
  rationale: string | null;
  environment: "PAPER" | "LIVE";
  /** Position id — drives the CTA deep link. */
  positionId?: string | null;
  openedAt?: Date | null;
}

export function proposalPendingHtml(d: ProposalPendingData): string {
  const isClose = d.intent === "CLOSE" || d.intent === "PARTIAL_CLOSE";
  // Defaults true; only a failed live-quote lookup sets it false.
  const exitKnown = d.exitPriceKnown !== false;

  // For sells the proposal's "exit price" is the estimated fill (a live quote);
  // entry comes from the existing position. For buys the estimated entry IS the
  // price. When the exit quote is unknown, leave exit undefined → the card shows
  // "—" and suppresses P&L rather than rendering a false $0.
  const entryPrice = isClose ? d.entryPrice ?? d.estimatedPrice : d.estimatedPrice;
  const exitPrice = isClose && exitKnown ? d.estimatedPrice : undefined;

  const realizedPnl =
    isClose && exitKnown && d.entryPrice != null
      ? (d.estimatedPrice - d.entryPrice) * d.qty * (d.direction === "LONG" ? 1 : -1)
      : null;
  const realizedPnlPct =
    isClose && exitKnown && d.entryPrice != null && d.entryPrice > 0
      ? ((d.estimatedPrice - d.entryPrice) / d.entryPrice) * 100 *
        (d.direction === "LONG" ? 1 : -1)
      : null;

  return renderTradeCard({
    analystName: d.analystName,
    action: isClose ? "SELL" : "BUY",
    tense: "PROPOSAL",
    direction: d.direction,
    environment: d.environment,
    ticker: d.ticker,
    tickerName: d.tickerName ?? null,
    qty: d.qty,
    entryPrice,
    exitPrice,
    currentPrice: d.currentPrice ?? d.estimatedPrice,
    stopLoss: d.stopLoss ?? null,
    marketValue: d.estimatedCost,
    realizedPnl,
    realizedPnlPct,
    openedAt: d.openedAt ?? null,
    closedAt: isClose ? new Date() : null,
    reasoning: d.rationale,
    expiresAt: d.expiresAt,
    firedLine: d.firedLine ?? null,
    orderWords: d.orderWords ?? null,
    hindsightUrl: d.positionId ? tradeDetailUrl(d.positionId) : tradesIndexUrl(),
  });
}

/**
 * Fire-and-forget — sends the proposal-pending email to every account
 * member subscribed to TRADE_PROPOSALS (all members by default; per-member
 * opt-out on /settings/team). Resolves the Order + Position + analyst
 * details, composes the subject and HTML, calls sendEmail per recipient.
 * Never throws — failures are logged.
 */
export async function sendProposalPendingEmail(orderId: string): Promise<void> {
  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        position: {
          select: {
            id: true,
            accountId: true,
            userId: true,
            analystId: true,
            environment: true,
            direction: true,
            symbol: true,
            avgCost: true,
            openedAt: true,
          },
        },
      },
    });
    if (!order || order.status !== "AWAITING_APPROVAL") return;

    const analyst = await prisma.agentConfig.findUnique({
      where: { id: order.position.analystId },
      select: { name: true, emailAlerts: true },
    });
    if (analyst?.emailAlerts === false) return;

    // Every account member subscribed to TRADE_PROPOSALS gets the email
    // (default: all members). Falls back to the position's userId only
    // when the account has no membership rows at all.
    const recipients = await getEmailRecipients(
      order.position.accountId,
      "TRADE_PROPOSALS",
      { fallbackUserId: order.position.userId },
    );
    if (recipients.length === 0) return;

    // A move to another analyst has no price: its email says the move and its reason (lib/proposals/move.ts).
    const move = order.intent === "MOVE" ? moveOf(order.move) : null;
    if (move) {
      const words = moveWords(move, order.symbol);
      const prefix = order.position.environment === "LIVE" ? "[LIVE] " : "";
      const html = [
        `<p>${escapeHtml(words)}${move.fromAnalyst ? ` (from ${escapeHtml(move.fromAnalyst)})` : ""}?</p>`,
        order.rationale ? `<p>${escapeHtml(order.rationale)}</p>` : "",
        "<p>Approved, the new analyst's rules and sizing apply, its triggers stay as they are, and its research agent files it under one of its playbooks.</p>",
        `<p><a href="${tradeDetailUrl(order.position.id)}">Approve or reject in the app</a></p>`,
      ].join("");
      await Promise.all(recipients.map((to) => sendEmail({ to, subject: `${prefix}${words}?`, html })));
      return;
    }
    const intent = (order.intent ?? "OPEN") as ProposalPendingData["intent"];
    const direction = order.position.direction as "LONG" | "SHORT";
    const environment = order.position.environment as "PAPER" | "LIVE";
    const isClose = intent === "CLOSE" || intent === "PARTIAL_CLOSE";

    // For CLOSE/PARTIAL_CLOSE the proposal price is the EXIT — the live price
    // at send time — NOT the position's entry (avgCost). Feeding avgCost made
    // the email render exit == entry → "Est. P&L +$0.00" on every sell
    // (2026-06-09). Buys are unaffected: for OPEN/ADD the position's avgCost
    // IS the proposed entry.
    //
    // BUG FIX (2026-07-13): the exit quote came from Finnhub /quote.c, which
    // returns the PRIOR CLOSE in the minutes after market open — the XENE
    // close email showed exit $68.92 (yesterday's close) / +29.2% while XENE
    // was live ~$66.14, a price never hit that day. Source is now Alpaca's
    // real-time last trade (getLiveExitPrice). On null (no live trade) we keep
    // the exitPriceKnown=false path → card shows "—" + no P&L, never a stale
    // or false number. In-app views are untouched; they stay live per render.
    const liveExit = isClose ? await getLiveExitPrice(order.symbol) : null;
    const estimatedPrice = isClose
      ? liveExit ?? order.position.avgCost
      : order.position.avgCost;

    // Subject mirrors the push body and the card headline — one canonical
    // sentence, built by proposalHeadline. Closes carry signed P&L when the
    // live exit quote resolved; opens/adds carry estimated cost.
    const pnlKnown = isClose && liveExit != null && order.position.avgCost > 0;
    const dirSign = direction === "LONG" ? 1 : -1;
    const subject = proposalHeadline({
      intent,
      direction,
      environment,
      ticker: order.symbol,
      qty: order.quantity,
      pnlPct: pnlKnown
        ? ((liveExit - order.position.avgCost) / order.position.avgCost) * 100 * dirSign
        : null,
      pnlUsd: pnlKnown
        ? (liveExit - order.position.avgCost) * order.quantity * dirSign
        : null,
      estimatedCost: isClose ? null : order.quantity * estimatedPrice,
    });

    const html = proposalPendingHtml({
      // Branded, not the analyst — see proposal-headline.ts. The analyst
      // is still fetched above for the emailAlerts gate.
      analystName: "Hindsight",
      ticker: order.symbol,
      direction,
      intent,
      qty: order.quantity,
      estimatedPrice,
      estimatedCost: order.quantity * estimatedPrice,
      entryPrice: order.position.avgCost,
      currentPrice: isClose ? liveExit : order.position.avgCost,
      exitPriceKnown: isClose ? liveExit != null : true,
      openedAt: order.position.openedAt ?? null,
      expiresAt: order.expiresAt,
      firedLine: asFiredLine(order.firedLine),
      orderWords: termsWords(termsOf(order)),
      rationale: order.rationale,
      environment,
      positionId: order.position.id,
    });

    await Promise.all(
      recipients.map((to) => sendEmail({ to, subject, html })),
    );
  } catch (err) {
    console.warn(
      "[proposal-pending-email] send failed:",
      err instanceof Error ? err.message : err,
    );
  }
}

