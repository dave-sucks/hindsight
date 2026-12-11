/**
 * An open position in words, written once. The stock table's Position cell
 * (stock-table.ts) and the one-stock read's position (row-for-model.ts) say
 * the same words: the shares and what we paid, the price now and the move,
 * what it is worth and the gain in dollars, its share of the account, how far
 * it is over its analyst's most in one stock when it is, when we bought, and
 * the high since. Pure: no database, safe in the browser.
 */

export interface PositionFacts {
  quantity: number;
  /** What we paid a share, on average. */
  avgCost: number;
  openedAt: Date | null;
  /** The high since we bought, as the trigger check keeps it. */
  peakPrice: number | null;
  /** "SHORT" for a short: it gains as the price falls below what we sold at. */
  direction?: string | null;
}

export interface PositionAt {
  price: number | null;
  /** The account's value: a share of the account divides by it. */
  equity: number | null;
  /** The read's own time: days held count to it. */
  now: Date;
  /** The analyst's most in one stock, when the read knows it. */
  mostInOne?: number | null;
}

const ET = { timeZone: "America/New_York" } as const;
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const money0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const pct = (n: number) => `${n >= 0 ? "+" : "-"}${Math.abs(n).toFixed(1)}%`;
const shortDate = (d: Date) => d.toLocaleDateString("en-US", { ...ET, month: "short", day: "numeric" });
const daysSince = (d: Date, now: Date) => Math.max(0, Math.floor((now.getTime() - d.getTime()) / 86_400_000));

/** "31 sh at $688.61 → $742.00 (+7.8%), worth $23,002 (+$1,655), 21.4% of the account; bought Oct 24, 48 days ago; high since we bought $760.00, now 2.4% under it". */
export function openPositionWords(p: PositionFacts, at: PositionAt): string {
  const short = p.direction === "SHORT";
  const parts = [short ? `${p.quantity} sh short at ${money(p.avgCost)}` : `${p.quantity} sh at ${money(p.avgCost)}`];
  if (at.price != null) {
    const worth = p.quantity * at.price;
    const perShare = short ? p.avgCost - at.price : at.price - p.avgCost;
    const gain = p.quantity * perShare;
    const move = p.avgCost > 0 ? ` (${pct((perShare / p.avgCost) * 100)})` : "";
    parts[0] += ` → ${money(at.price)}${move}, worth ${money0(worth)} (${gain >= 0 ? "+" : "-"}${money0(Math.abs(gain))})${at.equity != null && at.equity > 0 ? `, ${((worth / at.equity) * 100).toFixed(1)}% of the account` : ""}`;
    // Over the analyst's most in one stock, however it got there (a rise, a buy before the setting, the owner's hand). The
    // setting limits new buys and adds, not a holding's size; the size is a fact the agent weighs (F4, g-over-most-in-one).
    if (at.mostInOne != null && worth > at.mostInOne) parts.push(`${money0(worth - at.mostInOne)} over this analyst's ${money0(at.mostInOne)} most in one stock, which limits new buys and adds, not a holding's size`);
  }
  if (p.openedAt) {
    const n = daysSince(p.openedAt, at.now);
    parts.push(`bought ${shortDate(p.openedAt)}, ${n} day${n === 1 ? "" : "s"} ago`);
  }
  if (p.peakPrice != null) {
    const high = at.price != null ? Math.max(p.peakPrice, at.price) : p.peakPrice;
    const off = at.price != null ? ((high - at.price) / high) * 100 : null;
    parts.push(`high since we bought ${money(high)}${off != null ? (off < 0.05 ? ", the price at it now" : `, now ${off.toFixed(1)}% under it`) : ""}`);
  }
  return parts.join("; ");
}
