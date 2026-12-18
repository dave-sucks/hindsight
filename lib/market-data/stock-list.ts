/**
 * The whole market's stock list, from Nasdaq's website screener JSON (no key;
 * the same site as street-consensus.ts, so the same browser User-Agent). One
 * call returns every US listing (7,334 on 2026-12-07). This file is the call,
 * the parser and which listings count as a common stock; the store is
 * market-prices.ts. Review 5.9-1.
 *
 * The sector and industry words are Nasdaq's, kept only as hints: a stock's
 * sector in Hindsight is its GICS sector (lib/universe/stock-gics.ts).
 */

const URL = "https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=10000&download=true";

/** The reply is one 7,000-row JSON body; the site is slow some evenings (Dec 17: three 30-second timeouts). */
const NASDAQ_TIMEOUT_MS = 60_000;

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json",
};

export interface Listing {
  /** Alpaca's spelling: a share class is BRK.B, never Nasdaq's BRK/B. */
  symbol: string;
  name: string;
  /** Dollars, or null when Nasdaq has none. */
  marketCap: number | null;
  vendorSector: string | null;
  vendorIndustry: string | null;
  ipoYear: number | null;
}

/** Nasdaq's raw rows. Throws on a non-200, a timeout or a reply without rows. */
export async function fetchNasdaqListings(): Promise<unknown[]> {
  const res = await fetch(URL, { headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(NASDAQ_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`nasdaq screener HTTP ${res.status}`);
  const body = (await res.json()) as { data?: { rows?: unknown } };
  const rows = body?.data?.rows;
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("nasdaq screener: no rows");
  return rows;
}

// A listing that is not a company's common stock, by its name: a SPAC's
// warrants, units and rights; preferreds, notes and baby bonds (a coupon rate
// in the name); a depositary share on a preferred; a closed-end fund. "American Depositary
// Shares" (ADRs) and a partnership's common units are stocks.
const NOT_A_STOCK = [
  /\bwarrants?\b/i,
  /\brights?\b/i,
  /\d(\.\d+)?\s*%/,
  /\bnotes?\b[^]*\bdue\b/i,
  /\bdebentures?\b/i,
  /\bpreferred (stock|shares)\b/i,
  /\bperpetual\b/i,
  /\bfunds?\b/i,
];
const UNITS = /\bunits?\b/i;
const PARTNERSHIP_UNITS = /\b(common units|partnership units|l\.?p\.?|limited partnership)\b/i;
const DEPOSITARY = /\bdepositary shares?\b/i;
const ADR = /\bamerican depositary\b/i;

/** Is this listing a company's common stock (or an ADR, or a partnership's units)? */
export function isCommonStock(symbol: string, name: string): boolean {
  if (!symbol || symbol.includes("^")) return false;
  if (NOT_A_STOCK.some((re) => re.test(name))) return false;
  if (UNITS.test(name) && !PARTNERSHIP_UNITS.test(name)) return false;
  if (DEPOSITARY.test(name) && !ADR.test(name)) return false;
  return true;
}

function numberOrNull(v: unknown): number | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const n = Number(String(v).replace(/[$,]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function wordOrNull(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Nasdaq's rows → the common stocks on the list, in Alpaca's spelling. A malformed row is skipped. */
export function parseListings(rows: unknown[]): Listing[] {
  const out: Listing[] = [];
  const seen = new Set<string>();
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const symbol = typeof r.symbol === "string" ? r.symbol.trim().toUpperCase().replace("/", ".") : "";
    const name = typeof r.name === "string" ? r.name.trim() : "";
    if (!symbol || !name || !isCommonStock(symbol, name) || seen.has(symbol)) continue;
    seen.add(symbol);
    const ipo = numberOrNull(r.ipoyear);
    out.push({
      symbol,
      name,
      marketCap: numberOrNull(r.marketCap),
      vendorSector: wordOrNull(r.sector),
      vendorIndustry: wordOrNull(r.industry),
      ipoYear: ipo != null && Number.isInteger(ipo) ? ipo : null,
    });
  }
  return out;
}

/**
 * The market-cap floor the list follows: the lowest `marketCapMin` among the
 * analysts, or none (null) when any analyst has none, or there are no analysts.
 * The table covers every stock any analyst could buy.
 */
export function marketCapFloor(floors: (number | bigint | null)[]): number | null {
  if (floors.length === 0 || floors.some((f) => f == null)) return null;
  return Math.min(...floors.map((f) => Number(f)));
}

/** The listings at or above the floor; with a floor, one with no market cap is left out. */
export function inUniverse(listings: Listing[], floor: number | null): Listing[] {
  if (floor == null) return listings;
  return listings.filter((l) => l.marketCap != null && l.marketCap >= floor);
}
