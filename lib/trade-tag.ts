/**
 * A trade as every list names it (the owner, 2026-12-04): always its action,
 * in one plain pill, and where it stands as the pill's dot and the words
 * after it, never as other words in the pill. One place, so the Transactions
 * tab, the home and Runs Activity and a stock's Activity tab name a trade
 * alike; `TradeBadge` (components/domain/trade-badge.tsx) draws it.
 *
 *   proposed  a proposal: an amber dot while it waits for you, gray once answered
 *   placed    approved and sent, not filled yet: an amber dot (it waits to fill)
 *   filled    it traded: a green dot on a buy or an add, gray on a trim or a sale
 *   ended     declined, expired, withdrawn or cancelled, so it never traded: gray
 *   blocked   a rule refused it, or its run failed: a red dot
 *
 * A move to another analyst (g-who-moves) is not a trade, but it is a
 * proposal you answer, so it is named the same way: "Move".
 */

export type TradeAction = "BUY" | "ADD" | "TRIM" | "SELL" | "SHORT" | "COVER" | "MOVE";
export type TradeState = "proposed" | "placed" | "filled" | "ended" | "blocked";

export interface TradeTag {
  action: TradeAction;
  state: TradeState;
  /** A proposal still waiting for your answer. */
  waiting?: boolean;
}

export const TRADE_ACTION_WORD: Record<TradeAction, string> = {
  BUY: "Buy",
  ADD: "Add",
  TRIM: "Trim",
  SELL: "Sell",
  SHORT: "Short",
  COVER: "Cover",
  MOVE: "Move",
};

/** The action an order is, by its intent and its position's direction; an old order with no intent, by its side. */
export function tradeActionOf(intent: unknown, side: unknown, direction?: string | null): TradeAction | null {
  const short = direction === "SHORT";
  switch (intent) {
    case "OPEN":
      return short ? "SHORT" : "BUY";
    case "ADD":
      return "ADD";
    case "PARTIAL_CLOSE":
      return "TRIM";
    case "CLOSE":
      return short ? "COVER" : "SELL";
    case "MOVE":
      return "MOVE";
  }
  const s = String(side ?? "").toUpperCase();
  if (s === "BUY") return short ? "COVER" : "BUY";
  if (s === "SELL") return short ? "SHORT" : "SELL";
  return null;
}

/** Where an order stands, by its status: anything not waiting, sent or done has ended (an approved move is done: APPROVED). */
export function tradeStateOf(status: unknown): TradeState {
  if (status === "AWAITING_APPROVAL") return "proposed";
  if (status === "PENDING") return "placed";
  if (status === "FILLED" || status === "APPROVED") return "filled";
  return "ended";
}

/** How an order that never traded ended, in one word; null for any other. */
export function endedWord(status: unknown): string | null {
  switch (status) {
    case "REJECTED":
      return "declined";
    case "EXPIRED":
      return "expired";
    case "WITHDRAWN":
      return "withdrawn";
    case "CANCELLED":
      return "cancelled";
    default:
      return null;
  }
}
