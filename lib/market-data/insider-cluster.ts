/**
 * insider-cluster.ts — open-market insider buying, and whether it clusters.
 *
 * Three or more insiders buying their own stock on the open market within
 * about a month predicts positive returns over 6–12 months — roughly twice
 * the effect of a single buy (TRADING_PLAYBOOK.md D9, Lakonishok & Lee).
 * DAV-252.
 *
 * Source: Finnhub /stock/insider-transactions, filtered to transaction code
 * "P" (an open-market purchase), non-derivative, shares acquired. Grants,
 * option exercises and plan awards are not buying and are left out — the
 * SEC-XML insider tool counts any "acquired" row as a buy, which is why this
 * is its own read.
 *
 * A cluster counts buyers, not filers (gap g-insider-count): Finnhub has one
 * row per filer, so a fund filing as three entities read as three insiders (67
 * of 1,448 clusters, review 1.9b), and two owners reporting one joint purchase
 * read as two. Each buyer carries its role off its own Form 4 (form4.ts), and a
 * buyer who bought in the same calendar month in each of the three years before
 * is marked routine: Cohen, Malloy and Pomorski (2012) found routine insider
 * trades carry nothing, and on our universe clusters with one lagged the Russell
 * 2000 by a median 7.9% over a year.
 *
 * Estimate revisions (D10) are NOT here: Finnhub's /stock/eps-estimate
 * answers "You don't have access to this resource" on our plan (probed
 * 2026-09-11), and a trigger kind that can't fire is not shipped.
 */

import { finnhub } from "@/lib/agent/research-helpers";
import { loadForm4Owners, sameName } from "@/lib/market-data/form4";

export interface InsiderBuy {
  name: string;
  /** YYYY-MM-DD, the transaction date. */
  date: string;
  /** Every purchase line of this filing on this day, added up. */
  shares: number;
  /** The share-weighted average price of those lines. */
  price: number;
  /** The lowest price among those lines — the playbook's stop reference. Absent on snapshots written before 2026-09-17. */
  lowPrice?: number;
  /** The Form 4's accession number (Finnhub's `id`): every filer on one filing is one buyer. */
  filing?: string;
  /** Shares the filer held after the purchase: two filers reporting the same purchase and holding hold it jointly. */
  held?: number;
  /** Bought in the same calendar month in each of the three years before: a routine buyer, not a signal. */
  routine?: boolean;
  /** The filer's relationship to the company, off its Form 4 ("Chief Financial Officer", "Director", "10% Owner"). */
  role?: string;
}

/** How far back the snapshot keeps buys — the longest window a trigger may ask about. */
export const INSIDER_LOOKBACK_DAYS = 90;

interface FinnhubInsiderRow {
  name?: string;
  /** Shares held after the transaction. */
  share?: number;
  change?: number;
  transactionDate?: string;
  transactionCode?: string;
  transactionPrice?: number;
  isDerivative?: boolean;
  id?: string;
}

/**
 * Open-market purchases, one per person per filing per day. Finnhub returns
 * one row per line of the Form 4 — a single filing often reports several
 * purchases (AMH, 2026-08-24: Jack Corrigan, seven lines, 6,000 shares, two
 * of them an identical 200 @ $22.35 — checked against the filing on SEC).
 * Those lines are added up, never deduplicated: an identical line is a
 * second purchase, not a repeat.
 */
export function openMarketBuys(rows: FinnhubInsiderRow[]): InsiderBuy[] {
  const byKey = new Map<string, { buy: InsiderBuy; cost: number; priced: number }>();
  for (const r of rows) {
    if (r.transactionCode !== "P" || r.isDerivative || !(Number(r.change) > 0) || !r.name || !r.transactionDate) continue;
    const date = r.transactionDate.slice(0, 10);
    const key = `${r.id ?? ""}|${r.name}|${date}`;
    const shares = Number(r.change);
    const price = Number(r.transactionPrice) || 0;
    const held = byKey.get(key) ?? { buy: { name: r.name, date, shares: 0, price: 0, ...(r.id ? { filing: r.id } : {}) }, cost: 0, priced: 0 };
    held.buy.shares += shares;
    if (Number(r.share) > 0) held.buy.held = Math.max(held.buy.held ?? 0, Number(r.share));
    if (price > 0) {
      held.cost += shares * price;
      held.priced += shares;
      held.buy.lowPrice = held.buy.lowPrice == null ? price : Math.min(held.buy.lowPrice, price);
    }
    held.buy.price = held.priced > 0 ? Math.round((held.cost / held.priced) * 1000) / 1000 : 0;
    byKey.set(key, held);
  }
  const buys = [...byKey.values()].map((v) => v.buy);
  // Routine: the same calendar month in each of the three years before (Cohen, Malloy and Pomorski), read from the rows' own history.
  const months = new Map<string, Set<string>>();
  for (const b of buys) months.set(b.name, (months.get(b.name) ?? new Set()).add(b.date.slice(0, 7)));
  for (const b of buys) {
    const y = Number(b.date.slice(0, 4));
    const mm = b.date.slice(5, 7);
    if ([1, 2, 3].every((k) => months.get(b.name)!.has(`${y - k}-${mm}`))) b.routine = true;
  }
  return buys.sort((a, b) => b.date.localeCompare(a.date));
}

/** Three years and a month of history, so a buy in the window can be read as routine or not. */
const ROUTINE_HISTORY_DAYS = 3 * 365 + 31;

/**
 * The open-market buys in the last `days`, each marked routine or not from three years of the stock's rows, and
 * with its filer's role off its Form 4 when EDGAR answers (a buy it can't read keeps no role). One Finnhub call.
 */
export async function fetchOpenMarketBuys(
  symbol: string,
  days = INSIDER_LOOKBACK_DAYS,
  now: Date = new Date(),
): Promise<InsiderBuy[] | null> {
  const to = now.toISOString().slice(0, 10);
  const since = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const from = new Date(now.getTime() - (days + ROUTINE_HISTORY_DAYS) * 86_400_000).toISOString().slice(0, 10);
  const r = await finnhub(`/stock/insider-transactions?symbol=${symbol}&from=${from}&to=${to}`, 1).catch(() => null);
  const data = (r?.data as { data?: FinnhubInsiderRow[] } | null)?.data;
  if (!Array.isArray(data)) return null;
  const buys = openMarketBuys(data).filter((b) => b.date >= since);
  const owners = await loadForm4Owners(symbol, buys.flatMap((b) => (b.filing ? [b.filing] : []))).catch(() => null);
  return withRoles(buys, owners);
}

/** Each buy with its filer's role off its filing: the owner whose name matches, else the filing's first owner. Pure. */
export function withRoles(buys: InsiderBuy[], owners: Map<string, { name: string; role: string }[]> | null): InsiderBuy[] {
  if (!owners?.size) return buys;
  return buys.map((b) => {
    const on = b.filing ? owners.get(b.filing) : undefined;
    const role = on?.find((o) => sameName(o.name, b.name))?.role ?? on?.[0]?.role;
    return role ? { ...b, role } : b;
  });
}

/** A filer whose name is a fund or a company, not a person (the test review 1.9b counted people by). */
const ENTITY = /\b(LP|L\.P\.|LLC|L\.L\.C\.|FUND|CAPITAL|PARTNERS|MANAGEMENT|HOLDINGS|TRUST|INC|CORP|LTD|ADVISORS|GROUP|FOUNDATION|PARTNERSHIP|MASTER|OPPORTUNITIES|INVESTMENTS?|VENTURES|COMPANY)\b/i;
export const isEntity = (name: string) => ENTITY.test(name);

/** One buyer: a person, or a fund however many entities it files as. */
export interface InsiderBuyer {
  /** Every filer name that is this buyer, the first as it filed first. */
  names: string[];
  /** Its role off the Form 4, when read. */
  role: string | null;
  /** A fund or a company filing, not a person. */
  entity: boolean;
  /** It buys in the same month every year. */
  routine: boolean;
  buys: InsiderBuy[];
}

/**
 * The window's buys as buyers, not filers. Filers are one buyer when they are on one Form 4, when they report the
 * same purchase (same day, shares and price) and the same holding after it (a joint holding: SMMT's two co-CEOs,
 * June 12 2026, 3,810,000 shares each reported), or when they are funds that bought on the same day at the same
 * price (one manager's vehicles). Pure.
 */
export function buyersOf(buys: InsiderBuy[]): InsiderBuyer[] {
  const names = [...new Set(buys.map((b) => b.name))];
  const parent = new Map(names.map((n) => [n, n]));
  const root = (n: string): string => (parent.get(n) === n ? n : root(parent.get(n)!));
  const join = (a: string, b: string) => {
    const [ra, rb] = [root(a), root(b)];
    if (ra !== rb) parent.set(rb, ra);
  };
  for (let i = 0; i < buys.length; i++) {
    for (let j = i + 1; j < buys.length; j++) {
      const [a, b] = [buys[i], buys[j]];
      if (a.name === b.name) continue;
      const oneFiling = a.filing != null && a.filing === b.filing;
      const samePurchase = a.date === b.date && a.shares === b.shares && a.price === b.price;
      const jointHolding = samePurchase && a.held != null && a.held === b.held;
      const oneFund = isEntity(a.name) && isEntity(b.name) && a.date === b.date && a.price > 0 && a.price === b.price;
      if (oneFiling || jointHolding || oneFund) join(a.name, b.name);
    }
  }
  const groups = new Map<string, InsiderBuyer>();
  for (const b of buys) {
    const key = root(b.name);
    const g = groups.get(key) ?? { names: [], role: null, entity: true, routine: false, buys: [] };
    if (!g.names.includes(b.name)) g.names.push(b.name);
    g.buys.push(b);
    g.role ??= b.role ?? null;
    g.routine ||= b.routine === true;
    groups.set(key, g);
  }
  for (const g of groups.values()) g.entity = g.names.every(isEntity);
  return [...groups.values()];
}

export interface InsiderCluster {
  /** Distinct buyers in the window: a person, or a fund however many entities it files as. */
  buyers: number;
  /** Distinct filers, as Finnhub counts them. */
  filers: number;
  /** The buyers, with role and whether each buys every year. */
  people: InsiderBuyer[];
  names: string[];
  netShares: number;
  /** Lowest price paid in the window — the playbook's stop reference for D9. */
  lowestPrice: number | null;
  buys: InsiderBuy[];
  days: number;
}

export function insiderCluster(buys: InsiderBuy[], days: number, now: Date = new Date()): InsiderCluster {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const inWindow = buys.filter((b) => b.date >= since);
  const names = Array.from(new Set(inWindow.map((b) => b.name)));
  const prices = inWindow.map((b) => b.lowPrice ?? b.price).filter((p) => p > 0);
  const people = buyersOf(inWindow);
  return {
    buyers: people.length,
    filers: names.length,
    people,
    names,
    netShares: inWindow.reduce((s, b) => s + b.shares, 0),
    lowestPrice: prices.length ? Math.min(...prices) : null,
    buys: inWindow,
    days,
  };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const buyWords = (b: InsiderBuy) => `${b.date.slice(5)}, ${b.shares.toLocaleString()} sh${b.price > 0 ? ` @ $${b.price.toFixed(2)}` : ""}`;

/** A buyer in words: who, as what, whether it buys that month every year, and its buys (a joint purchase once). */
function buyerWords(g: InsiderBuyer): string {
  const keys = new Set<string>();
  const buys: InsiderBuy[] = [];
  for (const b of g.buys) {
    const k = `${b.date}|${b.shares}|${b.price}`;
    if (keys.has(k)) continue;
    keys.add(k);
    buys.push(b);
  }
  const routine = g.buys.find((b) => b.routine);
  const who = [
    g.names.join(" and "),
    g.names.length > 1 ? (g.entity ? `one fund filing as ${g.names.length}` : "one purchase reported by each") : null,
    g.role ?? "role not read",
    routine ? `buys in ${MONTHS[Number(routine.date.slice(5, 7)) - 1]} every year` : null,
  ].filter(Boolean);
  const shown = buys.slice(0, 3).map(buyWords).join("; ");
  return `${who.join(", ")} (${shown}${buys.length > 3 ? `; +${buys.length - 3} more` : ""})`;
}

/**
 * One sentence naming the buyers — the fired fact and the Writer's data block both use it. It counts buyers, says
 * the filers when they differ, and gives each buyer's role and whether it buys in that month every year.
 */
export function describeCluster(c: InsiderCluster): string {
  if (c.buyers === 0) return `No open-market insider buying in the last ${c.days} days.`;
  const list = c.people.slice(0, 6).map(buyerWords).join("; ");
  const filers = c.filers !== c.buyers ? ` (${c.filers} filers)` : "";
  return (
    `${c.buyers} insider${c.buyers === 1 ? "" : "s"}${filers} bought on the open market in the last ${c.days} days: ${list}` +
    (c.people.length > 6 ? `; +${c.people.length - 6} more` : "") +
    (c.lowestPrice != null ? `. Lowest price paid $${c.lowestPrice.toFixed(2)}.` : ".")
  );
}
