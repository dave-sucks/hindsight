/**
 * An order's terms: what the broker is sent (expert review 1.13-5). One ticket
 * in the app, a card's Accept and the Trade button alike: its type (Market,
 * Limit, Stop or Stop limit), its limit or stop price, and how long it works
 * (Day or Good till cancelled). Every field is the owner's to change before he
 * sends it.
 *
 * What a ticket starts from (its fill-in) is the owner's setting, the same for
 * every buy whoever makes it, an agent's, an Auto trigger's or one waiting on a
 * card: a buy or an add is a Day limit at the price it fired at plus his chase
 * (`Account.buyChasePct`, 3% by default), and a sale or a trim goes at the
 * market for the day. Code prices it, from the fire, never from a number an
 * agent typed.
 *
 * Alpaca takes a fractional order only for the day
 * (https://docs.alpaca.markets/docs/fractional-trading), so a Good till
 * cancelled order on part of a share is refused with what to do instead.
 *
 * Pure: no database, no broker.
 */

export const ORDER_TYPES = ["MARKET", "LIMIT", "STOP", "STOP_LIMIT"] as const;
export type OrderType = (typeof ORDER_TYPES)[number];
export const TIMES_IN_FORCE = ["DAY", "GTC"] as const;
export type TimeInForce = (typeof TIMES_IN_FORCE)[number];

export type OrderTerms = {
  type: OrderType;
  limitPrice: number | null;
  stopPrice: number | null;
  timeInForce: TimeInForce;
};

export const BUY_CHASE_PCT_DEFAULT = 3;
export const MARKET_DAY: OrderTerms = { type: "MARKET", limitPrice: null, stopPrice: null, timeInForce: "DAY" };

export const ORDER_TYPE_WORDS: Record<OrderType, string> = { MARKET: "Market", LIMIT: "Limit", STOP: "Stop", STOP_LIMIT: "Stop limit" };
export const TIME_IN_FORCE_WORDS: Record<TimeInForce, string> = { DAY: "Day", GTC: "Good till cancelled" };

const cents = (n: number) => Math.round(n * 100) / 100;
const usesLimit = (t: OrderType) => t === "LIMIT" || t === "STOP_LIMIT";
const usesStop = (t: OrderType) => t === "STOP" || t === "STOP_LIMIT";

/**
 * The ticket's fill-in. A buy or an add (a BUY that opens or adds) with a price
 * to start from is a Day limit at that price plus the chase; everything else,
 * a sale, a trim, a cover or a short, goes at the market for the day.
 */
export function fillInTerms(o: { side: string; intent: string; price: number | null | undefined; chasePct: number }): OrderTerms {
  const buy = o.side === "BUY" && (o.intent === "OPEN" || o.intent === "ADD");
  if (!buy || o.price == null || !(o.price > 0)) return MARKET_DAY;
  return { type: "LIMIT", limitPrice: cents(o.price * (1 + o.chasePct / 100)), stopPrice: null, timeInForce: "DAY" };
}

/** What the broker can't take, with what to do instead; null when it can. */
export function orderTermsProblem(t: OrderTerms, o: { quantity: number | null }): string | null {
  if (!ORDER_TYPES.includes(t.type)) return "Choose Market, Limit, Stop or Stop limit.";
  if (!TIMES_IN_FORCE.includes(t.timeInForce)) return "Choose Day or Good till cancelled.";
  if (usesLimit(t.type) && !(t.limitPrice != null && t.limitPrice > 0)) return "Enter the limit price.";
  if (usesStop(t.type) && !(t.stopPrice != null && t.stopPrice > 0)) return "Enter the stop price.";
  if (t.timeInForce === "GTC" && o.quantity != null && !Number.isInteger(o.quantity)) {
    return "Alpaca takes an order for part of a share only for the day: choose Day, or make the shares a whole number.";
  }
  return null;
}

/** The terms as they're kept: a price only where the type uses it. */
export function cleanTerms(t: OrderTerms): OrderTerms {
  return {
    type: t.type,
    limitPrice: usesLimit(t.type) && t.limitPrice != null ? cents(t.limitPrice) : null,
    stopPrice: usesStop(t.type) && t.stopPrice != null ? cents(t.stopPrice) : null,
    timeInForce: t.timeInForce,
  };
}

/** "Limit $236.40, Day" · "Market, Day" · "Stop $90.00, Good till cancelled". */
export function termsWords(t: OrderTerms): string {
  const price =
    t.type === "LIMIT" ? ` $${t.limitPrice?.toFixed(2)}`
    : t.type === "STOP" ? ` $${t.stopPrice?.toFixed(2)}`
    : t.type === "STOP_LIMIT" ? ` $${t.stopPrice?.toFixed(2)}, limit $${t.limitPrice?.toFixed(2)}`
    : "";
  return `${ORDER_TYPE_WORDS[t.type]}${price}, ${TIME_IN_FORCE_WORDS[t.timeInForce]}`;
}

/** What Alpaca's order endpoint takes for these terms. */
export function alpacaTerms(t: OrderTerms): { type: string; time_in_force: string; limit_price?: string; stop_price?: string } {
  const c = cleanTerms(t);
  return {
    type: c.type.toLowerCase(),
    time_in_force: c.timeInForce.toLowerCase(),
    ...(c.limitPrice != null ? { limit_price: c.limitPrice.toFixed(2) } : {}),
    ...(c.stopPrice != null ? { stop_price: c.stopPrice.toFixed(2) } : {}),
  };
}

/** An order row's terms; a row from before the ticket reads as a market order for the day. */
export function termsOf(row: { orderType?: string | null; limitPrice?: number | null; stopPrice?: number | null; timeInForce?: string | null }): OrderTerms {
  const type = (ORDER_TYPES as readonly string[]).includes(row.orderType ?? "") ? (row.orderType as OrderType) : "MARKET";
  const timeInForce = row.timeInForce === "GTC" ? "GTC" : "DAY";
  return cleanTerms({ type, limitPrice: row.limitPrice ?? null, stopPrice: row.stopPrice ?? null, timeInForce });
}

/** The columns an order row keeps them in. */
export function termsColumns(t: OrderTerms): { orderType: OrderType; limitPrice: number | null; stopPrice: number | null; timeInForce: TimeInForce } {
  const c = cleanTerms(t);
  return { orderType: c.type, limitPrice: c.limitPrice, stopPrice: c.stopPrice, timeInForce: c.timeInForce };
}

/** The owner's chase: a number from 0 to 50 (%). */
export function buyChasePctProblem(v: unknown): string | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return "Enter a percent.";
  if (v < 0 || v > 50) return "Enter 0 to 50%.";
  return null;
}

/** A ticket's terms as a request body carries them; null when they aren't terms. */
export function parseTerms(v: unknown): OrderTerms | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  if (!(ORDER_TYPES as readonly unknown[]).includes(o.type) || !(TIMES_IN_FORCE as readonly unknown[]).includes(o.timeInForce)) return null;
  return cleanTerms({ type: o.type as OrderType, limitPrice: num(o.limitPrice), stopPrice: num(o.stopPrice), timeInForce: o.timeInForce as TimeInForce });
}
