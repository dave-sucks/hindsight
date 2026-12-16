/**
 * add-sizing.ts — the two numbers an add is measured with, as one place.
 *
 * Both were computed off `position.avgCost`, the price we PAID. On the
 * approval path the order's share count is what Alpaca is sent, so a winner
 * bought more stock than the dollar figure the principal approved, and the
 * most-in-one-stock check compared today's add against yesterday's value.
 * Both use the live price, falling back to the average cost when the quote
 * fails — the old behaviour, and no worse.
 */
import { money, money0, shareOf } from "@/lib/agent/position-line";
import { sharesFor } from "@/lib/agent/position-sizing";

/** The shares closest to a dollar add at the price it will actually pay, never over `room` dollars when it is set. */
export function addShareCount(notional: number, livePrice: number | null | undefined, avgCost = 0, room?: number | null): number {
  const price = livePrice != null && livePrice > 0 ? livePrice : avgCost;
  return sharesFor(notional, price, room);
}

/** What the position is worth now, for the most-in-one-stock check. */
export function addPositionValue(quantity: number, price: number): number {
  return quantity * price;
}

/**
 * The whole holding after an add (expert review 4.1): its new average cost at today's price, and what it loses
 * at its floor against that cost, in dollars and as a share of the account. O'Neil and Minervini add only when
 * the whole position can't turn into a loss; the agent can't check that without these numbers. A floor the
 * price has passed is named as passed, with its price; no floor is named too. With the add's own shares, what
 * this add loses at the floor from today's price, so a trade's reason never does the sum (the lead, LUXE Dec 4).
 */
export function addWholeLine(p: {
  ticker: string;
  direction: "LONG" | "SHORT";
  qty: number;
  avgCost: number;
  price: number;
  floor: number | null;
  equity: number | null;
  /** The add's own shares, bought at `price`. */
  added?: number;
}): string {
  const short = p.direction === "SHORT";
  const head = `After the add: ${p.qty} ${p.ticker} at an average ${money(p.avgCost)}.`;
  if (p.floor == null) return `${head} It has no floor: nothing sells the holding.`;
  const passed = short ? p.floor <= p.price : p.floor >= p.price;
  if (passed) {
    return `${head} Its floor ${money(p.floor)} is ${short ? "below" : "above"} today's ${money(p.price)}: passed, so nothing sells the holding now.`;
  }
  const perShare = short ? p.floor - p.avgCost : p.avgCost - p.floor;
  const dollars = Math.abs(perShare * p.qty);
  const share = shareOf(dollars, p.equity) ?? "";
  const own = p.added != null && p.added > 0 ? ` This add loses ${money0(Math.abs(p.price - p.floor) * p.added)} at the floor (${money(p.floor)}).` : "";
  return perShare > 0
    ? `${head} At its ${money(p.floor)} floor the whole holding sells ${money0(dollars)} under its cost${share && `, ${share}`}.${own}`
    : `${head} At its ${money(p.floor)} floor the whole holding still sells ${money0(dollars)} over its cost${share && `, ${share}`}.${own}`;
}
