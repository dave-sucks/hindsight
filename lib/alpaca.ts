/**
 * Alpaca Paper Trading Client
 * Wraps @alpacahq/alpaca-trade-api with full TypeScript types.
 *
 * Supports two credential modes:
 * 1. Per-user credentials (AlpacaCredentials passed explicitly)
 * 2. Env-var fallback (ALPACA_API_KEY / ALPACA_API_SECRET / ALPACA_BASE_URL)
 *
 * A read accepts an optional `creds` and falls back to the env keys. The
 * functions that send, close or cancel an order take the order's book and
 * refuse without that book's own keys (orderKeys).
 */

import AlpacaAPI from "@alpacahq/alpaca-trade-api";
import type { FundingEvent } from "@/lib/portfolio/contributions";
import type { DailyBar } from "@/lib/market-data/price-structure";
import { noteAllowance, withAllowance, type QuoteCaller } from "@/lib/market-data/quote-budget";
import { sessionCloseAt, sessionOpenAt } from "@/lib/market-hours";
import { alpacaTerms, MARKET_DAY, type OrderTerms } from "@/lib/trading/order-terms";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface AlpacaCredentials {
  keyId: string;
  secretKey: string;
  baseUrl?: string; // defaults to paper-api.alpaca.markets
}

export interface AlpacaAccount {
  id: string;
  account_number: string;
  status: string;
  currency: string;
  cash: string;
  portfolio_value: string;
  equity: string;
  /** Previous trading day's closing equity. `equity − last_equity` is the
   *  day's change (net of any same-day deposit) — drives "Day's P&L". */
  last_equity?: string;
  buying_power: string;
  /** Long side market value. Present on margin/paper accounts; may be absent on cash accounts. */
  long_market_value?: string;
  /** Short side market value — NEGATIVE number (positions you're short on). Present when shorting is enabled. */
  short_market_value?: string;
  /** Regulation-T buying power. Usually equals buying_power on margin accounts. */
  regt_buying_power?: string;
  /** Initial margin required for current positions. */
  initial_margin?: string;
  /** Maintenance margin — how much equity must remain to avoid a margin call. */
  maintenance_margin?: string;
  shorting_enabled: boolean;
  trade_suspended_by_user: boolean;
  trading_blocked: boolean;
  pattern_day_trader: boolean;
}

export interface AlpacaOrder {
  id: string;
  client_order_id: string;
  symbol: string;
  qty: string;
  side: "buy" | "sell";
  type: "market" | "limit" | "stop" | "stop_limit";
  status: string;
  filled_qty: string;
  filled_avg_price: string | null;
  limit_price: string | null;
  stop_price: string | null;
  created_at: string;
  filled_at: string | null;
}

export interface AlpacaPosition {
  symbol: string;
  qty: string;
  side: "long" | "short";
  avg_entry_price: string;
  current_price: string;
  market_value: string;
  unrealized_pl: string;
  unrealized_plpc: string;
  cost_basis: string;
}

export interface OrderParams {
  symbol: string;
  qty?: number;
  side: "buy" | "sell";
  notional?: number; // dollar amount instead of qty
  /**
   * Optional idempotency token. Forwarded to Alpaca as `client_order_id`,
   * which Alpaca uses to dedupe a re-submission of the same order — and
   * which we use as the join key when reconciling a PENDING DB row whose
   * Alpaca call may or may not have landed (a crash between the DB tx
   * commit and the Alpaca response). Generate once per intent (cuid is
   * fine), persist on `Order.idempotencyKey`, then pass it here.
   */
  clientOrderId?: string;
  /** Its type, price and time in force (lib/trading/order-terms.ts); left out, a market order for the day. */
  terms?: OrderTerms;
}

// ─── Client factory ──────────────────────────────────────────────────────────

const PAPER_BASE_URL = "https://paper-api.alpaca.markets";
const LIVE_BASE_URL = "https://api.alpaca.markets";

/** The broker account an order is for. */
export type Book = "PAPER" | "LIVE";
type MaybeKeys = AlpacaCredentials | null | undefined;

/** An order that was never sent. Its 4xx reads as a definite no to every sender, so the order row is marked REJECTED, never left PENDING. */
export class OrderRefused extends Error {
  readonly statusCode = 403;
}

/**
 * The keys an order goes out on: its book's own, on its book's own host. A
 * read may fall back to the env keys; an order never does (2026-11-19).
 */
export function orderKeys(creds: MaybeKeys, book: Book): AlpacaCredentials {
  if (book !== "PAPER" && book !== "LIVE") throw new OrderRefused(`Order refused: "${String(book)}" is not Paper or Live.`);
  const name = book === "LIVE" ? "Live" : "Paper";
  if (!creds?.keyId || !creds.secretKey) throw new OrderRefused(`Order refused: this account's ${name} Alpaca keys could not be read. Save them again in Settings.`);
  const host = book === "LIVE" ? LIVE_BASE_URL : PAPER_BASE_URL;
  const given = (creds.baseUrl ?? PAPER_BASE_URL).replace(/\/+$/, "");
  if (given !== host) throw new OrderRefused(`Order refused: a ${name} order's keys point at ${given}.`);
  return { keyId: creds.keyId, secretKey: creds.secretKey, baseUrl: host };
}

/**
 * The consolidated tape (SIP), real time — every market-data call names it.
 *
 * The account took Algo Trader Plus on 2026-09-25. Probed 2026-09-29 with
 * SMMT, SRRK and IOT: the paper keys, the live keys and the env keys all get
 * SIP, at 10,000 calls a minute each. So market data is signed with whatever
 * keys the caller already holds — each environment keeps its own, and
 * trading keys are untouched. IEX is one exchange: ~5% of the volume, a last
 * print 50–90 seconds old on a mid-cap, and a quote nobody could trade
 * (SRRK $41.54 / $54.51 against $47.96 / $48.10 on the tape). It survives
 * only as getDailyBars' fallback.
 */
export const MARKET_DATA_FEED = "sip";
const MARKET_DATA_URL = "https://data.alpaca.markets/v2/stocks";

/**
 * Bars are split-adjusted, so a stock that split inside the window reads as
 * one price series instead of a cliff. Alpaca's default is raw: NOW (5-for-1,
 * 2025-12-18) carried a 52-week high of $973.63 against a $135 price, CRWD
 * (4-for-1, 2026-07-02) $786 against ~$200 — every number built from the
 * year of bars was wrong for both, the chart read as broken, writers would
 * not price them, and the trigger kinds that read the 52-week high and the
 * long averages read false (DAV-333). The page charts and the movers list
 * already asked for this; the shared bar pulls below did not.
 */
export const BAR_ADJUSTMENT = "split";

function createClient(creds?: AlpacaCredentials): AlpacaAPI {
  const baseUrl =
    creds?.baseUrl ?? process.env.ALPACA_BASE_URL ?? PAPER_BASE_URL;
  // The SDK's `paper` flag must mirror baseUrl. With per-user credentials
  // we may target either host on the same process, so derive instead of
  // hardcoding. Anything that isn't the live host is treated as paper.
  const paper = baseUrl !== LIVE_BASE_URL;
  return new AlpacaAPI({
    keyId: creds?.keyId ?? process.env.ALPACA_API_KEY!,
    secretKey: creds?.secretKey ?? process.env.ALPACA_API_SECRET!,
    baseUrl,
    paper,
    feed: MARKET_DATA_FEED,
  });
}

// Construct fresh per call. The previous lazy env-client singleton was
// unsafe once multiple environments could share the same process — a
// cached client would silently route a per-user request to the wrong
// account if the user's baseUrl differed from the env default.
function getClient(creds?: AlpacaCredentials): AlpacaAPI {
  return createClient(creds);
}

// ─── Account ──────────────────────────────────────────────────────────────────

export async function getAccount(creds?: AlpacaCredentials): Promise<AlpacaAccount> {
  return (await getClient(creds).getAccount()) as AlpacaAccount;
}

// ─── Orders ───────────────────────────────────────────────────────────────────

/** Sends an order on its terms: a market order for the day unless `params.terms` names others (expert review 1.13-5). */
export async function placeMarketOrder(
  params: OrderParams,
  creds: MaybeKeys,
  book: Book,
): Promise<AlpacaOrder> {
  const order: Record<string, unknown> = {
    symbol: params.symbol,
    side: params.side,
    ...alpacaTerms(params.terms ?? MARKET_DAY),
  };

  if (params.notional !== undefined) {
    order.notional = params.notional.toFixed(2);
  } else {
    order.qty = params.qty;
  }

  if (params.clientOrderId) {
    order.client_order_id = params.clientOrderId;
  }

  return (await withTimeout(getClient(orderKeys(creds, book)).createOrder(order), `placeMarketOrder(${params.symbol})`)) as AlpacaOrder;
}

export async function getOrder(orderId: string, creds?: AlpacaCredentials): Promise<AlpacaOrder> {
  return (await withTimeout(getClient(creds).getOrder(orderId), `getOrder(${orderId.slice(0, 8)})`)) as AlpacaOrder;
}

/**
 * Look up an order by `client_order_id` (the idempotency token we sent on
 * submission). Returns null when Alpaca has no record of it.
 *
 * Used by reconcile-orders to recover from the (DB tx commit) → (Alpaca call)
 * crash gap: if our DB has a PENDING Order whose Alpaca call may not have
 * landed, we ask Alpaca "do you have anything with this client_order_id?"
 * If yes, we adopt it. If no, the call never reached the broker — safe to
 * mark our row REJECTED.
 *
 * Alpaca exposes this via GET /v2/orders:by_client_order_id?client_order_id=...
 * The SDK's `getOrderByClientOrderId` wraps it; we call REST directly so we
 * can return null on 404 instead of throwing.
 */
export async function getOrderByClientOrderId(
  clientOrderId: string,
  creds?: AlpacaCredentials,
): Promise<AlpacaOrder | null> {
  const baseUrl = (creds?.baseUrl || process.env.ALPACA_BASE_URL || PAPER_BASE_URL).replace(/\/$/, "");
  const keyId = creds?.keyId || process.env.ALPACA_API_KEY!;
  const secretKey = creds?.secretKey || process.env.ALPACA_API_SECRET!;

  const url = `${baseUrl}/v2/orders:by_client_order_id?client_order_id=${encodeURIComponent(clientOrderId)}`;
  return withTimeout(
    fetch(url, {
      headers: {
        "APCA-API-KEY-ID": keyId,
        "APCA-API-SECRET-KEY": secretKey,
      },
    }).then(async (res) => {
      if (res.status === 404) return null;
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`Alpaca getOrderByClientOrderId ${res.status}: ${body.slice(0, 200)}`);
      }
      return (await res.json()) as AlpacaOrder;
    }),
    `getOrderByClientOrderId(${clientOrderId.slice(0, 8)})`,
  );
}

// ─── Positions ────────────────────────────────────────────────────────────────

export async function getPosition(
  symbol: string,
  creds?: AlpacaCredentials,
): Promise<AlpacaPosition | null> {
  try {
    return (await getClient(creds).getPosition(symbol)) as AlpacaPosition;
  } catch (err: unknown) {
    // Alpaca returns 404 when no position exists
    const e = err as { statusCode?: number };
    if (e?.statusCode === 404) return null;
    throw err;
  }
}

export async function getAllPositions(creds?: AlpacaCredentials): Promise<AlpacaPosition[]> {
  return (await getClient(creds).getPositions()) as AlpacaPosition[];
}

export async function closePosition(symbol: string, creds: MaybeKeys, book: Book): Promise<AlpacaOrder> {
  return (await getClient(orderKeys(creds, book)).closePosition(symbol)) as AlpacaOrder;
}

/**
 * Sell (or buy back) part of a position: an order for that many shares, at the market for the day unless `terms` names others.
 */
export async function closePositionPartial(
  symbol: string,
  qty: number,
  side: "sell" | "buy",
  creds: MaybeKeys,
  book: Book,
  clientOrderId?: string,
  terms?: OrderTerms,
): Promise<AlpacaOrder> {
  const order: Record<string, unknown> = {
    symbol,
    qty: qty.toString(),
    side,
    ...alpacaTerms(terms ?? MARKET_DAY),
  };
  if (clientOrderId) order.client_order_id = clientOrderId;
  return (await getClient(orderKeys(creds, book)).createOrder(
    order as Parameters<ReturnType<typeof getClient>["createOrder"]>[0],
  )) as AlpacaOrder;
}

export async function cancelOrder(orderId: string, creds: MaybeKeys, book: Book): Promise<void> {
  await getClient(orderKeys(creds, book)).cancelOrder(orderId);
}

export async function getOpenOrders(creds?: AlpacaCredentials): Promise<AlpacaOrder[]> {
  return (await getClient(creds).getOrders({
    status: "open",
    until: null,
    after: null,
    limit: 500,
    direction: "desc",
    nested: false,
    symbols: null,
  } as Parameters<ReturnType<typeof getClient>["getOrders"]>[0])) as AlpacaOrder[];
}

// ─── Timeout helper (Alpaca SDK doesn't support AbortSignal) ─────────────────

const ALPACA_TIMEOUT_MS = 10_000;

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Alpaca ${label} TIMEOUT after ${ALPACA_TIMEOUT_MS}ms`)), ALPACA_TIMEOUT_MS)
    ),
  ]);
}

// ─── Market data ──────────────────────────────────────────────────────────────

/**
 * One GET against Alpaca's market data: the feed named, never the Next.js
 * Data Cache (CLAUDE.md recurring-bugs rule), and the caller's claim on the
 * minute's allowance checked first — the trigger check always goes through,
 * everyone else yields the reserve (lib/market-data/quote-budget).
 */
async function marketDataGet<T>(
  path: string,
  params: Record<string, string>,
  opts: { creds?: AlpacaCredentials; caller?: QuoteCaller; label: string; base?: string },
): Promise<T> {
  const keyId = opts.creds?.keyId || process.env.ALPACA_API_KEY;
  const secretKey = opts.creds?.secretKey || process.env.ALPACA_API_SECRET;
  if (!keyId || !secretKey) throw new Error(`Alpaca ${opts.label}: no credentials`);
  const bucket = `alpaca:${keyId}`;
  // Corporate actions and news take no feed (Alpaca refuses an unexpected parameter).
  const url = opts.base ? `${opts.base}${path}?${new URLSearchParams(params)}` : `${MARKET_DATA_URL}${path}?${new URLSearchParams({ ...params, feed: MARKET_DATA_FEED })}`;
  return withAllowance(bucket, opts.caller ?? "other", async () => {
    const res = await fetch(url, {
      headers: { "APCA-API-KEY-ID": keyId, "APCA-API-SECRET-KEY": secretKey },
      cache: "no-store",
      signal: AbortSignal.timeout(ALPACA_TIMEOUT_MS),
    });
    noteAllowance(bucket, res.headers);
    if (!res.ok) {
      const said = await res.text().catch(() => "");
      throw new Error(
        `Alpaca ${opts.label} ${res.status}${res.status === 429 ? " (rate limited)" : ""}${said ? `: ${said.slice(0, 200)}` : ""}`,
      );
    }
    return (await res.json()) as T;
  });
}

/** One listing on Alpaca's asset list. */
export interface AlpacaAsset {
  symbol: string;
  name: string;
  /** "NYSE" | "NASDAQ" | "AMEX" | "ARCA" | "BATS" | "OTC" | … */
  exchange: string;
}

/** Every active US listing Alpaca has, stocks and funds alike (14,471 on 2026-12-21, one reply). Throws when it is refused, slow or empty. */
export async function getStockAssets(): Promise<AlpacaAsset[]> {
  const res = await fetch(`${process.env.ALPACA_BASE_URL ?? PAPER_BASE_URL}/v2/assets?status=active&asset_class=us_equity`, {
    headers: { "APCA-API-KEY-ID": process.env.ALPACA_API_KEY!, "APCA-API-SECRET-KEY": process.env.ALPACA_API_SECRET! },
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Alpaca getStockAssets ${res.status}`);
  const rows = (await res.json()) as AlpacaAsset[];
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("Alpaca getStockAssets: no listings");
  return rows;
}

export interface AlpacaSnapshotBar {
  /** Daily bars are stamped at midnight ET — the first ten characters are the session date. */
  t?: string;
  o?: number;
  h?: number;
  l?: number;
  c?: number;
  v?: number;
}

export interface AlpacaSnapshot {
  latestTrade?: { p?: number; t?: string };
  dailyBar?: AlpacaSnapshotBar;
  prevDailyBar?: AlpacaSnapshotBar;
}

/** A split, as Alpaca's corporate actions give it: `old_rate` shares became `new_rate` on `ex_date` (YYYY-MM-DD). */
export interface AlpacaSplit {
  ex_date: string;
  old_rate: number;
  new_rate: number;
}

/**
 * Every split (forward and reverse) with an ex-date from `start` to `end`, the whole market, by symbol.
 * A snapshot's prior daily bar is not split-adjusted, so lib/market-data/live-quote reads these to compare
 * a split day's price with the prior close in today's shares.
 */
export async function getSplits(
  start: string,
  end: string,
  opts: { creds?: AlpacaCredentials; caller?: QuoteCaller } = {},
): Promise<Record<string, AlpacaSplit[]>> {
  type Row = AlpacaSplit & { symbol: string };
  const out: Record<string, AlpacaSplit[]> = {};
  let page: string | undefined;
  for (let i = 0; i < 10; i++) {
    const body = await marketDataGet<{ corporate_actions?: { forward_splits?: Row[]; reverse_splits?: Row[] }; next_page_token?: string | null }>(
      "/corporate-actions",
      { types: "forward_split,reverse_split", start, end, limit: "1000", ...(page ? { page_token: page } : {}) },
      { ...opts, label: `getSplits(${start}..${end})`, base: "https://data.alpaca.markets/v1" },
    );
    for (const r of [...(body.corporate_actions?.forward_splits ?? []), ...(body.corporate_actions?.reverse_splits ?? [])]) {
      if (!(r.old_rate > 0 && r.new_rate > 0)) continue;
      (out[r.symbol.toUpperCase()] ??= []).push({ ex_date: r.ex_date, old_rate: r.old_rate, new_rate: r.new_rate });
    }
    page = body.next_page_token ?? undefined;
    if (!page) break;
  }
  return out;
}

/**
 * Latest trade, the latest daily bar and the one before it, for many symbols
 * in one call — the whole book (44 names) came back priced in 20 ms on
 * 2026-09-29. This is the raw vendor reply; lib/market-data/live-quote turns
 * it into a price with its age. Throws when the vendor refuses; a symbol it
 * does not know is simply absent.
 *
 * One malformed symbol refuses the whole request (400 "invalid symbol: ^VIX"
 * — an index, a crypto pair, BRK-B for BRK.B). That symbol is dropped and the
 * rest asked again, so one bad ticker can't leave the book unpriced.
 */
export async function getSnapshots(
  symbols: string[],
  opts: { creds?: AlpacaCredentials; caller?: QuoteCaller } = {},
): Promise<Record<string, AlpacaSnapshot>> {
  const out: Record<string, AlpacaSnapshot> = {};
  for (let i = 0; i < symbols.length; i += 100) {
    let chunk = symbols.slice(i, i + 100);
    while (chunk.length > 0) {
      try {
        const body = await marketDataGet<Record<string, AlpacaSnapshot>>(
          "/snapshots",
          { symbols: chunk.join(",") },
          { ...opts, label: `getSnapshots(${chunk.length} symbols)` },
        );
        for (const [symbol, snap] of Object.entries(body ?? {})) out[symbol.toUpperCase()] = snap;
        break;
      } catch (err) {
        const bad = /invalid symbol: ([^\s"}]+)/.exec(err instanceof Error ? err.message : "")?.[1];
        if (!bad || !chunk.includes(bad)) throw err;
        console.warn(`[alpaca] getSnapshots: ${bad} is not a symbol Alpaca prices — asked again without it`);
        chunk = chunk.filter((s) => s !== bad);
      }
    }
  }
  return out;
}

/** One news story, as Alpaca files it: under one stock, with a sentence or two on what it says. */
export interface AlpacaStory {
  headline: string;
  summary: string;
  source: string;
  url: string;
  created_at: string;
  symbols: string[];
}

/** Every story on the symbols published in the window, newest first. Throws when the vendor refuses a page. */
export async function getStories(symbols: string[], start: Date, end: Date, opts: { creds?: AlpacaCredentials; caller?: QuoteCaller } = {}): Promise<AlpacaStory[]> {
  // With no symbol named, Alpaca answers with everyone's news.
  if (!symbols.length) return [];
  const out: AlpacaStory[] = [];
  let page: string | undefined;
  // 50 a page is Alpaca's most; two weeks on 57 stocks was 8 pages.
  for (let i = 0; i < 40; i++) {
    const body = await marketDataGet<{ news?: AlpacaStory[]; next_page_token?: string | null }>(
      "/news",
      { symbols: symbols.join(","), start: start.toISOString(), end: end.toISOString(), sort: "desc", limit: "50", include_content: "false", ...(page ? { page_token: page } : {}) },
      { ...opts, label: `getStories(${symbols.length} symbols)`, base: "https://data.alpaca.markets/v1beta1" },
    );
    out.push(...(body.news ?? []));
    page = body.next_page_token ?? undefined;
    if (!page) break;
  }
  return out;
}

/**
 * The price for one symbol, in the shape the older callers take. Throws when
 * no vendor has one. See `getLatestPricesWithMeta`.
 */
export async function getLatestPrice(symbol: string, creds?: AlpacaCredentials): Promise<number> {
  const price = (await getLatestPricesWithMeta([symbol], creds)).prices[symbol];
  if (typeof price !== "number" || !(price > 0)) {
    throw new Error(`No price available for ${symbol}`);
  }
  return price;
}

export type PriceSource = "alpaca" | "finnhub" | "missing";

export interface PriceLookup {
  prices: Record<string, number>;
  sources: Record<string, PriceSource>;
  /** When each price printed (ISO). Absent for a symbol with no price. */
  asOf: Record<string, string>;
  fetchedAt: string; // ISO timestamp
}

export async function getLatestPrices(
  symbols: string[],
  creds?: AlpacaCredentials,
): Promise<Record<string, number>> {
  // Backwards-compatible wrapper — many callers only need the price map.
  const lookup = await getLatestPricesWithMeta(symbols, creds);
  return lookup.prices;
}

/**
 * Prices for many symbols — the one quote path (lib/market-data/live-quote:
 * one Alpaca snapshot call, Finnhub behind it) in the `PriceLookup` shape the
 * pages, the portfolio read, trade sizing and proposal approval take. Keyed
 * by the symbol as the caller spelled it. Never throws; a symbol no vendor
 * priced is marked "missing".
 *
 * Until 2026-10-31 this read the tape's latest trade at any hour
 * (`/trades/latest`). On the night of 2026-10-30 FINRA's extended-hours
 * industry test put fake prints on the live tape — MSFT $445.05 at 00:59 ET
 * Saturday against a $521.91 close, 17 of 31 names on the book 1% or more
 * off — and every page reading this showed them, while the sheet header,
 * reading the quote path, showed the close. The tests repeat on Nov 6,
 * Nov 20 and Dec 4, and from Dec 6 the tape carries overnight prints every
 * night. So nothing reads the raw print any more: between 9:30 and the bell
 * the price is the latest trade with its own time; outside the session it is
 * the last finished session's close, stamped at its bell.
 */
export async function getLatestPricesWithMeta(
  symbols: string[],
  creds?: AlpacaCredentials,
): Promise<PriceLookup> {
  const prices: Record<string, number> = {};
  const sources: Record<string, PriceSource> = {};
  const asOf: Record<string, string> = {};
  const fetchedAt = new Date().toISOString();
  if (symbols.length === 0) return { prices, sources, asOf, fetchedAt };

  // Loaded here, not at the top: live-quote reads this file's snapshot call.
  const { getLiveQuotes } = await import("@/lib/market-data/live-quote");
  const quotes = await getLiveQuotes(symbols, { caller: "other", creds });
  for (const symbol of symbols) {
    const q = quotes[symbol.toUpperCase()]?.quote;
    // Under the caller's spelling and the ticker's own, so a lookup by either finds it.
    for (const key of new Set([symbol, symbol.toUpperCase()])) {
      if (!q) {
        sources[key] = "missing";
        continue;
      }
      prices[key] = q.c;
      sources[key] = q.source;
      if (q.t > 0) asOf[key] = new Date(q.t * 1000).toISOString();
    }
  }

  const missing = symbols.filter((s) => sources[s] === "missing");
  if (missing.length > 0) {
    console.warn(
      `[alpaca] getLatestPrices resolved ${symbols.length - missing.length}/${symbols.length} symbols. Missing: ${missing.join(", ")}`,
    );
  }
  return { prices, sources, asOf, fetchedAt };
}

// ─── Portfolio history ────────────────────────────────────────────────────────

export interface PortfolioHistoryPoint {
  /**
   * The point's x key. `YYYY-MM-DD` on a daily series; a full ISO timestamp on
   * an intraday one, because a day's worth of 15-minute points all share a
   * date and would collapse onto each other.
   */
  date: string;
  equity: number; // Total portfolio value including unrealized P&L
  profitLoss: number; // P&L for this data point
}

/**
 * Portfolio history from Alpaca. `equity[]` is total account value including
 * realized and unrealized P&L — the most accurate source for the curve.
 *
 * `timeframe` can be intraday (`5Min`, `15Min`, `1H`), and then each point
 * keeps its full timestamp instead of being flattened to a date. Probed on
 * this account 2026-10-04: `1D`+`5Min` → 79 points, `1W`+`15Min` → 162,
 * `1W`+`1D` → 4. Alpaca refuses intraday past about a week (`1M`+`15Min`
 * comes back empty), which is why the daily series is still fetched for the
 * longer ranges.
 */
export async function getPortfolioHistory(
  options: { period?: string; timeframe?: string; extendedHours?: boolean } = {},
  creds?: AlpacaCredentials,
): Promise<PortfolioHistoryPoint[]> {
  const baseUrl = (creds?.baseUrl || process.env.ALPACA_BASE_URL || PAPER_BASE_URL).replace(/\/$/, "");
  const keyId = creds?.keyId || process.env.ALPACA_API_KEY!;
  const secretKey = creds?.secretKey || process.env.ALPACA_API_SECRET!;

  const timeframe = options.timeframe ?? "1D";
  const intraday = timeframe !== "1D";
  const params = new URLSearchParams({
    period: options.period ?? "5A",
    timeframe,
  });
  // Pre-market and after-hours points too (04:00–20:00 ET instead of
  // 09:30–16:00), so the day's line can run through the off-hours the way
  // a stock's does. Probed 2026-11-08: 65 points a day at 15 minutes.
  if (intraday && options.extendedHours) params.set("intraday_reporting", "extended_hours");

  const url = `${baseUrl}/v2/account/portfolio/history?${params}`;

  const raw = await withTimeout(
    fetch(url, {
      headers: {
        "APCA-API-KEY-ID": keyId,
        "APCA-API-SECRET-KEY": secretKey,
      },
    }).then(async (res) => {
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`Alpaca portfolio history ${res.status}: ${body.slice(0, 200)}`);
      }
      return res.json() as Promise<{
        timestamp: number[];
        equity: (number | null)[];
        profit_loss: (number | null)[];
        base_value: number;
      }>;
    }),
    "getPortfolioHistory",
  );

  if (!Array.isArray(raw.timestamp) || !Array.isArray(raw.equity)) {
    throw new Error("Alpaca portfolio history: unexpected response shape");
  }

  const points: PortfolioHistoryPoint[] = [];
  for (let i = 0; i < raw.timestamp.length; i++) {
    const equity = raw.equity[i];
    if (equity == null || !Number.isFinite(equity) || equity <= 0) continue;
    const at = new Date(raw.timestamp[i] * 1000).toISOString();
    points.push({
      // A daily series keeps its date key — the deposit math and every
      // existing consumer join on it. An intraday one keeps the clock.
      date: intraday ? at : at.slice(0, 10),
      equity,
      profitLoss: raw.profit_loss?.[i] ?? 0,
    });
  }

  return points;
}

// ─── Funding activities (deposits / withdrawals) ───────────────────────────────

/** Raw shape of a non-trade account activity (CSD/CSW) from Alpaca. */
interface AlpacaAccountActivity {
  id: string;
  activity_type: string; // "CSD" (cash deposit) | "CSW" (cash withdrawal) | …
  date?: string; // YYYY-MM-DD — present on non-trade activities
  transaction_time?: string; // ISO fallback for `date`
  net_amount?: string; // signed dollars
}

/**
 * Returns every cash deposit (CSD) and withdrawal (CSW) on the account as
 * signed `FundingEvent`s (deposit positive, withdrawal negative). This is the
 * external-cash-flow ledger used to strip deposits out of reported P&L — see
 * `lib/portfolio/contributions.ts`.
 *
 * Only meaningful on LIVE accounts: paper accounts are seeded out of thin air
 * and have no CSD/CSW activities, so this returns []. Paginates via the
 * documented `page_token` cursor (last id of the prior page), capped so a
 * pathological account can't loop forever.
 */
export async function getFundingActivities(
  creds?: AlpacaCredentials,
): Promise<FundingEvent[]> {
  const baseUrl = (creds?.baseUrl || process.env.ALPACA_BASE_URL || PAPER_BASE_URL).replace(/\/$/, "");
  const keyId = creds?.keyId || process.env.ALPACA_API_KEY!;
  const secretKey = creds?.secretKey || process.env.ALPACA_API_SECRET!;

  const PAGE_SIZE = 100; // Alpaca's max page size for activities
  const MAX_PAGES = 50; // safety cap — a personal account has a handful of transfers
  const events: FundingEvent[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({
      activity_types: "CSD,CSW",
      page_size: String(PAGE_SIZE),
    });
    if (pageToken) params.set("page_token", pageToken);

    const url = `${baseUrl}/v2/account/activities?${params}`;
    const rows = await withTimeout(
      fetch(url, {
        headers: {
          "APCA-API-KEY-ID": keyId,
          "APCA-API-SECRET-KEY": secretKey,
        },
      }).then(async (res) => {
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          throw new Error(`Alpaca activities ${res.status}: ${body.slice(0, 200)}`);
        }
        return res.json() as Promise<AlpacaAccountActivity[]>;
      }),
      "getFundingActivities",
    );

    if (!Array.isArray(rows) || rows.length === 0) break;

    for (const a of rows) {
      const raw = parseFloat(a.net_amount ?? "");
      if (!Number.isFinite(raw)) continue;
      // Normalize by activity_type rather than trusting net_amount's sign:
      // CSD is a deposit (+), CSW a withdrawal (−), regardless of how Alpaca
      // happens to sign the field.
      const amount = a.activity_type === "CSW" ? -Math.abs(raw) : Math.abs(raw);
      const date = a.date ?? a.transaction_time?.slice(0, 10);
      if (!date) continue;
      events.push({ date, amount });
    }

    if (rows.length < PAGE_SIZE) break;
    pageToken = rows[rows.length - 1]?.id;
    if (!pageToken) break;
  }

  return events;
}

// ─── Historical bars ─────────────────────────────────────────────────────────

/**
 * Returns daily bars for a symbol using Alpaca Data API v2 — the primary
 * candle source since 2026-05-19 (Finnhub `/stock/candle` is paid-only and
 * FMP is gone). Consolidated (SIP) bars by default; until the plan changed
 * on 2026-09-25 this had to be IEX, whose volume is a sliver of the tape.
 * A caller may still name a feed.
 */
export async function getBars(
  symbol: string,
  options: { start: string; end: string; timeframe?: string; limit?: number; feed?: string },
  creds?: AlpacaCredentials,
): Promise<{ close: number; volume: number; low?: number; high?: number }[]> {
  const bars: { close: number; volume: number; low?: number; high?: number }[] = [];

  // Wrap entire iteration in a timeout since Alpaca SDK async iterators can hang
  const collectBars = async () => {
    const barIterator = getClient(creds).getBarsV2(symbol, {
      start: options.start,
      end: options.end,
      timeframe: options.timeframe || "1Day",
      limit: options.limit || 90,
      feed: options.feed ?? MARKET_DATA_FEED,
      adjustment: BAR_ADJUSTMENT,
    });

    for await (const bar of barIterator) {
      const b = bar as {
        ClosePrice?: number;
        c?: number;
        Volume?: number;
        v?: number;
        LowPrice?: number;
        l?: number;
        HighPrice?: number;
        h?: number;
      };
      const close = b.ClosePrice ?? b.c;
      const volume = b.Volume ?? b.v;
      if (close !== undefined) {
        bars.push({
          close,
          volume: volume ?? 0,
          low: b.LowPrice ?? b.l,
          high: b.HighPrice ?? b.h,
        });
      }
    }
    return bars;
  };

  return withTimeout(collectBars(), `getBars(${symbol})`);
}

/**
 * A year of COMPLETED daily sessions, full OHLCV, for the chart module
 * (lib/market-data/price-structure.ts, DAV-243).
 *
 * The consolidated tape (SIP) first — only its volume is real; IEX carries
 * ~2% of it (MSFT 2026-09-01: SIP 21.1M shares, IEX 483k), so a volume ratio
 * off IEX is a ratio of a sliver. IEX is the fallback when SIP errors or
 * comes back empty, and the result says which feed it is so a caller never
 * presents IEX volume as the market's. Until 2026-09-25 the plan refused
 * SIP bars newer than 15 minutes, so the window used to end 16 minutes ago;
 * it ends now.
 *
 * Today's bar is dropped until 4:20 PM ET: before then it is a partial
 * session, and the chart is built from finished days — the live price is
 * passed separately.
 *
 * Split-adjusted (BAR_ADJUSTMENT): the year reads as one series for a stock
 * that split inside it.
 */
export async function getDailyBars(
  symbol: string,
  sessions: number,
  creds?: AlpacaCredentials,
  now: Date = new Date(),
): Promise<{ feed: "sip" | "iex"; bars: DailyBar[] }> {
  // ~1.45 calendar days per session covers weekends + holidays.
  const start = new Date(now.getTime() - Math.ceil(sessions * 1.45 + 10) * 86400_000)
    .toISOString()
    .slice(0, 10);
  const et = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const part = (t: string) => et.find((p) => p.type === t)?.value ?? "";
  const todayEt = `${part("year")}-${part("month")}-${part("day")}`;
  const minutesEt = Number(part("hour")) * 60 + Number(part("minute"));
  const todayFinished = minutesEt >= 16 * 60 + 20;

  const pull = async (feed: "sip" | "iex") => {
    const end = now.toISOString();
    const out: DailyBar[] = [];
    const it = getClient(creds).getBarsV2(symbol, {
      start,
      end,
      timeframe: "1Day",
      limit: sessions + 20,
      feed,
      adjustment: BAR_ADJUSTMENT,
    });
    for await (const bar of it) {
      const b = bar as {
        Timestamp?: string; t?: string;
        OpenPrice?: number; o?: number;
        HighPrice?: number; h?: number;
        LowPrice?: number; l?: number;
        ClosePrice?: number; c?: number;
        Volume?: number; v?: number;
      };
      const ts = b.Timestamp ?? b.t;
      const open = b.OpenPrice ?? b.o;
      const high = b.HighPrice ?? b.h;
      const low = b.LowPrice ?? b.l;
      const close = b.ClosePrice ?? b.c;
      if (!ts || open == null || high == null || low == null || close == null) continue;
      // Daily bars are stamped at midnight ET (04:00/05:00Z) — the UTC date is the session date.
      const date = String(ts).slice(0, 10);
      if (date === todayEt && !todayFinished) continue;
      out.push({ date, open, high, low, close, volume: b.Volume ?? b.v ?? 0 });
    }
    return out.slice(-sessions);
  };

  try {
    const sip = await withTimeout(pull("sip"), `getDailyBars(${symbol}, sip)`);
    if (sip.length > 0) return { feed: "sip", bars: sip };
  } catch (err) {
    console.warn(`[alpaca] getDailyBars: SIP failed for ${symbol}, falling back to IEX:`, err instanceof Error ? err.message : err);
  }
  return { feed: "iex", bars: await withTimeout(pull("iex"), `getDailyBars(${symbol}, iex)`) };
}

/**
 * Completed daily sessions for many symbols at once, full OHLCV, from `start`
 * (YYYY-MM-DD, inclusive) to now: the consolidated tape, split-adjusted, the
 * same bars getDailyBars reads one stock at a time. Two hundred symbols and a
 * year came back in 1.1 s over 5 pages (2026-12-07). Read by the evening fill
 * of the whole market's prices (lib/market-data/market-prices.ts).
 *
 * Today's bar is left out until 4:20 PM ET, as in getDailyBars. A symbol
 * Alpaca refuses ("invalid symbol") is dropped and the rest asked again; a
 * symbol it doesn't know is simply absent.
 */
export async function getDailyBarsMany(
  symbols: string[],
  start: string,
  opts: { creds?: AlpacaCredentials; caller?: QuoteCaller; now?: Date } = {},
): Promise<Record<string, DailyBar[]>> {
  const now = opts.now ?? new Date();
  const et = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const part = (t: string) => et.find((p) => p.type === t)?.value ?? "";
  const todayEt = `${part("year")}-${part("month")}-${part("day")}`;
  const todayFinished = Number(part("hour")) * 60 + Number(part("minute")) >= 16 * 60 + 20;

  type Bar = { t: string; o: number; h: number; l: number; c: number; v: number };
  let asked = symbols.map((s) => s.toUpperCase());
  for (;;) {
    const out: Record<string, DailyBar[]> = {};
    try {
      let page: string | undefined;
      for (let i = 0; i < 200; i++) {
        const body = await marketDataGet<{ bars?: Record<string, Bar[]> | null; next_page_token?: string | null }>(
          "/bars",
          {
            symbols: asked.join(","),
            timeframe: "1Day",
            start,
            end: now.toISOString(),
            adjustment: BAR_ADJUSTMENT,
            limit: "10000",
            ...(page ? { page_token: page } : {}),
          },
          { creds: opts.creds, caller: opts.caller, label: `getDailyBarsMany(${asked.length} symbols)` },
        );
        for (const [symbol, bars] of Object.entries(body.bars ?? {})) {
          const list = (out[symbol.toUpperCase()] ??= []);
          for (const b of bars) {
            // Daily bars are stamped at midnight ET (04:00/05:00Z): the UTC date is the session date.
            const date = String(b.t).slice(0, 10);
            if (date === todayEt && !todayFinished) continue;
            if (![b.o, b.h, b.l, b.c].every((x) => typeof x === "number" && Number.isFinite(x))) continue;
            list.push({ date, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v ?? 0 });
          }
        }
        page = body.next_page_token ?? undefined;
        if (!page) break;
      }
      return out;
    } catch (err) {
      const bad = /invalid symbol: ([^\s"}]+)/.exec(err instanceof Error ? err.message : "")?.[1];
      if (!bad || !asked.includes(bad)) throw err;
      console.warn(`[alpaca] getDailyBarsMany: ${bad} is not a symbol Alpaca prices — asked again without it`);
      asked = asked.filter((s) => s !== bad);
      if (asked.length === 0) return {};
    }
  }
}

/** A five-minute bar: when it began (ms), its open and its close. */
export interface FiveMinuteBar {
  at: number;
  open: number;
  close: number;
}

/** One session's five-minute bars for a symbol (`ymd`, New York), 9:30 to the bell, ascending. Throws when they can't be read, or there are none. */
export async function getFiveMinuteBars(symbol: string, ymd: string, creds?: AlpacaCredentials): Promise<FiveMinuteBar[]> {
  const body = await marketDataGet<{ bars?: Record<string, { t: string; o: number; c: number }[]> | null }>(
    "/bars",
    {
      symbols: symbol,
      timeframe: "5Min",
      start: sessionOpenAt(ymd).toISOString(),
      // The bar that begins at the bell is after hours.
      end: new Date(sessionCloseAt(ymd).getTime() - 1).toISOString(),
      adjustment: BAR_ADJUSTMENT,
      limit: "10000",
    },
    { creds, label: `getFiveMinuteBars(${symbol} ${ymd})` },
  );
  const bars = body.bars?.[symbol] ?? [];
  if (!bars.length) throw new Error(`Alpaca has no five-minute bars for ${symbol} on ${ymd}`);
  return bars.map((b) => ({ at: Date.parse(b.t), open: b.o, close: b.c }));
}

/**
 * Today's session bar for many symbols in one call — consolidated (SIP)
 * volume to the minute, and at 16:20 ET the day's close. Read by the
 * trigger evaluator for volume and gap and by its close pass
 * (DAV-247). IEX volume is ~2% of the tape. Until 2026-09-25 the plan
 * refused SIP bars newer than 15 minutes, so this ended 16 minutes ago.
 *
 * Only a bar dated today (ET) is returned — before the open the "today" bar
 * holds overnight prints and must not be read as the session. Fail-open:
 * any error returns what was gathered, logged.
 */
export async function getTodaySessionBars(
  symbols: string[],
  creds?: AlpacaCredentials,
  now: Date = new Date(),
  caller: QuoteCaller = "other",
): Promise<Record<string, { close: number; high: number; low: number; volume: number }>> {
  const out: Record<string, { close: number; high: number; low: number; volume: number }> = {};
  if (symbols.length === 0) return out;
  const todayEt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const end = now.toISOString();
  for (let i = 0; i < symbols.length; i += 100) {
    const chunk = symbols.slice(i, i + 100);
    try {
      const body = await marketDataGet<{
        bars?: Record<string, { t: string; c: number; h: number; l: number; v: number }[]>;
      }>(
        "/bars",
        { symbols: chunk.join(","), timeframe: "1Day", start: todayEt, end, limit: "10000" },
        { creds, caller, label: `getTodaySessionBars(${chunk.length} symbols)` },
      );
      for (const [symbol, rows] of Object.entries(body.bars ?? {})) {
        const today = rows.find((r) => String(r.t).slice(0, 10) === todayEt);
        if (today) out[symbol.toUpperCase()] = { close: today.c, high: today.h, low: today.l, volume: today.v };
      }
    } catch (err) {
      console.warn(
        `[getTodaySessionBars] lookup failed (${chunk.length} symbols):`,
        err instanceof Error ? err.message : err,
      );
    }
  }
  return out;
}

