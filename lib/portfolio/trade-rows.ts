import { prisma } from "@/lib/prisma";
import { getLatestPricesWithMeta, type PriceLookup } from "@/lib/alpaca";
import { loadHoldingFloors } from "@/lib/trading/holding-floor";
import { thesisOfPositions } from "@/lib/trading/position-thesis";
import { asFiredLine } from "@/lib/proposals/staged";
import { moveOf } from "@/lib/proposals/move-card";
import { resolveAlpacaCredentials, type AlpacaEnvironment } from "@/lib/actions/api-keys.actions";
import type { MockTrade, TradeStatus } from "@/lib/mock-data/trades";
import { pickProposalOrder } from "@/lib/trade-status";
import { isWaiting } from "@/lib/proposals/position-lock";
import { termsOf, termsWords } from "@/lib/trading/order-terms";
import { positionCosts, soldPct } from "@/lib/trading/sale-result";

/**
 * The trade rows: what we hold (with any proposal riding on it), the buys
 * waiting for approval, and what we sold. The Dashboard and the Trades page
 * both draw them from here.
 */

/** Each row with the thesis its orders name (the one link), or none. */
async function withThesis<P extends { id: string }>(rows: P[]): Promise<Array<P & { thesisId: string | null }>> {
  const thesisOf = await thesisOfPositions(rows.map((p) => p.id)).catch(() => new Map<string, string>());
  return rows.map((p) => ({ ...p, thesisId: thesisOf.get(p.id) ?? null }));
}

/** Held positions and buys waiting for approval, newest first. */
export async function findOpenPositions(accountId: string, environment: AlpacaEnvironment) {
  return withThesis(await prisma.position.findMany({
    // Trade-as-Proposal — include PENDING_APPROVAL positions so buy
    // proposals can render with their inline [Approve][Reject] buttons.
    // They're split into a separate `pendingTrades` bucket downstream so a
    // proposal never reads as a holding (see the partition below). CLOSED
    // positions stay filtered (they live on the Closed tab); CANCELLED is
    // the terminal state for rejected/expired proposals and doesn't belong here.
    where: {
      accountId,
      status: { in: ["OPEN", "PENDING_APPROVAL"] },
      environment,
    },
    include: {
      analyst: { select: { name: true } },
      // Pull recent orders — first the most-recent NON-awaiting order
      // (drives existing fill-state UI), then any AWAITING_APPROVAL
      // (drives the proposal [Approve][Reject] state). Fetching both
      // in one include via take=5 + status-agnostic ordering, mapped
      // below. The take is generous because a position can have multiple
      // historical orders (open + closes + adds); we just need to find
      // the latest fill state and any pending proposal.
      // A move to another analyst (side MOVE) is a proposal too: the Proposals list shows it.
      orders: {
        where: { side: { in: ["BUY", "SELL", "MOVE"] } },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          side: true,
          status: true,
          filledAt: true,
          filledPrice: true,
          createdAt: true,
          alpacaOrderId: true,
          quantity: true,
          intent: true,
          expiresAt: true,
          proposedPrice: true,
          firedLine: true,
          orderType: true,
          limitPrice: true,
          stopPrice: true,
          timeInForce: true,
          floor: true,
          move: true,
        },
      },
    },
    orderBy: { openedAt: "desc" },
  }).catch(() => [] as never[]));
}
export type OpenPosition = Awaited<ReturnType<typeof findOpenPositions>>[number];

/** The 50 most recent sales, each with its percent of all it bought (soldPct). */
export async function findClosedPositions(accountId: string, environment: AlpacaEnvironment) {
  const rows = await withThesis(await prisma.position.findMany({
    // Sold positions only. CANCELLED is a buy that never filled (a declined,
    // expired or withdrawn proposal): no shares were ever owned, so it is no trade.
    where: { accountId, status: "CLOSED", environment },
    include: {
      analyst: { select: { name: true } },
    },
    orderBy: { closedAt: "desc" },
    take: 50,
  }).catch(() => [] as never[]));
  const paid = await positionCosts(prisma, rows.map((p) => p.id)).catch(() => new Map<string, number>());
  return rows.map((p) => ({ ...p, realizedPnlPct: soldPct(p, paid.get(p.id)) }));
}
export type ClosedPosition = Awaited<ReturnType<typeof findClosedPositions>>[number];

// A sold position's display key, from its real `outcome`: win, loss or
// breakeven — the trivial outcome → display-key map that TradeRow's dot needs.
const closedTradeStatus = (outcome: string | null): TradeStatus => {
  if (outcome === "WIN") return "CLOSED_WIN";
  if (outcome === "LOSS") return "CLOSED_LOSS";
  return "CLOSED_EXPIRED";
};

function calcPnl(
  direction: string,
  entryPrice: number,
  currentPrice: number,
  shares: number
): { dollars: number; pct: number } {
  const dollars =
    direction === "LONG"
      ? (currentPrice - entryPrice) * shares
      : (entryPrice - currentPrice) * shares;
  const pct =
    direction === "LONG"
      ? ((currentPrice - entryPrice) / entryPrice) * 100
      : ((entryPrice - currentPrice) / entryPrice) * 100;
  return { dollars, pct };
}

/** The rows, at the prices given; each holding's floor is its own trigger (`holdingFloors`). */
export function toTradeRows(
  open: OpenPosition[],
  closed: ClosedPosition[],
  priceLookup: PriceLookup,
  holdingFloors: Map<string, number | null>,
): { openTrades: MockTrade[]; pendingTrades: MockTrade[]; closedTrades: MockTrade[] } {
  const priceMap = priceLookup.prices;
  const effectiveOpenPositions = open;
  // A buy waiting for you shows the floor its order names.
  const floorOf = (p: (typeof effectiveOpenPositions)[number]): number | null =>
    p.status === "OPEN"
      ? (holdingFloors.get(p.id) ?? null)
      : ((p.orders ?? []).find((o) => o.intent === "OPEN")?.floor ?? null);

  // ── 4. Map open positions → MockTrade shape ────────────────────────────────
  // Held positions (status OPEN) and not-yet-approved buy proposals (status
  // PENDING_APPROVAL) come from the same query above (one round trip), but the
  // homepage must show them as two distinct things — a proposal is NOT a
  // holding. Build the view-model with one mapper, then partition by
  // Position.status: `openTrades` (held) feeds the "Open" count + every
  // P&L / value calc; `pendingTrades` (proposals) renders in its own "Pending
  // approval" group and never touches position-value totals (it was never sent
  // to Alpaca).
  const toOpenMockTrade = (p: (typeof effectiveOpenPositions)[number]): MockTrade => {
    const livePrice = priceMap[p.symbol];
    const priceSource = priceLookup.sources[p.symbol] ?? "missing";
    const currentPrice = livePrice ?? p.avgCost;
    const { dollars, pct } = calcPnl(p.direction, p.avgCost, currentPrice, p.quantity);

    // Pick the latest non-awaiting order for fill-state UI, and separately
    // the awaiting-approval order for the proposal state. Each position can
    // have multiple historical orders so we scan rather than indexing [0].
    // See docs/plans/TRADE_AS_PROPOSAL.md §6.
    const orders = p.orders ?? [];
    // The order this row describes: an unapproved proposal, or (once approved)
    // the same order sitting at Alpaca waiting to fill.
    const rowOrder = pickProposalOrder(orders);
    // A move trades nothing, so it is never the order a row's fill state describes.
    const fillOrder = orders.find((o) => o.status !== "AWAITING_APPROVAL" && o.side !== "MOVE");

    // Derive the display status from Position.status + latest Order.status.
    // Position stays OPEN until its BUY actually fills; the PENDING/REJECTED
    // view-model statuses are UI-only denormalizations.
    // Just the position's own status, with one overlay: a genuinely in-flight
    // buy shows PENDING. A holding (OPEN) stays OPEN even if its last order was
    // a rejected close — reject means you kept the position. A not-yet-filled
    // buy proposal (PENDING_APPROVAL) reads PENDING, not blue. REJECTED / other
    // terminal orders are audit history, never a standing status (that was the
    // "Rejected" badge that used to stick to live holdings forever).
    let displayStatus: TradeStatus = p.status === "OPEN" ? "OPEN" : "PENDING";
    if (fillOrder?.status === "PENDING") displayStatus = "PENDING";

    // Trade-as-Proposal — surface the awaiting-approval order so TradeRow
    // renders its pending state (amber dot + Buy/Sell verb). Approve/reject
    // happens in the thesis sheet the row opens, not in the row. Once approved
    // the same object rides along with `executing` set, so the row holds its
    // place and reads "Executing" until the fill lands instead of vanishing.
    const pendingProposal = rowOrder
      ? {
          orderId: rowOrder.order.id,
          intent: (rowOrder.order.intent ?? "OPEN") as
            | "OPEN"
            | "ADD"
            | "CLOSE"
            | "PARTIAL_CLOSE"
            | "MOVE",
          // Order quantity, NOT p.quantity. A trim proposes moving a slice of
          // the holding; the row was showing the whole position (52 shares /
          // $15,992 for a 13-share $4k SNOW trim). `shares` below deliberately
          // stays the position size — it feeds value + P&L for the held row.
          quantity: rowOrder.order.quantity ?? p.quantity,
          expiresAt: rowOrder.order.expiresAt?.toISOString(),
          proposedAt: rowOrder.order.createdAt.toISOString(),
          proposedPrice: rowOrder.order.proposedPrice ?? null,
          firedLine: asFiredLine(rowOrder.order.firedLine),
          orderWords: termsWords(termsOf(rowOrder.order)),
          executing: rowOrder.executing,
          moveTo: moveOf(rowOrder.order.move)?.toAnalyst ?? null,
        }
      : undefined;

    return {
      id: p.id,
      ticker: p.symbol,
      direction: p.direction as "LONG" | "SHORT",
      entryPrice: p.avgCost,
      currentPrice,
      stopPrice: floorOf(p),
      status: displayStatus,
      pnl: livePrice !== undefined ? dollars : 0,
      pnlPct: livePrice !== undefined ? pct : 0,
      openedAt: p.openedAt.toISOString(),
      closedAt: undefined,
      thesis: "",
      shares: p.quantity,
      analystName: p.analyst?.name ?? undefined,
      analystId: p.analystId ?? undefined,
      placedAt: fillOrder?.createdAt?.toISOString(),
      filledAt: fillOrder?.filledAt?.toISOString(),
      orderStatus: fillOrder?.status,
      alpacaOrderId: fillOrder?.alpacaOrderId ?? undefined,
      priceSource,
      priceAsOf: priceLookup.asOf[p.symbol],
      priceUpdatedAt: livePrice !== undefined ? priceLookup.fetchedAt : undefined,
      pendingProposal,
      thesisId: p.thesisId ?? undefined,
    };
  };

  const heldPositions = effectiveOpenPositions.filter((p) => p.status === "OPEN");
  const openTrades: MockTrade[] = heldPositions.map(toOpenMockTrade);

  // Pending review = anything awaiting the user's approval, NOT just brand-new
  // buy proposals. A new buy is a Position in PENDING_APPROVAL; but a proposed
  // exit/trim/add on an already-held name is an OPEN position carrying an
  // AWAITING_APPROVAL order (intent CLOSE / PARTIAL_CLOSE / ADD). Both need the
  // same top-right review surface — keying only on PENDING_APPROVAL silently
  // dropped every exit/trim proposal, so those reviews surfaced only in the
  // buried Activity feed and were easy to miss. A held name awaiting an exit
  // still counts as held for P&L (it stays in `openTrades` above); this list is
  // purely the "needs your decision" surface, so it's fine for it to appear in
  // both places.
  // An approved order stays in this list until it fills (Order.status PENDING).
  // It no longer needs a decision, but it's the same row the decision was made
  // on, and dropping it the instant you approved read as the app losing the
  // trade (PRAX, 2026-08-31). It shows "Executing" here and leaves on the fill.
  const pendingProposalPositions = effectiveOpenPositions.filter((p) =>
    p.status === "PENDING_APPROVAL" ||
    (p.orders ?? []).some(
      (o) => isWaiting(o, new Date()) || o.status === "PENDING",
    ),
  );
  const pendingTrades: MockTrade[] = pendingProposalPositions.map(toOpenMockTrade);

  // ── 5. Map closed positions → MockTrade shape ──────────────────────────────
  const closedTrades: MockTrade[] = closed.map((p) => {
    const closePrice = p.closePrice ?? p.avgCost;
    const realizedPnl = p.realizedPnl ?? 0;
    return {
      id: p.id,
      ticker: p.symbol,
      direction: p.direction as "LONG" | "SHORT",
      entryPrice: p.avgCost,
      currentPrice: closePrice,
      // A sold trade's floor: the one it was bought with (its triggers retired with the sale).
      stopPrice: p.initialStop ?? null,
      status: closedTradeStatus(p.outcome),
      pnl: realizedPnl,
      pnlPct: p.realizedPnlPct ?? 0,
      openedAt: p.openedAt.toISOString(),
      closedAt: p.closedAt?.toISOString(),
      thesis: "",
      shares: p.quantity,
      analystName: p.analyst?.name ?? undefined,
      analystId: p.analystId ?? undefined,
      thesisId: p.thesisId ?? undefined,
    };
  });

  return { openTrades, pendingTrades, closedTrades };
}

/**
 * The rows alone, for the Trades page: the two position reads, then today's
 * price for what's open, then each holding's floor. None of the Dashboard's
 * account, history or activity reads.
 */
export async function loadTradeRows(accountId: string, userId: string, environment: AlpacaEnvironment) {
  const [creds, open, closed] = await Promise.all([
    resolveAlpacaCredentials(userId, environment).catch(() => null),
    findOpenPositions(accountId, environment),
    findClosedPositions(accountId, environment),
  ]);
  const tickers = [...new Set(open.map((p) => p.symbol))];
  const empty: PriceLookup = { prices: {}, sources: {}, asOf: {}, fetchedAt: new Date().toISOString() };
  const priceLookup = tickers.length > 0
    ? await getLatestPricesWithMeta(tickers, creds ?? undefined).catch((err) => {
        console.error(`[trade-rows] prices failed — ${err instanceof Error ? err.message : err}. Showing entry prices.`);
        return empty;
      })
    : empty;
  const holdingFloors = await loadHoldingFloors(
    accountId,
    open.filter((p) => p.status === "OPEN"),
    priceLookup.prices,
  ).catch(() => new Map<string, number | null>());
  return toTradeRows(open, closed, priceLookup, holdingFloors);
}
