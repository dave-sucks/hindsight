/**
 * A position in words, written once: every place an agent reads a position's numbers reads them here.
 *
 * - Open (`openPositionWords`): the stock table's Position cell (stock-table.ts), the one-stock read
 *   (row-for-model.ts) and get_stocks' history say the same words: the shares and what we paid, the price now and
 *   the move, what it is worth, the gain and the day's move in dollars, its share of the account, how far it is over
 *   its analyst's most in one stock when it is, when we bought, and the high since.
 * - Sold (`soldPositionWords`, `soldPositionRow`): what the sale made, every sale's dollars with the trims'
 *   (lib/trading/sale-result.ts), for get_theses' recent sale, get_stocks' history and get_trades' closed line.
 * - A buy's size (`buySizeWords`): place_trade's reply.
 *
 * A position's trades are found by the position (lib/trading/position-thesis.ts), never by its stock. Pure: no
 * database, safe in the browser.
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
  /** The stock's move on the day (the table's Day), in percent: the position's move that day in dollars comes from it. */
  dayPct?: number | null;
}

const ET = { timeZone: "America/New_York" } as const;
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const money0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const pct = (n: number) => `${n >= 0 ? "+" : "-"}${Math.abs(n).toFixed(1)}%`;
const shortDate = (d: Date) => d.toLocaleDateString("en-US", { ...ET, month: "short", day: "numeric" });
const daysSince = (d: Date, now: Date) => Math.max(0, Math.floor((now.getTime() - d.getTime()) / 86_400_000));
const signed0 = (n: number) => `${Math.round(n) >= 0 ? "+" : "-"}${money0(Math.abs(n))}`;
const etDay = (d: Date) => d.toLocaleDateString("en-CA", ET);
const shareOf = (worth: number, equity: number | null | undefined) => (equity != null && equity > 0 ? `${((Math.abs(worth) / equity) * 100).toFixed(1)}% of the account` : null);

/** "31 sh at $688.61 → $742.00 (+7.8%), worth $23,002 (+$1,655, -$212 on the day), 21.4% of the account; bought Oct 24, 48 days ago; high since we bought $760.00, now 2.4% under it". */
export function openPositionWords(p: PositionFacts, at: PositionAt): string {
  const short = p.direction === "SHORT";
  const parts = [short ? `${p.quantity} sh short at ${money(p.avgCost)}` : `${p.quantity} sh at ${money(p.avgCost)}`];
  if (at.price != null) {
    const worth = p.quantity * at.price;
    const perShare = short ? p.avgCost - at.price : at.price - p.avgCost;
    const gain = p.quantity * perShare;
    const move = p.avgCost > 0 ? ` (${pct((perShare / p.avgCost) * 100)})` : "";
    // The day's dollars: the shares on the stock's move on the day, a short's the other way; bought on the read's own day, the gain since the buy.
    const boughtToday = p.openedAt != null && etDay(p.openedAt) === etDay(at.now);
    const dayMove = at.dayPct != null && Number.isFinite(at.dayPct) && at.dayPct > -100 ? worth - worth / (1 + at.dayPct / 100) : null;
    const today = boughtToday ? gain : dayMove != null ? (short ? -dayMove : dayMove) : null;
    const share = shareOf(worth, at.equity);
    parts[0] += ` → ${money(at.price)}${move}, worth ${money0(worth)} (${signed0(gain)}${today != null ? `, ${signed0(today)} on the day` : ""})${share ? `, ${share}` : ""}`;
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

/** A sold position: the closing sale and what the position made, every sale's dollars with the trims'. */
export interface SoldFacts {
  /** The shares the closing sale sold. */
  quantity: number;
  /** What we paid a share, on average. */
  avgCost: number;
  openedAt: Date | null;
  closedAt: Date | null;
  closePrice: number | null;
  /** Every sale's dollars (lib/trading/sale-result.ts); null on an old row that never kept them. */
  realizedPnl: number | null;
  /**
   * What its buys and adds paid (positionCosts, lib/trading/sale-result.ts): the percent is of it, so a trimmed
   * position's is of all it bought, not of the last shares sold. Absent, what the closing sale's shares cost.
   */
  cost?: number | null;
}

/** What a sold position made: its dollars, and the percent of what its shares cost. Null when the row never kept it. */
export function soldMade(p: Pick<SoldFacts, "quantity" | "avgCost" | "realizedPnl" | "cost">): { dollars: number; pct: number | null } | null {
  if (p.realizedPnl == null || !Number.isFinite(p.realizedPnl)) return null;
  const cost = p.cost != null && p.cost > 0 ? p.cost : p.avgCost * p.quantity;
  return { dollars: p.realizedPnl, pct: cost > 0 ? (p.realizedPnl / cost) * 100 : null };
}

/** What a sale or a position made, in dollars: "made +$125", "lost $90". */
export function saleMadeWords(dollars: number): string {
  return dollars < 0 ? `lost ${money0(-dollars)}` : `made +${money0(dollars)}`;
}

/** Days from the buy to the sale (or to now), counted whole. */
export function heldDays(openedAt: Date | null, until: Date | null): number | null {
  if (!openedAt || !until) return null;
  return Math.max(0, Math.round((until.getTime() - openedAt.getTime()) / 86_400_000));
}

const madeWords = (p: SoldFacts) => {
  const m = soldMade(p);
  return m ? `${saleMadeWords(m.dollars)}${m.pct != null ? ` (${pct(m.pct)})` : ""}` : "what it made isn't on record";
};

/** A sold position's cell: "sold 25 sh Dec 2 at $105.00, made +$125 (+5.0%)". */
export function soldPositionWords(p: SoldFacts): string {
  const when = p.closedAt ? ` ${shortDate(p.closedAt)}` : "";
  const at = p.closePrice != null ? ` at ${money(p.closePrice)}` : "";
  return `sold ${p.quantity} sh${when}${at}, ${madeWords(p)}`;
}

/**
 * A sold position's row: "25 sh, bought Nov 10 at $100.00, sold Dec 2 at $105.00, made +$125 (+5.0%), held 22 days". A
 * date outside `now`'s year names its year.
 */
export function soldPositionRow(p: SoldFacts, now?: Date): string {
  const year = (d: Date) => d.toLocaleDateString("en-US", { ...ET, year: "numeric" });
  const dayOf = (d: Date | null) => (d ? `${shortDate(d)}${now && year(d) !== year(now) ? `, ${year(d)}` : ""}` : "on a day not recorded");
  const bought = `bought ${dayOf(p.openedAt)} at ${money(p.avgCost)}`;
  const sold = `sold ${dayOf(p.closedAt)}${p.closePrice != null ? ` at ${money(p.closePrice)}` : ""}`;
  const days = heldDays(p.openedAt, p.closedAt);
  return `${p.quantity} sh, ${bought}, ${sold}, ${madeWords(p)}${days != null ? `, held ${days} day${days === 1 ? "" : "s"}` : ""}`;
}

/** A buy's size, for place_trade's reply: "24 shares, $6,934, 6.8% of the account". */
export function buySizeWords(p: { shares: number; dollars: number; equity: number | null }): string {
  const share = shareOf(p.dollars, p.equity);
  return `${p.shares} shares, ${money0(p.dollars)}${share ? `, ${share}` : ""}`;
}
