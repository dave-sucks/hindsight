/**
 * The whole market's stock list: every company's common stock Alpaca lists on
 * a US exchange. This file is which of Alpaca's assets count, and what
 * Finnhub's company profile says a stock is worth; the store is
 * market-prices.ts, the call for the list getStockAssets (lib/alpaca.ts).
 *
 * Nobody we hold a plan with sends the whole market's caps in one call, so a
 * stock's cap is the stored one moved by our own prices each evening
 * (movedCaps, market-prices.ts), and one stock in twenty is asked of Finnhub
 * again each evening, for the shares issued, bought back or merged in since.
 */

import type { AlpacaAsset } from "@/lib/alpaca";
import { finnhub } from "@/lib/agent/research-helpers";

export interface Listing {
  symbol: string;
  /** Dollars, or null when nobody has said. */
  marketCap: number | null;
}

/** Where a company's stock lists. Alpaca's ARCA is funds, its OTC isn't an exchange. */
const EXCHANGES = new Set(["NYSE", "NASDAQ", "AMEX", "BATS"]);

// A listing that is not a company's common stock: by its symbol, a preferred,
// warrant, unit or right; by its name, a SPAC's warrants, units and rights,
// notes and baby bonds (a coupon rate in the name), a preferred or a
// depositary share on one, a fund. "American Depositary Shares" (ADRs), on a
// preferred too (Bradesco's), and a partnership's common units are stocks.
const NOT_A_STOCK_SYMBOL = /\.(PR[A-Z]*|WS[A-Z]*|U|RT?)$/;
const NOT_A_STOCK = [
  /\bwarrants?\b/i,
  /\brights?\b/i,
  /\d(\.\d+)?\s*%/,
  /\bnotes?\b[^]*\bdue\b/i,
  /\bdebentures?\b/i,
  /\bperpetual\b/i,
  /\bfunds?\b/i,
  /\bET[FN]s?\b/,
];
const UNITS = /\bunits?\b/i;
const PARTNERSHIP_UNITS = /\b(common units|partnership units|l\.?p\.?|limited partnership)\b/i;
const PREFERRED_OR_DEPOSITARY = /\b(preferred (stock|shares)|depositary shares?)\b/i;
// No word boundary before it: Alpaca runs some names together ("Banco de ChileAmerican Depositary Shares").
const ADR = /american depositary/i;

/** Is this listing a company's common stock (or an ADR, or a partnership's units)? */
export function isCommonStock(symbol: string, name: string): boolean {
  if (!symbol || NOT_A_STOCK_SYMBOL.test(symbol)) return false;
  if (NOT_A_STOCK.some((re) => re.test(name))) return false;
  if (UNITS.test(name) && !PARTNERSHIP_UNITS.test(name)) return false;
  return ADR.test(name) || !PREFERRED_OR_DEPOSITARY.test(name);
}

/**
 * Alpaca's assets → the common stocks, by symbol. `inSec` is whether the SEC's
 * company list has the ticker: a fund isn't on it, whatever its name (QQQ),
 * and neither are the few banks that report to their bank's regulator instead
 * (TOWN), whose names say Common Stock.
 */
export function commonStocks(assets: AlpacaAsset[], inSec: (symbol: string) => boolean): string[] {
  const out = new Set<string>();
  for (const { symbol, name, exchange } of assets) {
    if (!EXCHANGES.has(exchange) || !isCommonStock(symbol, name)) continue;
    if (inSec(symbol) || /\bcommon stock\b/i.test(name)) out.add(symbol);
  }
  return [...out].sort();
}

// ── The caps asked of Finnhub ───────────────────────────────────────────────

/** Every stock is asked once in this many weekday evenings: about 280 stocks an evening. */
export const CAP_EVENINGS = 20;

/** The stocks whose cap is asked this evening: one in twenty, each on its own evening whatever else joins the list. */
export function capsDueOn(symbols: string[], today: string): string[] {
  const day = Date.parse(`${today}T12:00:00Z`) / 86_400_000;
  // 1970-01-01 was a Thursday: count whole weeks from a Monday, five evenings each.
  const sinceMonday = Math.floor(day) + 3;
  const evening = Math.floor(sinceMonday / 7) * 5 + Math.min(sinceMonday % 7, 4);
  const slot = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9_973, 0) % CAP_EVENINGS;
  return symbols.filter((s) => slot(s) === evening % CAP_EVENINGS);
}

/** What Finnhub says a stock is worth, in dollars, and the price its cap was worked out at (its cap over its shares). */
export interface FinnhubCap {
  symbol: string;
  marketCap: number;
  price: number;
}

/**
 * One company profile → its cap, or null when it isn't this listing's. Asked
 * for a foreign company's US shares, Finnhub answers for the home listing, its
 * cap in the home currency (TSM as 2330.TW in Taiwan dollars) and its currency
 * field no guide (ENIC's says USD on a cap in Chilean pesos): only an answer
 * under the ticker asked is in dollars.
 */
export function capFromProfile(symbol: string, profile: unknown): FinnhubCap | null {
  const p = profile as { ticker?: unknown; marketCapitalization?: unknown; shareOutstanding?: unknown } | null;
  if (!p || p.ticker !== symbol) return null;
  const { marketCapitalization: cap, shareOutstanding: shares } = p;
  if (typeof cap !== "number" || typeof shares !== "number" || !(cap > 0) || !(shares > 0)) return null;
  return { symbol, marketCap: cap * 1e6, price: cap / shares };
}

/** 40 calls a minute of the plan's 60: chat and the runs share the key. */
const ASK_GAP_MS = 1_500;

/** Ask Finnhub for some stocks' caps, one at a time; one it has no answer for is left out. */
export async function askCaps(symbols: string[], gapMs = ASK_GAP_MS): Promise<FinnhubCap[]> {
  const out: FinnhubCap[] = [];
  for (const [i, symbol] of symbols.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, gapMs));
    const cap = capFromProfile(symbol, (await finnhub(`/stock/profile2?symbol=${encodeURIComponent(symbol)}`, 1)).data);
    if (cap) out.push(cap);
  }
  return out;
}

type Closes = ReadonlyMap<string, { date: string; close: number }[]>;

/**
 * The session Finnhub's caps are from: the one whose stored close is the price
 * most of them were worked out at. Finnhub doesn't say, and its caps can be a
 * session behind ours. The newest on a tie; null when no price matches one.
 */
export function sessionOf(caps: FinnhubCap[], closes: Closes): string | null {
  const votes = new Map<string, number>();
  for (const { symbol, price } of caps)
    for (const { date, close } of closes.get(symbol) ?? []) if (Math.abs(price / close - 1) < 0.002) votes.set(date, (votes.get(date) ?? 0) + 1);
  return [...votes].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0] ?? null;
}

/** Finnhub's caps brought from their own session to each stock's newest stored close; one without a close that session is left out. */
export function capsTonight(caps: FinnhubCap[], closes: Closes): { session: string | null; listings: Listing[] } {
  const session = sessionOf(caps, closes);
  const listings = caps.flatMap(({ symbol, marketCap }) => {
    const own = closes.get(symbol) ?? [];
    const then = own.find((c) => c.date === session);
    const newest = own.reduce<{ date: string; close: number } | null>((a, c) => (a == null || c.date > a.date ? c : a), null);
    return then && newest && then.close > 0 ? [{ symbol, marketCap: (marketCap * newest.close) / then.close }] : [];
  });
  return { session, listings };
}
