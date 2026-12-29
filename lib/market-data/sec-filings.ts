/**
 * SEC filings — what a company told the SEC, read live off EDGAR.
 *
 * The same shape as the earnings calendar (docs/plans/SEC_FILINGS.md):
 * nothing is stored, EDGAR is the database, and one reader feeds the
 * filing trigger and the agent tool (`get_sec_filings`).
 *
 * A filing is an event with a code. Every 8-K carries SEC item codes — a
 * fixed government list (`5.02` an officer leaving or joining, `4.02` past
 * financials can't be relied on). The code IS the event; no AI classifies
 * it. The tier table below decides how urgent a review it deserves. It lives
 * here, in code, so no prompt has to memorize the codes.
 *
 * Three EDGAR endpoints:
 *   • full-text search (efts.sec.gov) — every filing for a list of companies
 *     over a date range, with item codes, in ONE call. The evaluator's read.
 *   • a company's own filing list (data.sec.gov/submissions) — the same
 *     filings, one call a company, from another SEC service. Read for the
 *     companies a search names when the search won't answer.
 *   • the company list (sec.gov/files/company_tickers_exchange.json) —
 *     ticker, CIK, name, exchange; changes a few times a year; held a day.
 *
 * SEC's fair-access rules: ≤ 10 requests a second, and a User-Agent naming
 * a real contact. The evaluator makes one search call per pass.
 */

import {
  atLeastTier,
  classifyFiling,
  isCountedAmendment,
  planSearch,
  WATCHED_FORMS,
  type SecFiling,
} from "./sec-events";

export type { SecFiling, FilingTier } from "./sec-events";

// ── EDGAR ───────────────────────────────────────────────────────────────────

/**
 * SEC requires a User-Agent with a real contact address. Set
 * SEC_CONTACT_EMAIL in the environment; the fallback is the address the
 * old tool used, which SEC may throttle.
 */
export function secUserAgent(): string {
  const email = process.env.SEC_CONTACT_EMAIL?.trim();
  return `Hindsight Research ${email || "research@hindsight.app"}`;
}

/** Days of filings the evaluator reads. Covers a Friday-evening filing on a Monday open. */
export const SEC_LOOKBACK_DAYS = 4;

/** One listed company, as SEC's company list has it. */
export interface SecCompany {
  cik: string;
  ticker: string;
  name: string;
  /** "Nasdaq" | "NYSE" | "OTC" | "CBOE" | null */
  exchange: string | null;
}

export interface CompanyList {
  byTicker: Map<string, SecCompany>;
  /** The company's first-listed ticker — its common stock, in SEC's order. */
  byCik: Map<string, SecCompany>;
}

let listCache: { at: number; list: CompanyList } | null = null;
const DAY_MS = 86_400_000;

/**
 * SEC's company list — ticker, CIK, name, exchange — held in memory for a
 * day; null when SEC can't be reached. One download serves the evaluator,
 * `get_sec_filings`, the report days and the Writer's insider loader, which each used to fetch a
 * copy on every call.
 */
export async function loadCompanyList(now = Date.now()): Promise<CompanyList | null> {
  if (listCache && now - listCache.at < DAY_MS) return listCache.list;
  try {
    // Not a live value — the list changes a few times a year — so the data
    // cache may hold it for a day across cold starts.
    const res = await fetch("https://www.sec.gov/files/company_tickers_exchange.json", {
      headers: { "User-Agent": secUserAgent(), Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
      next: { revalidate: 86_400 },
    });
    if (!res.ok) {
      console.error(`[sec-filings] company list returned ${res.status}`);
      return listCache?.list ?? null;
    }
    const body = (await res.json()) as { data?: Array<[number, string, string | null, string | null]> };
    const list: CompanyList = { byTicker: new Map(), byCik: new Map() };
    for (const [cikNum, name, ticker, exchange] of body.data ?? []) {
      if (!ticker) continue;
      const company: SecCompany = {
        cik: String(cikNum).padStart(10, "0"),
        ticker: ticker.toUpperCase(),
        name,
        exchange: exchange ?? null,
      };
      list.byTicker.set(company.ticker, company);
      if (!list.byCik.has(company.cik)) list.byCik.set(company.cik, company);
    }
    listCache = { at: now, list };
    return list;
  } catch (err) {
    console.error("[sec-filings] company list unavailable:", err);
    return listCache?.list ?? null;
  }
}

/** A company's recent filings index on EDGAR, one array per column, newest first. */
export interface RecentFilings {
  form?: string[];
  items?: string[];
  acceptanceDateTime?: string[];
  filingDate?: string[];
  accessionNumber?: string[];
  primaryDocument?: string[];
}

/**
 * A company's recent filings index (data.sec.gov submissions), read by the
 * report days, the Writer's insider loader and the filing search when EDGAR's
 * own search won't answer. Throws when EDGAR can't be
 * read, so a caller says the read failed, never "no filings".
 */
export async function loadRecentFilings(cik: string): Promise<RecentFilings> {
  const res = await fetch(`https://data.sec.gov/submissions/CIK${cik}.json`, {
    headers: { "User-Agent": secUserAgent(), Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`SEC submissions returned ${res.status}`);
  const recent = ((await res.json()) as { filings?: { recent?: RecentFilings } }).filings?.recent;
  if (!recent?.form) throw new Error("no recent filings index");
  return recent;
}

/** A company's SEC industry code (SIC) and its words, from its EDGAR submissions; null when EDGAR has none. */
export async function loadCompanySic(cik: string): Promise<{ sic: string; description: string } | null> {
  const res = await fetch(`https://data.sec.gov/submissions/CIK${cik}.json`, {
    headers: { "User-Agent": secUserAgent(), Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`SEC submissions returned ${res.status}`);
  const body = (await res.json()) as { sic?: string; sicDescription?: string };
  return body.sic ? { sic: body.sic, description: body.sicDescription ?? "" } : null;
}

/** Test seam — drop the in-memory company list. */
export function __resetCikCache(): void {
  listCache = null;
}

interface EftsHit {
  _id: string;
  _source: {
    ciks?: string[];
    display_names?: string[];
    form?: string;
    root_forms?: string[];
    items?: string[];
    adsh?: string;
    file_date?: string;
  };
}

/**
 * Is this document an exhibit rather than the filing itself? EDGAR names
 * them `..._ex99-1.htm`, `ex-101.htm`, `exhibit991.htm`.
 */
function isExhibit(doc: string): boolean {
  return /(^|[_\-])ex(hibit)?[-_]?\d/i.test(doc);
}

/** A filing with the company it's about and who else is named on it. */
export interface FoundFiling extends SecFiling {
  companyName: string;
  exchange: string | null;
  /** Everyone else named on the filing — for a 13D, the holder that took the stake. */
  filers: string[];
}

/** "Oasis Management Co Ltd.  (CIK 0001317904)" → "Oasis Management Co Ltd." */
export function plainFilerName(displayName: string): string {
  return displayName
    .replace(/\s*\(CIK \d+\)\s*$/, "")
    .replace(/\s*\([A-Z0-9.,\s-]+\)\s*$/, "")
    .trim();
}

/** One filing of a company's, from a search hit or from the company's own list. */
function foundFiling(company: SecCompany, f: { accession: string; form: string; rootForm: string; items: string[]; filedDate: string; doc: string; filers: string[] }): FoundFiling {
  const { doc, ...rest } = f;
  return {
    ...rest,
    cik: company.cik,
    ticker: company.ticker,
    tier: classifyFiling(f),
    url: `https://www.sec.gov/Archives/edgar/data/${Number(company.cik)}/${f.accession.replace(/-/g, "")}/${doc}`,
    companyName: company.name,
    exchange: company.exchange,
  };
}

/**
 * Turn EDGAR search hits into filings. `about` picks which companies named
 * on a hit the filing is listed under:
 *   • a book or company search lists it under every searched company named
 *     on it (a 13D one book company filed on another shows under both);
 *   • a market search lists it under the FIRST company EDGAR names — for a
 *     13D that's the company the stake is in, the holders follow (checked
 *     2026-09-16: 27 of 27 new stakes on a real page).
 * EDGAR returns one hit per matching document, so a filing can appear more
 * than once; the accession dedupes it, and the link prefers the filing
 * itself over an exhibit. (On the book's last 90 days, all 92 filings came
 * back as a single document — a safety net.)
 */
function parseHits(
  hits: EftsHit[],
  companies: CompanyList,
  about: (ciks: string[]) => string[],
): FoundFiling[] {
  const byKey = new Map<string, { filing: FoundFiling; doc: string }>();
  const order: string[] = [];
  for (const h of hits) {
    const s = h._source;
    const accession = s.adsh ?? h._id.split(":")[0];
    const form = s.form ?? "";
    const rootForm = s.root_forms?.[0] ?? form.replace(/\/A$/, "");
    const items = s.items ?? [];
    const doc = h._id.split(":")[1] ?? "";
    const ciks = s.ciks ?? [];
    for (const cik of about(ciks)) {
      const company = companies.byCik.get(cik);
      if (!company || !accession || !s.file_date) continue;
      const key = `${cik}:${accession}`;
      const held = byKey.get(key);
      // Same filing seen again: keep it once, and link the filing itself
      // rather than one of its exhibits.
      if (held && !(isExhibit(held.doc) && !isExhibit(doc))) continue;
      if (!held) order.push(key);
      const names = s.display_names ?? [];
      byKey.set(key, {
        doc,
        filing: foundFiling(company, {
          accession,
          form,
          rootForm,
          items,
          filedDate: s.file_date,
          doc,
          filers: names
            .filter((_, i) => ciks[i] !== cik)
            .map(plainFilerName)
            .filter(Boolean),
        }),
      });
    }
  }
  return order.map((k) => byKey.get(k)!.filing);
}

/**
 * Book-search parse, kept for callers that map by ticker. Lists a filing
 * under every company in `tickerByCik` named on it.
 */
export function parseSearchHits(hits: EftsHit[], tickerByCik: Map<string, string>): SecFiling[] {
  const companies: CompanyList = { byTicker: new Map(), byCik: new Map() };
  for (const [cik, ticker] of tickerByCik) {
    companies.byCik.set(cik, { cik, ticker, name: ticker, exchange: null });
  }
  return parseHits(hits, companies, (ciks) => ciks.filter((c) => tickerByCik.has(c))).map(
    ({ companyName: _n, exchange: _e, filers: _f, ...f }) => f,
  );
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * One search request, tried again on a server error or throttle: after 1
 * second, then after 5 more. EDGAR's search returns an intermittent 500
 * (measured 2026-09-15: the same 45-day query failed, then passed). From
 * Dec 2 to 9, 2026, eight company searches failed both tries one second
 * apart while the same runs' searches a minute later passed: the blip
 * outlasts one second, so the last try waits longer.
 */
async function searchOnce(url: string): Promise<Response> {
  const get = () =>
    fetch(url, {
      headers: { "User-Agent": secUserAgent(), Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  let res = await get();
  for (const wait of RETRY_WAITS_MS) {
    if (res.status < 500 && res.status !== 429) return res;
    await new Promise((r) => setTimeout(r, wait));
    res = await get();
  }
  return res;
}

/** The waits before each retry. Test seam: `__setRetryDelay`. */
let RETRY_WAITS_MS = [1_000, 5_000];
export function __setRetryDelay(ms: number): void {
  RETRY_WAITS_MS = RETRY_WAITS_MS.map(() => ms);
}

/** Space between search pages — well inside SEC's 10 requests a second. */
let PAGE_GAP_MS = 150;
export function __setPageGap(ms: number): void {
  PAGE_GAP_MS = ms;
}

const PAGE = 100;

/** Pages read per search before stopping and saying so. */
export const BOOK_PAGE_CAP = 3;
export const MARKET_PAGE_CAP = 10;

export interface FilingSearch {
  /** The companies to search. Absent = the whole market. */
  tickers?: string[];
  /** EDGAR form names — "8-K", "SCHEDULE 13D", "NT 10-Q", "424B5", "10-K"… */
  forms?: string[];
  /** 8-K item codes — "5.02", "4.02"… */
  items?: string[];
  /** Only filings at least this serious. */
  tier?: "RED" | "MATERIAL";
  /** Used when no forms, items or tier are named. */
  defaultForms?: string[];
  days: number;
  now: Date;
  /** Keep amended 13Ds, 424B5s and S-3s (amended 8-Ks are always kept). */
  includeAmendments?: boolean;
  /** Pages per EDGAR search. Defaults: 3 for companies, 10 for the market. */
  maxPages?: number;
}

export interface FilingResults {
  /** Newest first. */
  filings: FoundFiling[];
  /** How many filings EDGAR matched, before our filters. */
  matched: number;
  /** EDGAR matched more than was read — the oldest in the window weren't seen. */
  truncated: boolean;
  /** Filings read but left out, and why. */
  dropped: { amended: number; notTheItem: number; belowTier: number };
  /** Tickers asked for that SEC's company list doesn't have. */
  unknownTickers: string[];
  /** Why nothing could be read, in words. Absent when the read worked. */
  error?: string;
}

const noResults = (error?: string, unknownTickers: string[] = []): FilingResults => ({
  filings: [],
  matched: 0,
  truncated: false,
  dropped: { amended: 0, notTheItem: 0, belowTier: 0 },
  unknownTickers,
  ...(error ? { error } : {}),
});

/** One question of a search: the forms and, for an item search, the 8-K codes. */
interface Ask {
  forms: string[];
  items?: string[];
}

/** What one read found for an ask, before our own filters. */
interface AskRead {
  ask: Ask;
  filings: FoundFiling[];
  /** How many filings EDGAR matched; more than were read when the page cap was hit. */
  matched: number;
  truncated: boolean;
}

interface DateSpan {
  start: string;
  end: string;
}

/** The asks put to EDGAR's search, pages one after another. Throws when it won't answer. */
async function readSearch(asks: Ask[], { start, end }: DateSpan, companies: CompanyList, ciks: string[] | null, cap: number): Promise<AskRead[]> {
  const about = ciks
    ? (named: string[]) => named.filter((c) => ciks.includes(c))
    : (named: string[]) => named.slice(0, 1);
  const reads: AskRead[] = [];
  let first = true;
  for (const ask of asks) {
    const text = ask.items?.map((i) => `"Item ${i}"`).join(" OR ");
    const filings: FoundFiling[] = [];
    let read = 0;
    let total = 0;
    for (let page = 0; page < cap; page++) {
      if (!first) await new Promise((r) => setTimeout(r, PAGE_GAP_MS));
      first = false;
      const url =
        `https://efts.sec.gov/LATEST/search-index?forms=${ask.forms.map(encodeURIComponent).join(",")}` +
        (text ? `&q=${encodeURIComponent(text)}` : "") +
        (ciks ? `&ciks=${ciks.join(",")}` : "") +
        `&dateRange=custom&startdt=${start}&enddt=${end}&from=${page * PAGE}`;
      const res = await searchOnce(url);
      if (!res.ok) throw new Error(`EDGAR search returned ${res.status}`);
      const body = (await res.json()) as { hits?: { hits?: EftsHit[]; total?: { value?: number } } };
      const hits = body.hits?.hits ?? [];
      total = body.hits?.total?.value ?? total;
      read += hits.length;
      filings.push(...parseHits(hits, companies, about));
      if (hits.length < PAGE || read >= total) break;
    }
    reads.push({ ask, filings, matched: total, truncated: read < total });
  }
  return reads;
}

/** Companies whose lists are read at once: with the page gap after each group, inside SEC's 10 requests a second. */
const LISTS_AT_ONCE = 4;

/**
 * The same asks answered from each company's own filing list, which holds at
 * least its last year. A list names no other party, so a 13D comes without its
 * holder. Every list or nothing: throws when one can't be read on two tries,
 * so a company that wasn't read never looks like one that filed nothing.
 */
async function readCompanyLists(asks: Ask[], { start, end }: DateSpan, companies: CompanyList, ciks: string[]): Promise<AskRead[]> {
  const filed: FoundFiling[] = [];
  for (let i = 0; i < ciks.length; i += LISTS_AT_ONCE) {
    if (i) await new Promise((r) => setTimeout(r, 3 * PAGE_GAP_MS));
    const group = await Promise.all(
      ciks.slice(i, i + LISTS_AT_ONCE).map(async (cik) => {
        const list = await loadRecentFilings(cik).catch(async () => {
          await new Promise((r) => setTimeout(r, RETRY_WAITS_MS[0]));
          return loadRecentFilings(cik);
        });
        return (list.form ?? []).flatMap((form, n) => {
          const filedDate = list.filingDate?.[n] ?? "";
          if (filedDate < start || filedDate > end) return [];
          return foundFiling(companies.byCik.get(cik)!, {
            accession: list.accessionNumber?.[n] ?? "",
            form,
            rootForm: form.replace(/\/A$/, ""),
            items: (list.items?.[n] ?? "").split(",").map((x) => x.trim()).filter(Boolean),
            filedDate,
            doc: list.primaryDocument?.[n] ?? "",
            filers: [],
          });
        });
      }),
    );
    filed.push(...group.flat());
  }
  return asks.map((ask) => {
    const filings = filed.filter((f) => ask.forms.includes(f.rootForm) && (!ask.items || f.items.some((i) => ask.items!.includes(i))));
    return { ask, filings, matched: filings.length, truncated: false };
  });
}

/**
 * THE filing search: any companies (or the whole market), any forms, any
 * 8-K item codes, any tier, any window. Everything else in this file —
 * the evaluator's book read, one company's filings, the tool — is a call
 * to this. EDGAR's search answers it; when that won't, the named companies'
 * own lists do. A search that hits its page cap says so (`truncated`). Fails
 * soft: a failed read returns no filings WITH an error, never an empty success.
 */
export async function searchFilings(q: FilingSearch): Promise<FilingResults> {
  const companies = await loadCompanyList(q.now.getTime());
  if (!companies) return noResults("SEC's company list couldn't be reached");

  let ciks: string[] | null = null;
  const unknownTickers: string[] = [];
  if (q.tickers) {
    const set = new Set<string>();
    for (const t of new Set(q.tickers.map((x) => x.toUpperCase()))) {
      const cik = companies.byTicker.get(t)?.cik;
      if (cik) set.add(cik);
      else unknownTickers.push(t);
    }
    if (set.size === 0) return noResults(undefined, unknownTickers);
    ciks = [...set];
  }

  const plan = planSearch({ forms: q.forms, items: q.items, tier: q.tier });
  if (!plan.itemSearch && !plan.formSearch) {
    plan.formSearch = { forms: q.defaultForms ?? WATCHED_FORMS };
  }
  const asks: Ask[] = [];
  if (plan.itemSearch) asks.push({ forms: ["8-K"], items: plan.itemSearch.items });
  if (plan.formSearch) asks.push({ forms: plan.formSearch.forms });
  const span = { start: isoDay(new Date(q.now.getTime() - q.days * DAY_MS)), end: isoDay(q.now) };

  let reads: AskRead[];
  try {
    reads = await readSearch(asks, span, companies, ciks, q.maxPages ?? (ciks ? BOOK_PAGE_CAP : MARKET_PAGE_CAP));
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    const failed = why.startsWith("EDGAR search") ? why : `EDGAR search failed: ${why}`;
    if (!ciks) return noResults(failed, unknownTickers);
    try {
      reads = await readCompanyLists(asks, span, companies, ciks);
      console.warn(`[sec-filings] ${failed}: read from ${ciks.length} companies' own lists instead`);
    } catch (listErr) {
      console.error(`[sec-filings] ${failed}, and the companies' own lists failed too:`, listErr);
      return noResults(failed, unknownTickers);
    }
  }

  const out = new Map<string, FoundFiling>();
  const dropped = { amended: 0, notTheItem: 0, belowTier: 0 };
  for (const { ask, filings } of reads) {
    for (const f of filings) {
      const key = `${f.cik}:${f.accession}`;
      if (out.has(key)) continue;
      // The text search also finds filings that merely mention an item.
      if (ask.items && !f.items.some((i) => ask.items!.includes(i))) { dropped.notTheItem++; continue; }
      if (!q.includeAmendments && isCountedAmendment(f)) { dropped.amended++; continue; }
      if (!atLeastTier(f, q.tier)) { dropped.belowTier++; continue; }
      out.set(key, f);
    }
  }

  return {
    filings: [...out.values()].sort((a, b) => b.filedDate.localeCompare(a.filedDate)),
    matched: reads.reduce((n, r) => n + r.matched, 0),
    truncated: reads.some((r) => r.truncated),
    dropped,
    unknownTickers,
  };
}

export interface BookFilings {
  /** Newest first, per ticker. Tickers with nothing filed are absent. */
  byTicker: Map<string, SecFiling[]>;
  /** Why nothing could be read, in words. Absent when the read worked. */
  error?: string;
}

/**
 * The trigger evaluator's read: every watched filing on these tickers over
 * the last `lookbackDays`, grouped by ticker. One EDGAR search for the book.
 */
export async function fetchBookFilings(opts: {
  tickers: string[];
  now: Date;
  lookbackDays?: number;
  forms?: string[];
}): Promise<BookFilings> {
  const byTicker = new Map<string, SecFiling[]>();
  if (opts.tickers.length === 0) return { byTicker };
  const res = await searchFilings({
    tickers: opts.tickers,
    defaultForms: opts.forms ?? WATCHED_FORMS,
    days: opts.lookbackDays ?? SEC_LOOKBACK_DAYS,
    now: opts.now,
    // The evaluator has always kept amendments; the tier table decides them.
    includeAmendments: true,
  });
  if (res.error) return { byTicker, error: res.error };
  for (const f of res.filings) {
    const list = byTicker.get(f.ticker) ?? [];
    list.push(f);
    byTicker.set(f.ticker, list);
  }
  return { byTicker };
}

/**
 * One company's watched filings — the stock page's Filings tab and the
 * thesis sheet's filings line read this. Includes the periodic reports
 * (10-K / 10-Q) for context, which the evaluator's read doesn't need.
 */
export const SYMBOL_FILING_FORMS = [...WATCHED_FORMS, "10-K", "10-Q"];

export interface SymbolFilings {
  symbol: string;
  /** Newest first. Empty when the company filed nothing watched in the window. */
  filings: SecFiling[];
  /** Why nothing could be read, in words. Absent when the read worked. */
  error?: string;
  /** How many days back this covers. */
  days: number;
}

export async function getFilingsForSymbol(
  symbol: string,
  opts: { days?: number; now?: Date } = {},
): Promise<SymbolFilings> {
  const days = opts.days ?? 90;
  const S = symbol.toUpperCase();
  const read = await fetchBookFilings({
    tickers: [S],
    now: opts.now ?? new Date(),
    lookbackDays: days,
    forms: SYMBOL_FILING_FORMS,
  });
  return { symbol: S, filings: read.byTicker.get(S) ?? [], error: read.error, days };
}

// ── The filings calendar (/earnings → Filings) ──────────────────────────────

export interface FilingsDayRow extends FoundFiling {
  /** Analysts holding or watching this company. */
  analystIds: string[];
}

export interface FilingsWeekView {
  /** The Sunday that starts the week. */
  weekStart: string;
  /** Sun..Sat, each with how many rows it has. */
  days: Array<{ date: string; count: number }>;
  /**
   * The week's filings, grouped by the page per day: every watched filing on
   * your book (routine ones too), then the material and serious filings of
   * listed companies across the market. Your names first, serious first,
   * newest first.
   */
  rows: FilingsDayRow[];
  /** EDGAR had more market filings than one read takes. */
  truncated: boolean;
  error?: string;
}

const LISTED = new Set(["Nasdaq", "NYSE", "CBOE"]);
const weekCache = new Map<string, { at: number; view: FilingsWeekView }>();
const WEEK_CACHE_MS = 5 * 60_000;

/**
 * One week of filings for a person to read — the same search as the tool.
 * A week is two EDGAR reads (the book, all watched forms; the market,
 * material or serious) and is held for five minutes so clicking between
 * days doesn't search again.
 */
export async function getFilingsWeek(opts: {
  date: string;
  coveredBy: Map<string, string[]>;
  now?: Date;
}): Promise<FilingsWeekView> {
  const day = new Date(`${opts.date}T00:00:00Z`);
  const sunday = new Date(day.getTime() - day.getUTCDay() * DAY_MS);
  const weekStart = isoDay(sunday);
  const dates = Array.from({ length: 7 }, (_, i) => isoDay(new Date(sunday.getTime() + i * DAY_MS)));
  const book = [...opts.coveredBy.keys()];
  const now = opts.now ?? new Date();
  const cacheKey = `${weekStart}|${book.sort().join(",")}`;
  const hit = weekCache.get(cacheKey);
  if (hit && now.getTime() - hit.at < WEEK_CACHE_MS) return hit.view;

  // "Now" for the search is the week's Saturday, or today if sooner; the
  // window reaches back to its Sunday.
  const saturday = new Date(sunday.getTime() + 6 * DAY_MS);
  const until = saturday < now ? saturday : now;
  const days = Math.max(0, Math.round((until.getTime() - sunday.getTime()) / DAY_MS));
  const empty: FilingsWeekView = { weekStart, days: dates.map((date) => ({ date, count: 0 })), rows: [], truncated: false };
  if (sunday > now) return empty;

  const [mine, market] = await Promise.all([
    book.length
      ? searchFilings({ tickers: book, defaultForms: SYMBOL_FILING_FORMS, days, now: until, includeAmendments: true })
      : Promise.resolve(null),
    searchFilings({ tier: "MATERIAL", days, now: until }),
  ]);
  const error = mine?.error ?? market.error;
  if (error) return { ...empty, error };

  const rows = new Map<string, FilingsDayRow>();
  for (const f of mine?.filings ?? []) {
    rows.set(`${f.ticker}:${f.accession}`, { ...f, analystIds: opts.coveredBy.get(f.ticker) ?? [] });
  }
  for (const f of market.filings) {
    const key = `${f.ticker}:${f.accession}`;
    if (rows.has(key) || !f.exchange || !LISTED.has(f.exchange)) continue;
    rows.set(key, { ...f, analystIds: opts.coveredBy.get(f.ticker) ?? [] });
  }
  const tierRank = { RED: 0, MATERIAL: 1, CONTEXT: 2 } as const;
  const sorted = [...rows.values()]
    .filter((r) => dates.includes(r.filedDate))
    .sort(
      (a, b) =>
        Number(b.analystIds.length > 0) - Number(a.analystIds.length > 0) ||
        tierRank[a.tier] - tierRank[b.tier] ||
        b.filedDate.localeCompare(a.filedDate),
    );
  const view: FilingsWeekView = {
    weekStart,
    days: dates.map((date) => ({ date, count: sorted.filter((r) => r.filedDate === date).length })),
    rows: sorted,
    truncated: market.truncated,
  };
  weekCache.set(cacheKey, { at: now.getTime(), view });
  return view;
}
