/**
 * A position in words, written once: every place an agent reads a position's numbers reads them here.
 *
 * - Open (`openPositionWords`, `openPositionCells`): get_stocks' history (context-bundle.ts) says it as a sentence, the
 *   stock table (stock-table-load.ts) as its Shares, Cost, Gain and Position cells, from the same parts: the shares and
 *   what we paid (or sold short at), the price now and the move, what it is worth, the gain and the day's move in
 *   dollars, its share of the account, how far it is over its analyst's most in one stock when it is, when we bought
 *   (the table's Since), and the high since.
 * - Sold (`soldPositionWords`, `soldPositionRow`): what the sale made, every sale's dollars with the trims'
 *   (lib/trading/sale-result.ts), for get_theses' recent sale, get_stocks' history and the snapshot's sales (`saleMadeWords`).
 * - A buy's size (`buySizeWords`): place_trade's reply; a share of the account (`shareOf`) in an add's reply too.
 * - get_positions' rows (`positionColumns`, `positionLine`): open or sold, the same columns either way, in full with
 *   more cells (never its trades: they are get_trades'), or totals by analyst or playbook (`POSITION_GROUP_COLUMNS`).
 *
 * A position's trades are found by the position (lib/trading/position-thesis.ts), never by its stock. Pure: no
 * database, safe in the browser.
 */

import { lineOf, type Cell, type Column } from "@/lib/performance/trade-results";
import { soldPct } from "@/lib/trading/sale-result";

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
/** A price the way the row, the stock table and the snapshot say it: "$1,200.00" (one price, one way). */
export const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const money0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
export const pct = (n: number) => `${n >= 0 ? "+" : "-"}${Math.abs(n).toFixed(1)}%`;
export const shortDate = (d: Date) => d.toLocaleDateString("en-US", { ...ET, month: "short", day: "numeric" });
const daysSince = (d: Date, now: Date) => Math.max(0, Math.floor((now.getTime() - d.getTime()) / 86_400_000));
export const signed0 = (n: number) => `${Math.round(n) >= 0 ? "+" : "-"}${money0(Math.abs(n))}`;
const etDay = (d: Date) => d.toLocaleDateString("en-CA", ET);
export const shareOf = (worth: number, equity: number | null | undefined) => (equity != null && equity > 0 ? `${((Math.abs(worth) / equity) * 100).toFixed(1)}% of the account` : null);

/** An open position's facts, each in its words, for its sentence and for the stock table's cells: one writer for both. */
function openParts(p: PositionFacts, at: PositionAt) {
  const short = p.direction === "SHORT";
  let gainPct: number | null = null;
  let worthWords: string | null = null;
  let over: string | null = null;
  if (at.price != null) {
    const worth = p.quantity * at.price;
    const perShare = short ? p.avgCost - at.price : at.price - p.avgCost;
    const gain = p.quantity * perShare;
    gainPct = p.avgCost > 0 ? (perShare / p.avgCost) * 100 : null;
    // The day's dollars: the shares on the stock's move on the day, a short's the other way; bought on the read's own day, the gain since the buy.
    const boughtToday = p.openedAt != null && etDay(p.openedAt) === etDay(at.now);
    const dayMove = at.dayPct != null && Number.isFinite(at.dayPct) && at.dayPct > -100 ? worth - worth / (1 + at.dayPct / 100) : null;
    const today = boughtToday ? gain : dayMove != null ? (short ? -dayMove : dayMove) : null;
    const share = shareOf(worth, at.equity);
    worthWords = `worth ${money0(worth)} (${signed0(gain)}${today != null ? `, ${signed0(today)} on the day` : ""})${share ? `, ${share}` : ""}`;
    // Over the analyst's most in one stock, however it got there (a rise, a buy before the setting, the owner's hand). The
    // setting limits new buys and adds, not a holding's size; the size is a fact the agent weighs (F4, g-over-most-in-one).
    if (at.mostInOne != null && worth > at.mostInOne) over = `${money0(worth - at.mostInOne)} over this analyst's ${money0(at.mostInOne)} most in one stock, which limits new buys and adds, not a holding's size`;
  }
  const n = p.openedAt ? daysSince(p.openedAt, at.now) : null;
  const bought = p.openedAt && n != null ? `bought ${shortDate(p.openedAt)}, ${n} day${n === 1 ? "" : "s"} ago` : null;
  let highWords: string | null = null;
  if (p.peakPrice != null) {
    const high = at.price != null ? Math.max(p.peakPrice, at.price) : p.peakPrice;
    const off = at.price != null ? ((high - at.price) / high) * 100 : null;
    highWords = `high since we bought ${money(high)}${off != null ? (off < 0.05 ? ", the price at it now" : `, now ${off.toFixed(1)}% under it`) : ""}`;
  }
  return { short, gainPct, worthWords, over, bought, high: highWords };
}

/** "31 sh at $688.61 → $742.00 (+7.8%), worth $23,002 (+$1,655, -$212 on the day), 21.4% of the account; bought Oct 24, 48 days ago; high since we bought $760.00, now 2.4% under it". */
export function openPositionWords(p: PositionFacts, at: PositionAt): string {
  const x = openParts(p, at);
  const first = x.short ? `${p.quantity} sh short at ${money(p.avgCost)}` : `${p.quantity} sh at ${money(p.avgCost)}`;
  const parts = [at.price != null ? `${first} → ${money(at.price)}${x.gainPct != null ? ` (${pct(x.gainPct)})` : ""}, ${x.worthWords}` : first];
  for (const part of [x.over, x.bought, x.high]) if (part) parts.push(part);
  return parts.join("; ");
}

/**
 * An open position as the stock table's cells, one fact each: the shares ("20", a short's "20 short"), what we paid a
 * share, the gain from it in percent, and the rest of its sentence (what it is worth, the gain and the day's move in
 * dollars, its share of the account, how far over the analyst's most in one stock, the high since we bought). The day
 * we bought is the table's Since.
 */
export function openPositionCells(p: PositionFacts, at: PositionAt): { shares: string; cost: number; gainPct: number | null; position: string | null } {
  const x = openParts(p, at);
  const rest = [x.worthWords, x.over, x.high].filter((part): part is string => !!part);
  return { shares: `${p.quantity}${x.short ? " short" : ""}`, cost: p.avgCost, gainPct: x.gainPct, position: rest.length ? rest.join("; ") : null };
}

/** A sold position: the closing sale and what the position made, every sale's dollars with the trims'. */
export interface SoldFacts {
  /** The shares the closing sale sold; null on a record that never kept them. */
  quantity: number | null;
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

/** What a sold position made: its dollars, and the percent of what its shares cost (soldPct). Null when the row never kept it. */
export function soldMade(p: Pick<SoldFacts, "quantity" | "avgCost" | "realizedPnl" | "cost">): { dollars: number; pct: number | null } | null {
  if (p.realizedPnl == null || !Number.isFinite(p.realizedPnl)) return null;
  return { dollars: p.realizedPnl, pct: soldPct(p, p.cost) };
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
  return `sold${p.quantity != null ? ` ${p.quantity} sh` : ""}${when}${at}, ${madeWords(p)}`;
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
  return `${p.quantity != null ? `${p.quantity} sh, ` : ""}${bought}, ${sold}, ${madeWords(p)}${days != null ? `, held ${days} day${days === 1 ? "" : "s"}` : ""}`;
}

/** A buy's size, for place_trade's reply: "24 shares, $6,934, 6.8% of the account". */
export function buySizeWords(p: { shares: number; dollars: number; equity: number | null }): string {
  const share = shareOf(p.dollars, p.equity);
  return `${p.shares} shares, ${money0(p.dollars)}${share ? `, ${share}` : ""}`;
}

// ── get_positions: a position's row, open or sold ──────────────────────────────────────────────────────

/** A position as get_positions reads it: the same facts open or sold; a fact that doesn't apply is null. */
export interface PositionRowFacts {
  id: string;
  symbol: string;
  status: "open" | "sold";
  analyst: string;
  /** Its playbook's name, "none" for none (`playbookName`). */
  playbook: string;
  direction: string;
  /** Open: the shares we hold. Sold: the closing sale's; null on a record that never kept them. */
  quantity: number | null;
  avgCost: number;
  openedAt: Date | null;
  closedAt: Date | null;
  /** Open: the price now; null when it couldn't be read. */
  price: number | null;
  /** Open: the stock's move on the day, in percent. */
  dayPct: number | null;
  /** Open: the account's value, its share's divisor (lib/portfolio/account-value.ts). */
  equity: number | null;
  /** The high since we bought, as the trigger check keeps it. */
  peakPrice: number | null;
  closePrice: number | null;
  /** Every sale's dollars (lib/trading/sale-result.ts): a sold position's result, an open one's trims banked. */
  realizedPnl: number | null;
  /** What its buys and adds paid (positionCosts). */
  cost: number | null;
  /** Sold: the gain in multiples of the risk at the buy (tradeR). */
  r: number | null;
  /** The S&P over its days, to now for an open one: a fraction. */
  spMove: number | null;
  /** Sold: points given back from the high while held (giveBackPts). */
  giveBackPts: number | null;
  /** Sold: why it closed, by its name (reasonName). */
  closeReason: string | null;
  /** In full: who or what sold it, in the app's words (soldByWords). */
  closedBy?: string | null;
  /** In full: the floor it opened with. */
  initialStop?: number | null;
  /** In full: its first buy's shares and price. */
  firstBuy?: { shares: number; price: number } | null;
}

const DASH = "\u2014";
export const toned = (n: number | null | undefined, text: string): Cell => (n == null || n === 0 ? text : { text, tone: n > 0 ? "pos" : "neg" });
const rWords = (r: number) => `${r >= 0 ? "+" : ""}${r}R`;
const said = (f: (x: string) => string) => (x: string) => (x === DASH ? null : f(x));

/** What an open position has gained in dollars, or a sold one made: the sign its Position cell is toned by. */
const resultOf = (p: PositionRowFacts): number | null =>
  p.status === "sold" ? p.realizedPnl : p.price != null && p.quantity != null ? p.quantity * (p.price - p.avgCost) * (p.direction === "SHORT" ? -1 : 1) : null;

/** The Position cell: the open words or the sold row (above), the same writer as every other read of a position. */
function positionCell(p: PositionRowFacts, now: Date): string {
  if (p.status === "open") {
    return openPositionWords({ quantity: p.quantity ?? 0, avgCost: p.avgCost, openedAt: p.openedAt, peakPrice: p.peakPrice, direction: p.direction }, { price: p.price, equity: p.equity, now, dayPct: p.dayPct });
  }
  return soldPositionRow({ quantity: p.quantity, avgCost: p.avgCost, openedAt: p.openedAt, closedAt: p.closedAt, closePrice: p.closePrice, realizedPnl: p.realizedPnl, cost: p.cost }, now);
}

/**
 * get_positions' columns: the page's table and, joined, the model's line. The same columns open or sold; a cell that
 * doesn't apply is a dash and the line leaves it out. In full, four more: the floor it opened with, its first buy, the
 * high while held (a sold one's: an open one's high is in its Position cell) and who or what sold it.
 */
export function positionColumns(now: Date, detail: "line" | "full" = "line"): Column<PositionRowFacts>[] {
  return [
    { label: "Status", cell: (p) => p.status },
    { label: "Position", cell: (p) => toned(resultOf(p), positionCell(p, now)) },
    { label: "Trims banked", cell: (p) => (p.status === "open" && p.realizedPnl != null && Math.round(p.realizedPnl) !== 0 ? toned(p.realizedPnl, signed0(p.realizedPnl)) : DASH), said: said((x) => `trims banked ${x}`) },
    { label: "R", cell: (p) => (p.status === "sold" && p.r != null ? toned(p.r, rWords(p.r)) : DASH), said: said((x) => x) },
    { label: "S&P same days", cell: (p) => (p.spMove != null ? toned(p.spMove, pct(p.spMove * 100)) : DASH), said: said((x) => `S&P ${x} over the same days`) },
    { label: "Given back from the high", cell: (p) => (p.status === "sold" && p.giveBackPts != null ? `${p.giveBackPts.toFixed(1)} pts` : DASH), said: said((x) => `${x} given back from the high`) },
    { label: "Why it closed", cell: (p) => (p.status === "sold" && p.closeReason ? p.closeReason.toLowerCase() : DASH), said: said((x) => `why it closed: ${x}`) },
    ...(detail === "full"
      ? ([
          { label: "Floor it opened with", cell: (p) => (p.initialStop != null ? money(p.initialStop) : DASH), said: said((x) => `opened with its floor at ${x}`) },
          { label: "First buy", cell: (p) => (p.firstBuy ? `${p.firstBuy.shares} sh at ${money(p.firstBuy.price)}` : DASH), said: said((x) => `first buy ${x}`) },
          { label: "High while held", cell: (p) => (p.status === "sold" && p.peakPrice != null ? money(p.peakPrice) : DASH), said: said((x) => `high while held ${x}`) },
          { label: "How it closed", cell: (p) => (p.status === "sold" && p.closedBy ? p.closedBy : DASH), said: said((x) => x) },
        ] satisfies Column<PositionRowFacts>[])
      : []),
    { label: "Analyst", cell: (p) => p.analyst, said: (x) => `analyst ${x}` },
    { label: "Playbook", cell: (p) => p.playbook, said: (x) => `playbook ${x}` },
  ];
}

/** One position as the model reads it: its ticker, its row's cells in words, and its id (get_trades' position filter). */
export function positionLine(p: PositionRowFacts, now: Date, detail: "line" | "full" = "line"): string {
  return `${lineOf(positionColumns(now, detail), p, p.symbol)}${p.id ? ` [id ${p.id}]` : ""}`;
}

/** The totals for one analyst or playbook: the open positions by count, value and gain; the sold ones as the record. */
export interface PositionGroupFacts {
  name: string;
  open: number;
  /** What the open positions are worth and have gained; null when a price couldn't be read. */
  worth: number | null;
  gain: number | null;
  sold: number;
  /** What the sold positions made, on the ones that kept it. */
  made: number | null;
  winRatePct: number | null;
  avgR: number | null;
  avgHoldDays: number | null;
  avgGiveBackPts: number | null;
  /** The S&P over each sold position's days, averaged: a fraction. */
  spAvg: number | null;
}

/** The totals' columns: open ones, then sold ones, then the name. A column that doesn't apply is a dash, not another shape. */
export const POSITION_GROUP_COLUMNS: readonly Column<PositionGroupFacts>[] = [
  { label: "Open", cell: (g) => (g.open ? String(g.open) : DASH), said: said((x) => `${x} open`) },
  { label: "Worth", cell: (g) => (g.open && g.worth != null ? money0(g.worth) : DASH), said: said((x) => `worth ${x}`) },
  { label: "Gain", cell: (g) => (g.open && g.gain != null ? toned(g.gain, signed0(g.gain)) : DASH), said: said((x) => `gain ${x}`) },
  { label: "Sold", cell: (g) => (g.sold ? String(g.sold) : DASH), said: said((x) => `${x} sold`) },
  { label: "Made or lost", cell: (g) => (g.sold && g.made != null ? toned(g.made, signed0(g.made)) : DASH), said: said((x) => (x.startsWith("-") ? `lost ${x.slice(1)}` : `made ${x}`)) },
  { label: "Win rate", cell: (g) => (g.sold && g.winRatePct != null ? `${g.winRatePct}%` : DASH), said: said((x) => `${x} win`) },
  { label: "Average R", cell: (g) => (g.sold && g.avgR != null ? toned(g.avgR, rWords(g.avgR)) : DASH), said: said((x) => `${x} average`) },
  { label: "Days held", cell: (g) => (g.sold && g.avgHoldDays != null ? `${g.avgHoldDays}d` : DASH), said: said((x) => `${x} held on average`) },
  { label: "Given back from the high", cell: (g) => (g.sold && g.avgGiveBackPts != null ? `${g.avgGiveBackPts.toFixed(1)} pts` : DASH), said: said((x) => `${x} given back from the high`) },
  { label: "S&P same days", cell: (g) => (g.sold && g.spAvg != null ? toned(g.spAvg, pct(g.spAvg * 100)) : DASH), said: said((x) => `S&P ${x} over the same days`) },
];

/** One analyst's or playbook's totals as the model reads them. */
export const positionGroupLine = (g: PositionGroupFacts): string => lineOf(POSITION_GROUP_COLUMNS, g, g.name);
