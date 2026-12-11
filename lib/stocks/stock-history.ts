/**
 * A stock's transactions — every order on it (the owner's design, 2026-11-05;
 * every order, with its label, 2026-12-04): the buy at the open, each add,
 * each trim, each sale, and the proposals, waiting, sent or ended unfilled. A sell's gain is its
 * price against the average cost of the shares at that moment (buys and adds
 * move the average, sells don't), and the stock's total is the sum of its
 * sells plus what the open shares are worth today. Pure: the page or the
 * sheet route hands in the positions and their orders.
 */

import { endedWord, tradeActionOf, tradeSentence, tradeStateOf, type TradeTag } from "@/lib/trade-tag";

/**
 * One order's facts, as every surface hands them in (ISO dates): a row of the
 * Transactions tab and the dialog it opens. Its tag (`fillTag`) is the
 * action and where it stands: a proposal waiting for you, sent and not filled,
 * filled, or ended without trading.
 */
export type FillFacts = {
  id: string;
  positionId: string;
  /** The thesis behind the position, when known: the dialog opens its sheet. */
  thesisId: string | null;
  analyst: { id: string; name: string } | null;
  side: "BUY" | "SELL";
  /** OPEN | ADD | PARTIAL_CLOSE | CLOSE; null on old rows. */
  intent: string | null;
  /** The order's status: FILLED, AWAITING_APPROVAL, PENDING, or how it ended (REJECTED, EXPIRED, WITHDRAWN, CANCELLED). */
  status: string;
  quantity: number;
  /** The fill price; on an order that never filled, the price when it was proposed (null when none was kept). */
  price: number | null;
  /** When it filled, or when it was proposed. */
  at: string;
  /** The reason the fill was proposed, the analyst's words. */
  rationale: string | null;
  /** LONG | SHORT, the position's. */
  direction: string;
  /** A sell's gain against the average cost at that moment (the position's result on an old sale with no fills of its own). */
  result: { dollar: number; pct: number | null } | null;
  /** The close reason, on the closing fill. */
  closeReason: string | null;
};

/** An order row as Prisma hands it back (Decimals already numbers). */
export type FillOrder = {
  id: string;
  side: string;
  intent: string | null;
  status: string;
  quantity: number;
  filledQty: number | null;
  filledPrice: number | null;
  filledAt: Date | null;
  createdAt: Date;
  rationale: string | null;
  closeReason: string | null;
  /** The price when it was proposed. */
  proposedPrice?: number | null;
};

/** A position with its orders, as the route and the stock page load it. */
export type FillPosition = {
  id: string;
  direction: string;
  status: string;
  avgCost: number;
  quantity: number;
  realizedPnl: number | null;
  /** A sold position's percent, of all it bought (soldPct, lib/trading/sale-result.ts). */
  realizedPnlPct: number | null;
  closePrice: number | null;
  closeReason: string | null;
  openedAt: Date;
  closedAt: Date | null;
  analyst: { id: string; name: string } | null;
  thesisId: string | null;
  orders: FillOrder[];
};

/**
 * The orders of these positions, newest first (a cancel order, which only
 * takes another back, is not one). A position from before the
 * order rows were kept (or whose fill never landed as one) still shows: its
 * buy is made from the position's own open, and its sale from its close.
 * An old sell with no intent on a closed position is taken as its close.
 */
export function fillFacts(positions: FillPosition[]): FillFacts[] {
  const out: FillFacts[] = [];
  for (const p of positions) {
    const wholeResult = p.status === "CLOSED" && p.realizedPnl != null ? { dollar: p.realizedPnl, pct: p.realizedPnlPct } : null;
    const base = { positionId: p.id, thesisId: p.thesisId, analyst: p.analyst, direction: p.direction };
    // A move to another analyst trades no shares: Activity says it, and it makes no row here (review of #1246).
    const orders = p.orders
      .filter((o) => o.intent !== "CANCEL" && o.intent !== "MOVE")
      .sort((x, y) => (x.filledAt ?? x.createdAt).getTime() - (y.filledAt ?? y.createdAt).getTime());
    const hasOpen = orders.some((o) => o.status === "FILLED" && o.side === "BUY" && (o.intent === "OPEN" || o.intent == null));
    const hasClose = orders.some((o) => o.status === "FILLED" && o.side === "SELL" && (o.intent === "CLOSE" || o.intent == null));
    // The position's own open and close stand in where the order rows are missing (positions from before they were kept).
    // Only a position that opened has a buy to stand in for: a proposal still waiting (PENDING_APPROVAL) or
    // declined or expired (CANCELLED) never bought a share, so it makes no Bought row (CRWD, 2026-12-04: a
    // declined 16-share buy showed as "Bought 16 shares @ $265.70").
    const opened = p.status === "OPEN" || p.status === "CLOSED";
    const synthOpen: FillOrder | null = !hasOpen && opened
      ? { id: `open-${p.id}`, side: "BUY", intent: "OPEN", status: "FILLED", quantity: p.quantity, filledQty: p.quantity, filledPrice: p.avgCost, filledAt: p.openedAt, createdAt: p.openedAt, rationale: null, closeReason: null }
      : null;
    const synthClose: FillOrder | null = !hasClose && p.status === "CLOSED" && p.closedAt
      ? { id: `close-${p.id}`, side: "SELL", intent: "CLOSE", status: "FILLED", quantity: p.quantity, filledQty: p.quantity, filledPrice: p.closePrice, filledAt: p.closedAt, createdAt: p.closedAt, rationale: null, closeReason: p.closeReason }
      : null;
    const all = [...(synthOpen ? [synthOpen] : []), ...orders, ...(synthClose ? [synthClose] : [])].sort(
      (x, y) => (x.filledAt ?? x.createdAt).getTime() - (y.filledAt ?? y.createdAt).getTime(),
    );
    // Replay: the running average cost of the shares held, moved by buys and adds only.
    let held = 0;
    let avg = 0;
    for (const o of all) {
      const filled = o.status === "FILLED";
      const qty = o.filledQty ?? o.quantity;
      const price = filled ? o.filledPrice : (o.proposedPrice ?? null);
      const sell = o.side === "SELL";
      const closing = filled && sell && p.status === "CLOSED" && (o.intent === "CLOSE" || o.intent == null);
      let result: FillFacts["result"] = null;
      if (filled && sell && price != null) {
        if (o.id === `close-${p.id}` || (held <= 0 && wholeResult)) {
          // No fills of its own to replay against: the position's result is the sale's.
          result = wholeResult;
        } else if (avg > 0) {
          const dollar = (price - avg) * qty * (p.direction === "SHORT" ? -1 : 1);
          result = { dollar, pct: (dollar / (avg * qty)) * 100 };
        }
      }
      out.push({
        ...base,
        id: o.id,
        side: sell ? "SELL" : "BUY",
        intent: o.intent ?? (sell ? (closing ? "CLOSE" : "PARTIAL_CLOSE") : "OPEN"),
        status: o.status,
        quantity: qty,
        price,
        at: (o.filledAt ?? o.createdAt).toISOString(),
        rationale: o.rationale,
        result,
        closeReason: closing ? (o.closeReason ?? p.closeReason) : null,
      });
      if (filled && price != null) {
        if (!sell) {
          avg = held + qty > 0 ? (avg * held + price * qty) / (held + qty) : price;
          held += qty;
        } else {
          held = Math.max(0, held - qty);
        }
      }
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** The stock's total: how many sells, what they realized, and what is still held. */
export function fillSummary(fills: FillFacts[]): { sells: number; realized: number } {
  const sold = fills.filter((f) => f.status === "FILLED" && f.side === "SELL");
  return { sells: sold.length, realized: sold.reduce((sum, f) => sum + (f.result?.dollar ?? 0), 0) };
}

/** The row's badge: the order's action, and where it stands (lib/trade-tag.ts). */
export function fillTag(f: FillFacts): TradeTag {
  const action = tradeActionOf(f.intent, f.side, f.direction) ?? (f.side === "SELL" ? "SELL" : "BUY");
  return { action, state: tradeStateOf(f.status) };
}

/** What the row says after its numbers: how an order that never traded ended, and nothing else (the dot says the rest). */
export function fillNote(f: FillFacts): string | null {
  return tradeStateOf(f.status) === "ended" ? endedWord(f.status) : null;
}

/** The order in the one sentence every surface writes: "Bought 17 shares, $9,027.17 cost"; "Buy 4 shares, $920.40 cost" while it waits; "Buy 16 shares, $4,251.20 cost — declined" once it ended. */
export function fillSentence(f: FillFacts): string {
  return tradeSentence({ ...fillTag(f), quantity: f.quantity, price: f.price, outcome: fillNote(f) });
}
