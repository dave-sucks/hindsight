/**
 * Position sizing: two dollar settings on the analyst, one helper file.
 *
 *   Trade size        (AgentConfig.tradeSize)        what a new buy spends.
 *   Most in one stock (AgentConfig.maxPositionTotal) the most we hold in one
 *                                                    stock, adds included.
 *
 * The owner's decision (Dec 3, 2026, expert review gap g-sizing-ways): a buy
 * is a dollar amount, never worked out from how much it could lose at its
 * stop. About ten rules used to push the size around and disagreed (PRAX:
 * the loss math said 4 shares, the smallest trade made it 9). Now the agent
 * picks a full or a half buy and says why in its note; an add is half the
 * trade size. Stops decide when we sell; they size nothing.
 *
 * The trade tools (place_trade, add) and the Settings screen both call these
 * helpers, so the number on screen is the number a buy spends.
 */

import type { Setup } from "@/lib/agent/knowledge/setups";

/** The least a save accepts for either setting; under it is refused with the reason, never raised. */
export const MIN_TRADE_SIZE = 100;

/** The reply when no analyst's trade size reaches the tool: no number from code stands in for it. */
export const NO_TRADE_SIZE =
  "No analyst's trade size reaches this trade (the stock has no analyst, or its analyst's settings were not passed): the owner names the dollars in the chat, or the stock goes to an analyst first.";

/** A buy's size, the agent's choice: the analyst's trade size, or half of it. */
export const BUY_SIZES = ["full", "half"] as const;
export type BuySize = (typeof BUY_SIZES)[number];

/** What a full or half buy is, as a share of the trade size. An add is always a half. */
const SHARE_OF_TRADE: Record<BuySize, number> = { full: 1, half: 0.5 };

export interface SizeSettings {
  /** AgentConfig.tradeSize: what a new buy spends. */
  tradeSize?: number | null;
  /** AgentConfig.maxPositionTotal: most in one stock, adds included. */
  maxPositionTotal?: number | null;
}

const positive = (n: number | null | undefined): number | null => (n != null && Number.isFinite(n) && n > 0 ? n : null);
const $ = (n: number) => `$${Math.round(n).toLocaleString()}`;

/** The analyst's trade size, or null when none reaches here. Nothing stands in for it. */
export function tradeSizeOf(s: SizeSettings): number | null {
  return positive(s.tradeSize);
}

/**
 * The most this analyst may hold in one stock, or null when none reaches
 * here. Every analyst has one (the migration of Dec 4, 2026 wrote it where it
 * was 0); with none, code applies no cap of its own.
 */
export function mostInOneStock(s: SizeSettings): number | null {
  return positive(s.maxPositionTotal);
}

export interface BuySizing {
  notional: number;
  shares: number;
  /** True when most in one stock, not the trade size, set the dollars. */
  capped: boolean;
  /** One sentence for the agent: the dollars and where they came from. */
  line: string;
}

/**
 * A new buy: the trade size, or half of it, never over most in one stock.
 * Shares are what the dollars buy at the price (the order itself is sent in
 * dollars).
 */
export function sizeBuy(p: SizeSettings & { size: BuySize; price: number }): BuySizing | { refused: string } {
  const trade = tradeSizeOf(p);
  if (trade == null) return { refused: NO_TRADE_SIZE };
  const wanted = trade * SHARE_OF_TRADE[p.size];
  const most = mostInOneStock(p);
  const capped = most != null && wanted > most;
  const notional = Math.round((capped ? most : wanted) * 100) / 100;
  const shares = p.price > 0 ? Math.max(1, Math.floor(notional / p.price)) : 1;
  const which = p.size === "full" ? "A full buy" : "A half buy";
  const line = capped
    ? `${which} would be ${$(wanted)}; capped at the most this analyst may hold in one stock, ${$(most)}: about ${shares} shares.`
    : p.size === "full"
      ? `A full buy: ${$(notional)}, this analyst's trade size, about ${shares} shares.`
      : `A half buy: ${$(notional)}, half this analyst's ${$(trade)} trade size, about ${shares} shares.`;
  return { notional, shares, capped, line };
}

export type AddSizing = { notional: number; line: string } | { refused: string };

/**
 * An add: half the trade size, trimmed to the room left under most in one
 * stock (the holding valued at today's price). Refused when the room left
 * buys less than one share.
 */
export function sizeAdd(p: SizeSettings & { heldValue: number; price: number }): AddSizing {
  const trade = tradeSizeOf(p);
  if (trade == null) return { refused: NO_TRADE_SIZE };
  const half = trade * SHARE_OF_TRADE.half;
  const most = mostInOneStock(p);
  if (most == null) return { notional: half, line: `Add: ${$(half)}, half this analyst's ${$(trade)} trade size.` };
  const room = Math.max(0, most - p.heldValue);
  if (room < half && room < p.price) {
    return {
      refused: `The holding is worth ${$(p.heldValue)} at today's price, and the most this analyst may hold in one stock is ${$(most)} (the owner's setting): no room for another share. Trim or wait rather than adding beyond it.`,
    };
  }
  if (room < half) {
    const notional = Math.round(room * 100) / 100;
    return {
      notional,
      line: `Add: ${$(notional)}, the room left under the most this analyst may hold in one stock (${$(most)}); half the ${$(trade)} trade size would be ${$(half)}.`,
    };
  }
  return { notional: half, line: `Add: ${$(half)}, half this analyst's ${$(trade)} trade size.` };
}

/** "Sized by you: $12,000, above the analyst's trade size ($10,000)." The owner's own number is honored as given. */
export function sizedByOwnerLine(notional: number, s: SizeSettings): string {
  const trade = tradeSizeOf(s);
  if (trade != null && notional > trade) return `Sized by you: ${$(notional)}, above the analyst's trade size (${$(trade)}).`;
  return `Sized by you: ${$(notional)}.`;
}

export type Regime = "RISK_ON" | "CAUTION" | "RISK_OFF";

/** The stop-when-buying line: the buy price less the percent, in cents (lib/trading/auto-stop.ts). */
export function autoStopPrice(buyPrice: number, pct: number): number {
  return Math.round(buyPrice * (1 - pct / 100) * 100) / 100;
}

/**
 * The stop's two rules can't both hold: the playbook's closest distance, in ATR, is past the analyst's widest
 * stop, so every stop breaks one of them. The refusal says so once, with no stop left to try. Null when a legal
 * stop exists or the ATR is unknown.
 */
export function noLegalFloor(p: { setup: Setup; entry: number; atr: number | null; widestPct: number }): string | null {
  const { minAtr } = p.setup.sale;
  if (p.atr == null || !(p.atr > 0) || !(p.entry > 0)) return null;
  const closest = minAtr * p.atr;
  const pct = (closest / p.entry) * 100;
  if (pct <= p.widestPct) return null;
  return `the stock moves too much for this analyst's ${p.widestPct}% widest stop right now: ${minAtr} ATR is $${closest.toFixed(2)}, ${pct.toFixed(1)}% of the $${p.entry.toFixed(2)} buy, so no stop can be at least ${minAtr} ATR away and within ${p.widestPct}%. Keep watching it until its daily range narrows`;
}

/**
 * The rules for the sale a buy names (`sell_if_below`): at least the playbook's closest distance in ATR from the
 * buy (the account's override applies), and never wider than the analyst's widest stop (its stop-when-buying %,
 * expert review 1.12-1). Null when the sale keeps them; the ATR rule is skipped when the ATR is unknown.
 */
export function saleRuleProblem(p: { setup: Setup; entry: number; stop: number; atr: number | null; widestPct: number }): string | null {
  const dist = Math.abs(p.entry - p.stop);
  const $ = (n: number) => `$${n.toFixed(2)}`;
  const { minAtr } = p.setup.sale;
  if (p.atr != null && p.atr > 0 && dist < minAtr * p.atr) {
    return `the sale ${$(p.stop)} is ${(dist / p.atr).toFixed(2)} ATR from the ${$(p.entry)} buy (ATR ${$(p.atr)}). ${p.setup.name} needs it at least ${minAtr} ATR away — inside that it sells on an ordinary day's movement. Put it under real structure at least ${$(minAtr * p.atr)} from the buy`;
  }
  // To the hundredth of a percent, so a sale at exactly the widest % ($377.20 under a $410 buy, 8%) keeps it.
  if (Math.round((dist / p.entry) * 10_000) / 100 > p.widestPct) {
    return `the sale ${$(p.stop)} is ${((dist / p.entry) * 100).toFixed(1)}% from the buy, and this analyst's widest stop is ${p.widestPct}% (the owner's setting): no lower than ${$(autoStopPrice(p.entry, p.widestPct))}. Where the chart's line is deeper than that, the stop sits at the widest inside it, or the buy waits for a closer price, or passes; the stop doesn't go wider`;
  }
  return null;
}
