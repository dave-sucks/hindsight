/**
 * The account's value, worked out in one place: the divisor of every "share of the account".
 *
 * It is the portfolio snapshot's value (lib/portfolio/snapshot.ts): the broker's cash plus each holding's shares at
 * the app's price (lib/market-data/live-quote.ts), or the broker's own value of the holding when the app has no
 * price. Before Dec 11 the stock table divided by the broker's equity and the snapshot by its own value; after the
 * close the broker marks holdings at after-hours trades, so the same holding read as two different shares of the
 * account. Pure: the broker read that feeds it is load-account-value.ts.
 */

export interface ValuedHolding {
  /** Signed: a short is negative. */
  shares: number;
  avgCost: number;
  /** The app's price, or null when no vendor priced it. */
  price: number | null;
  /** The broker's own value of the holding: used only when the app has no price. */
  brokerValue?: number | null;
}

/** A holding's value: its shares at the app's price, else the broker's value, else what we paid. */
export function holdingValue(h: ValuedHolding): number {
  return h.price != null ? h.shares * h.price : h.brokerValue ?? h.shares * h.avgCost;
}

/** The account's value: the cash and every holding's value. */
export function accountValueOf(cash: number, holdings: readonly ValuedHolding[]): number {
  return cash + holdings.reduce((sum, h) => sum + holdingValue(h), 0);
}
