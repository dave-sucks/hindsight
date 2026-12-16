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
 * The whole shares closest to a dollar amount at a price, at least one: an approved trade is sent as shares,
 * so always rounding down left a dear stock's buy up to a share short of the dollars it named. Never over
 * `most` dollars when it is set.
 */
export function sharesFor(dollars: number, price: number, most?: number | null): number {
  if (!(price > 0)) return 1;
  const nearest = Math.max(1, Math.round(dollars / price));
  return most != null && nearest * price > most ? Math.max(1, Math.floor(most / price)) : nearest;
}

/**
 * A new buy: the trade size, or half of it, never over most in one stock.
 * Shares are the whole number closest to the dollars at the price.
 */
export function sizeBuy(p: SizeSettings & { size: BuySize; price: number }): BuySizing | { refused: string } {
  const trade = tradeSizeOf(p);
  if (trade == null) return { refused: NO_TRADE_SIZE };
  const wanted = trade * SHARE_OF_TRADE[p.size];
  const most = mostInOneStock(p);
  const capped = most != null && wanted > most;
  const notional = Math.round((capped ? most : wanted) * 100) / 100;
  const shares = sharesFor(notional, p.price, most);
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

/** "Sized by the owner: $12,000, above the analyst's trade size ($10,000)." The owner's own number is honored as given. */
export function sizedByOwnerLine(notional: number, s: SizeSettings): string {
  const trade = tradeSizeOf(s);
  if (trade != null && notional > trade) return `Sized by the owner: ${$(notional)}, above the analyst's trade size (${$(trade)}).`;
  return `Sized by the owner: ${$(notional)}.`;
}

export type Regime = "RISK_ON" | "CAUTION" | "RISK_OFF";

/** The stop-when-buying line: the buy price less the percent, in cents (lib/trading/auto-stop.ts). */
export function autoStopPrice(buyPrice: number, pct: number): number {
  return Math.round(buyPrice * (1 - pct / 100) * 100) / 100;
}
