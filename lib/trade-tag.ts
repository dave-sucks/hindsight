/**
 * A trade as every list names it (the owner, 2026-12-04): always its action,
 * and where it stands as the badge's look, never as other words in the
 * badge. One place, so the Transactions tab, the home and Runs Activity and a
 * stock's Activity tab name a trade alike; `TradeBadge`
 * (components/domain/trade-badge.tsx) draws it.
 *
 *   proposed  a proposal: dashed, amber while it waits for you, gray once answered
 *   placed    approved and sent, not filled yet: solid, amber
 *   filled    it traded: solid, green for a buy or an add, gray for a trim or a sale
 *   ended     declined, expired, withdrawn or cancelled, so it never traded: dashed, faint
 *   blocked   a rule refused it, or its run failed: dashed, red
 *
 * The border says whether an order went to the broker (solid) or not
 * (dashed); the dot says whether it still waits (amber).
 */

export type TradeAction = "BUY" | "ADD" | "TRIM" | "SELL" | "SHORT" | "COVER";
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
  }
  const s = String(side ?? "").toUpperCase();
  if (s === "BUY") return short ? "COVER" : "BUY";
  if (s === "SELL") return short ? "SHORT" : "SELL";
  return null;
}

/** Where an order stands, by its status: anything not waiting, sent or filled has ended. */
export function tradeStateOf(status: unknown): TradeState {
  if (status === "AWAITING_APPROVAL") return "proposed";
  if (status === "PENDING") return "placed";
  if (status === "FILLED") return "filled";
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
