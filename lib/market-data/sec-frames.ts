/**
 * The reader and store for each company's reported figures (review 5.9-1):
 * the SEC's XBRL frames, one call per concept per period, each returning that
 * figure for every filer. A frame's figures are written over its stored ones
 * (`CompanyPeriod`), one row per stock per frame; the maths is
 * company-figures.ts. Run by the market-prices job each evening.
 *
 * SEC's fair-access rules: at most 10 requests a second and a User-Agent
 * naming a real contact (secUserAgent). Calls here are one at a time, at
 * least 125 ms apart.
 */

import { prisma } from "@/lib/prisma";
import { loadCompanyList, secUserAgent } from "@/lib/market-data/sec-filings";
import { framesFor, frameUrlsFor, periodsFromFrame, type CompanyPeriodValues, type FrameRow } from "@/lib/market-data/company-figures";

const GAP_MS = 125;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One concept's frame: its rows, an empty list when the SEC has no frame for
 * it (404: nobody filed that concept for that period). Throws on any other
 * failure, so a frame that couldn't be read keeps its stored rows.
 */
async function readConceptFrame(concept: string, unit: string, period: string): Promise<FrameRow[]> {
  const url = `https://data.sec.gov/api/xbrl/frames/us-gaap/${concept}/${unit}/${period}.json`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      headers: { "User-Agent": secUserAgent(), Accept: "application/json" },
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    });
    if (res.status === 404) return [];
    if (res.ok) return ((await res.json()) as { data?: FrameRow[] }).data ?? [];
    // SEC answers a burst with 429 or 503 for a moment; wait and try twice more.
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await sleep(2_000 * (attempt + 1));
      continue;
    }
    throw new Error(`SEC frame ${concept}/${period} returned ${res.status}`);
  }
}

/** Every concept's reply for one frame (a quarter or a year), read one call at a time. */
export async function readFrame(frame: string): Promise<Map<string, FrameRow[]>> {
  const replies = new Map<string, FrameRow[]>();
  for (const { figure, concept, period } of frameUrlsFor(frame)) {
    replies.set(concept, await readConceptFrame(concept, figure.unit, period));
    await sleep(GAP_MS);
  }
  return replies;
}

/** Each CIK's tickers among `symbols` (SEC writes BRK-B; the list stores BRK.B). Null when the SEC's company list can't be read. */
export async function tickersByCik(symbols: readonly string[]): Promise<Map<number, string[]> | null> {
  const list = await loadCompanyList();
  if (!list) return null;
  const wanted = new Set(symbols);
  const out = new Map<number, string[]>();
  for (const c of list.byTicker.values()) {
    const ticker = c.ticker.replace(/-/g, ".");
    if (!wanted.has(ticker)) continue;
    const cik = Number(c.cik);
    out.set(cik, [...(out.get(cik) ?? []), ticker]);
  }
  return out;
}

/**
 * Read one frame and write its figures over the stored ones for the stocks
 * in `byCik`. Returns how many stocks got a row.
 */
export async function refreshFrame(frame: string, byCik: ReadonlyMap<number, string[]>): Promise<number> {
  const periods = periodsFromFrame(frame, await readFrame(frame));
  const data: ({ ticker: string; cik: number } & CompanyPeriodValues)[] = [];
  for (const [cik, values] of periods) for (const ticker of byCik.get(cik) ?? []) data.push({ ticker, cik, ...values });
  // 14 columns a row: 2,000 rows keeps a statement under Postgres's 65,535 parameters.
  const writes = [];
  for (let i = 0; i < data.length; i += 2_000) writes.push(prisma.companyPeriod.createMany({ data: data.slice(i, i + 2_000) }));
  await prisma.$transaction([prisma.companyPeriod.deleteMany({ where: { frame } }), ...writes]);
  return data.length;
}

/** Drop the frames no longer read (older than the window). */
export async function pruneOldFrames(today: string): Promise<number> {
  const { quarters, years } = framesFor(today);
  const { count } = await prisma.companyPeriod.deleteMany({ where: { frame: { notIn: [...quarters, ...years] } } });
  return count;
}

/** The stored periods for some stocks; with `through`, only periods ended by that day. */
export async function storedPeriods(symbols: string[], through?: string): Promise<Map<string, CompanyPeriodValues[]>> {
  const out = new Map<string, CompanyPeriodValues[]>();
  if (symbols.length === 0) return out;
  const rows = await prisma.companyPeriod.findMany({
    where: { ticker: { in: symbols }, ...(through ? { end: { lte: through } } : {}) },
    omit: { cik: true, fetchedAt: true },
  });
  for (const { ticker, ...values } of rows) out.set(ticker, [...(out.get(ticker) ?? []), values]);
  return out;
}
