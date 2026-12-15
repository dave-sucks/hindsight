/**
 * The one title for a trade away from the app, in one shape: its kind, the verb, the shares of the stock and their
 * value, and on a sale its gain. The email's title, the proposal email's subject and the push all read it:
 *
 *   "[LIVE] Proposal · Buy 7 shares of MA, $4,554.43 value"
 *   "Proposal · Sell 53 shares of MRVL, $15,161.71 value, +31.5%"
 *   "Trade · Bought 10 shares of NVDA, $8,754.00 value"
 *   "Trade · Sold 25 shares of AAPL, $4,830.25 value, +8.4%"
 *
 * The verbs are the app's (`TRADE_ACTION_WORD`, `TRADE_DONE_WORD`, lib/trade-tag.ts). If you change the wording
 * here, every trade email and push changes together. Do not rebuild this string at a call site.
 */

import { TRADE_ACTION_WORD, TRADE_DONE_WORD, tradeActionOf, type TradeAction } from "@/lib/trade-tag";
import { formatCurrency } from "@/lib/format";

export type ProposalIntent = "OPEN" | "ADD" | "CLOSE" | "PARTIAL_CLOSE";

export interface TradeHeadlineParts {
  kind: "Proposal" | "Trade";
  action: TradeAction;
  ticker: string;
  qty: number;
  /** The price it trades at (a proposed sale's live exit); without it the title has no value. */
  price?: number | null;
  /** A sale's gain on the position, percent, signed. */
  pnlPct?: number | null;
}

export function tradeHeadline(p: TradeHeadlineParts): string {
  const verb = (p.kind === "Trade" ? TRADE_DONE_WORD : TRADE_ACTION_WORD)[p.action];
  const shares = `${p.qty.toLocaleString()} ${p.qty === 1 ? "share" : "shares"}`;
  const value = p.price != null ? `, ${formatCurrency(p.qty * p.price)} value` : "";
  const gain = p.pnlPct != null ? `, ${p.pnlPct >= 0 ? "+" : "-"}${Math.abs(p.pnlPct).toFixed(1)}%` : "";
  return `${p.kind} · ${verb} ${shares} of ${p.ticker}${value}${gain}`;
}

export interface ProposalHeadlineParts {
  intent: ProposalIntent;
  direction: "LONG" | "SHORT";
  environment: "PAPER" | "LIVE";
  ticker: string;
  qty: number;
  price?: number | null;
  pnlPct?: number | null;
  /** Subject lines want "[LIVE] "; push bodies carry LIVE in the title. */
  includeLivePrefix?: boolean;
}

export function proposalHeadline(p: ProposalHeadlineParts): string {
  const prefix = p.includeLivePrefix !== false && p.environment === "LIVE" ? "[LIVE] " : "";
  const action = tradeActionOf(p.intent, null, p.direction) ?? "BUY";
  return `${prefix}${tradeHeadline({ kind: "Proposal", action, ticker: p.ticker, qty: p.qty, price: p.price, pnlPct: p.pnlPct })}`;
}
