/**
 * The one sentence for a trade away from the app: its kind and the app's own sentence (`tradeSentence`,
 * lib/trade-tag.ts) with the stock named, and a sale's gain after "for". The email's title, the proposal
 * email's subject and the push all read it, as the Activity feed and the proposal card read the same words:
 *
 *   "[LIVE] Proposal · Buy 7 shares of MA, $4,554.43 cost"
 *   "Proposal · Sell 53 shares of MRVL for +31.5%, $15,161.71"
 *   "Trade · Bought 81 shares of AAON, $6,997.39 cost"
 *
 * If you change the wording here, every trade email and push changes together. Do not rebuild this string at a call site.
 */

import { tradeActionOf, tradeSentence, type TradeAction } from "@/lib/trade-tag";

export type ProposalIntent = "OPEN" | "ADD" | "CLOSE" | "PARTIAL_CLOSE";

export interface TradeHeadlineParts {
  kind: "Proposal" | "Trade";
  action: TradeAction;
  ticker: string;
  qty: number;
  /** The price it trades at (a proposed sale's live exit); without it the sentence has no dollars. */
  price?: number | null;
  /** A sale's gain on the position, percent, signed. */
  pnlPct?: number | null;
}

export function tradeHeadline(p: TradeHeadlineParts): string {
  const sentence = tradeSentence({
    action: p.action,
    state: p.kind === "Proposal" ? "proposed" : "filled",
    quantity: p.qty,
    price: p.price ?? null,
    ticker: p.ticker,
  });
  // A sale says what it sells for; its gain goes first: "for +31.5%, $15,161.71".
  const pct = p.pnlPct != null ? `${p.pnlPct >= 0 ? "+" : "-"}${Math.abs(p.pnlPct).toFixed(1)}%` : null;
  const said = pct && sentence.includes(" for $") ? sentence.replace(" for $", ` for ${pct}, $`) : sentence;
  return `${p.kind} · ${said}`;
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
