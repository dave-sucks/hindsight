/**
 * proposalHeadline — THE one sentence describing a pending trade proposal: the app's own label and sentence
 * (`tradeLabel`'s kind, `tradeSentence`, lib/trade-tag.ts) with the stock named, so the email subject, the push and
 * the email's title read as the Activity feed and the proposal card do:
 *
 *   "[LIVE] Proposal · Buy 7 shares of MA, $4,554.43 cost"
 *   "Proposal · Sell 33 shares of NVDA for $4,117.25"
 *
 * If you change the wording here, every proposal surface changes together. Do not rebuild this string at a call site.
 */

import { tradeActionOf, tradeSentence } from "@/lib/trade-tag";

export type ProposalIntent = "OPEN" | "ADD" | "CLOSE" | "PARTIAL_CLOSE";

export interface ProposalHeadlineParts {
  intent: ProposalIntent;
  direction: "LONG" | "SHORT";
  environment: "PAPER" | "LIVE";
  ticker: string;
  qty: number;
  /** The price the trade is proposed at (a sale's live exit); without it the sentence has no dollars. */
  price?: number | null;
  /** Subject lines want "[LIVE] "; push bodies carry LIVE in the title. */
  includeLivePrefix?: boolean;
}

export function proposalHeadline(p: ProposalHeadlineParts): string {
  const prefix = p.includeLivePrefix !== false && p.environment === "LIVE" ? "[LIVE] " : "";
  const action = tradeActionOf(p.intent, null, p.direction) ?? "BUY";
  const sentence = tradeSentence({ action, state: "proposed", quantity: p.qty, price: p.price ?? null, ticker: p.ticker });
  return `${prefix}Proposal · ${sentence}`;
}
