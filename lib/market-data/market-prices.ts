/**
 * The whole market's daily prices: what each evening's fill asks Alpaca for,
 * and the store. The job is lib/inngest/functions/market-prices.ts; the list
 * of stocks is stock-list.ts. Review 5.9-1.
 *
 * One rule: every stock's stored days are one split-adjusted series ending at
 * the last completed session. A stock with nothing stored gets about 13
 * months (a 200-day average that can be checked for rising, and the 52-week
 * high); a stock with days stored gets everything from its last stored day
 * on (that day again, in case the vendor corrected it), so a missed night
 * heals itself the next; a stock whose stored days no longer match the
 * vendor's adjusted ones (a split since they were fetched) gets its whole
 * history again.
 */

import { prisma } from "@/lib/prisma";
import type { DailyBar } from "@/lib/market-data/price-structure";
import type { Listing } from "@/lib/market-data/stock-list";

/** Calendar days of history kept and first fetched: about 13 months. */
export const HISTORY_DAYS = 400;

/** How far a stored close may sit from the vendor's adjusted close on the same day before the history is fetched again. */
export const ADJUSTED_TOLERANCE = 0.005;

/** YYYY-MM-DD, `days` calendar days before `date` (YYYY-MM-DD). */
export function daysBefore(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** New York's calendar date for an instant (YYYY-MM-DD). */
export function nyDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export interface FillPlan {
  /** Symbols to fetch from `HISTORY_DAYS` back, whatever is stored replaced. */
  full: string[];
  /** Symbols to bring up to date, and the day to fetch from (the oldest of their last stored days). */
  catchUp: string[];
  catchUpFrom: string | null;
}

/** A stock whose last stored day is this many days behind the batch's newest is fetched whole, so one halted stock never drags its batch's catch-up back. */
export const CATCH_UP_MAX_DAYS = 10;

/**
 * Which symbols of one batch need their whole history and which only the days
 * since their last stored one. `lastStored` is each symbol's latest stored
 * date (absent = nothing stored); `refetch` are symbols whose history no
 * longer matches the vendor's adjusted series. A last stored day older than
 * the history window, or CATCH_UP_MAX_DAYS behind the batch's newest, is a
 * full fetch: the catch-up is one request from the oldest last day, and a
 * stock that stopped trading would otherwise widen it for every stock beside it.
 */
export function planFill(symbols: string[], lastStored: Map<string, string>, refetch: Set<string>, today: string): FillPlan {
  const firstDay = daysBefore(today, HISTORY_DAYS);
  let newest: string | null = null;
  for (const s of symbols) {
    const last = lastStored.get(s);
    if (last && (newest == null || last > newest)) newest = last;
  }
  const staleBefore = newest ? daysBefore(newest, CATCH_UP_MAX_DAYS) : firstDay;
  const full: string[] = [];
  const catchUp: string[] = [];
  let catchUpFrom: string | null = null;
  for (const s of symbols) {
    const last = lastStored.get(s);
    if (!last || refetch.has(s) || last < firstDay || last < staleBefore) {
      full.push(s);
      continue;
    }
    catchUp.push(s);
    if (catchUpFrom == null || last < catchUpFrom) catchUpFrom = last;
  }
  return { full, catchUp, catchUpFrom };
}

/**
 * Does the stored series still match the vendor's split-adjusted one? Any
 * shared day whose close differs by more than ADJUSTED_TOLERANCE means a
 * split (or another adjustment) since it was stored. No shared day = no
 * evidence of a change.
 */
export function storedMatches(stored: { date: string; close: number }[], fresh: { date: string; close: number }[]): boolean {
  const byDate = new Map(fresh.map((b) => [b.date, b.close]));
  for (const s of stored) {
    const f = byDate.get(s.date);
    if (f == null || !(f > 0)) continue;
    if (Math.abs(s.close / f - 1) > ADJUSTED_TOLERANCE) return false;
  }
  return true;
}

// ── The store ────────────────────────────────────────────────────────────

const WRITE_CHUNK = 5_000;

/** Some stocks' caps on the list, written over what is stored: one statement per 1,000 rows. `seenOn` is the session whose close the caps are at. */
export async function saveListings(listings: Listing[], seenOn: string): Promise<void> {
  for (let i = 0; i < listings.length; i += 1_000) {
    const chunk = listings.slice(i, i + 1_000);
    await prisma.$executeRawUnsafe(
      `INSERT INTO "StockListing" ("symbol", "marketCap", "seenOn")
       SELECT s, m, $3 FROM unnest($1::text[], $2::float8[]) AS t(s, m)
       ON CONFLICT ("symbol") DO UPDATE SET "marketCap" = EXCLUDED."marketCap", "seenOn" = EXCLUDED."seenOn"`,
      chunk.map((l) => l.symbol),
      chunk.map((l) => l.marketCap),
      seenOn,
    );
  }
}

/**
 * Each stock's stored cap moved to its newest stored close: the cap times that
 * close over the one on the session the cap was saved at (`seenOn`). The closes
 * are one split-adjusted series, so a split changes nothing. A cap with no
 * close to move it by stays; a stock never on the list has none, and is in
 * `added`. `session` is the newest close's date, to save them under: not the
 * day of the run, whose close isn't in yet when the job is run by hand before
 * the bell. Run twice on one evening it gives the same caps.
 */
export async function movedCaps(symbols: string[]): Promise<{ session: string | null; listings: Listing[]; added: string[] }> {
  const rows = await prisma.$queryRawUnsafe<{ symbol: string; marketCap: number | null; was: number | null; now: number | null; date: string | null }[]>(
    `SELECT l."symbol", l."marketCap", w."close" AS was, n."close" AS now, n."date" FROM "StockListing" l
       LEFT JOIN LATERAL (SELECT "close" FROM "DailyPrice" WHERE "ticker" = l."symbol" AND "date" <= l."seenOn" ORDER BY "date" DESC LIMIT 1) w ON true
       LEFT JOIN LATERAL (SELECT "close", "date" FROM "DailyPrice" WHERE "ticker" = l."symbol" ORDER BY "date" DESC LIMIT 1) n ON true
     WHERE l."symbol" = ANY($1::text[])`,
    symbols,
  );
  const stored = new Map(rows.map((r) => [r.symbol, r]));
  const listings = symbols.map((symbol) => {
    const r = stored.get(symbol);
    const cap = r?.marketCap ?? null;
    return { symbol, marketCap: cap != null && r?.was && r.now ? (cap * r.now) / r.was : cap };
  });
  const session = rows.reduce<string | null>((last, r) => (r.date && (!last || r.date > last) ? r.date : last), null);
  return { session, listings, added: symbols.filter((s) => !stored.has(s)) };
}

/** The list as the last night it was written left it: the fill's list when tonight's can't be read. Empty when none was ever written. */
export async function storedList(): Promise<{ symbols: string[]; seenOn: string | null }> {
  const latest = await prisma.stockListing.aggregate({ _max: { seenOn: true } });
  const seenOn = latest._max.seenOn;
  if (!seenOn) return { symbols: [], seenOn: null };
  const rows = await prisma.stockListing.findMany({ where: { seenOn }, select: { symbol: true } });
  return { symbols: rows.map((r) => r.symbol).sort(), seenOn };
}

/** Each symbol's latest stored date. */
export async function lastStoredDates(symbols: string[]): Promise<Map<string, string>> {
  if (symbols.length === 0) return new Map();
  const rows = await prisma.$queryRawUnsafe<{ ticker: string; last: string }[]>(
    `SELECT "ticker", max("date") AS last FROM "DailyPrice" WHERE "ticker" = ANY($1::text[]) GROUP BY "ticker"`,
    symbols,
  );
  return new Map(rows.map((r) => [r.ticker, r.last]));
}

/** Stored closes for some symbols on and after a date. */
export async function storedCloses(symbols: string[], from: string): Promise<Map<string, { date: string; close: number }[]>> {
  const out = new Map<string, { date: string; close: number }[]>();
  if (symbols.length === 0) return out;
  const rows = await prisma.dailyPrice.findMany({
    where: { ticker: { in: symbols }, date: { gte: from } },
    select: { ticker: true, date: true, close: true },
  });
  for (const r of rows) {
    const list = out.get(r.ticker) ?? [];
    list.push({ date: r.date, close: r.close });
    out.set(r.ticker, list);
  }
  return out;
}

/** Write bars over what is stored on the same days; `replace` symbols lose every stored day first. */
export async function saveBars(bars: Record<string, DailyBar[]>, replace: string[] = []): Promise<number> {
  const rows: { ticker: string; bar: DailyBar }[] = [];
  for (const [ticker, list] of Object.entries(bars)) for (const bar of list) rows.push({ ticker, bar });
  // Only a symbol that came back is cleared: a vendor gap never empties a
  // stock's history. A write that fails after the clear leaves the stock with
  // nothing stored, which the next evening fills whole.
  const cleared = replace.filter((s) => (bars[s]?.length ?? 0) > 0);
  if (cleared.length > 0) await prisma.dailyPrice.deleteMany({ where: { ticker: { in: cleared } } });
  for (let i = 0; i < rows.length; i += WRITE_CHUNK) {
    const chunk = rows.slice(i, i + WRITE_CHUNK);
    await prisma.$executeRawUnsafe(
      `INSERT INTO "DailyPrice" ("ticker", "date", "open", "high", "low", "close", "volume")
       SELECT * FROM unnest($1::text[], $2::text[], $3::float8[], $4::float8[], $5::float8[], $6::float8[], $7::float8[])
       ON CONFLICT ("ticker", "date") DO UPDATE SET "open" = EXCLUDED."open", "high" = EXCLUDED."high",
         "low" = EXCLUDED."low", "close" = EXCLUDED."close", "volume" = EXCLUDED."volume"`,
      chunk.map((r) => r.ticker),
      chunk.map((r) => r.bar.date),
      chunk.map((r) => r.bar.open),
      chunk.map((r) => r.bar.high),
      chunk.map((r) => r.bar.low),
      chunk.map((r) => r.bar.close),
      chunk.map((r) => r.bar.volume),
    );
  }
  return rows.length;
}

/** Days older than the history window go. */
export async function pruneOldDays(today: string): Promise<number> {
  const { count } = await prisma.dailyPrice.deleteMany({ where: { date: { lt: daysBefore(today, HISTORY_DAYS) } } });
  return count;
}
