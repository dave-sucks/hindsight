/**
 * The stock table's rows, read off a stock's facts (lib/agent/stock-facts.ts):
 * the same load get_theses and the thesis sheet read, so no two surfaces
 * disagree about a stock. get_theses builds its analyst's table from the
 * facts it already loaded; `loadStockTable` reads the account's.
 *
 * A stock's market columns (MARKET_COLUMNS) have one writer, `marketCells`, for
 * every row that carries them: our stocks here and any stock in get_stocks
 * (ER-150). Each number has one source, the same on both: the live quote, the
 * indicator snapshot the triggers read, the day's listing, the saved GICS place
 * and the earnings calendar (`MarketFacts`).
 */
import { getStockGics, type StockGics } from "@/lib/universe/stock-gics";
import { gicsIndustryCell } from "@/lib/universe/gics";
import { tradeWords } from "@/lib/agent/proposal-line";
import { prisma } from "@/lib/prisma";
import type { AlpacaCredentials } from "@/lib/alpaca";
import { loadStockFacts, type FactsRow, type StockFacts } from "@/lib/agent/stock-facts";
import { situationTags } from "@/lib/agent/situations";
import { movePctOverSessions, toIndicatorSnapshot, volumeRatio, type IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import { computePriceStructure } from "@/lib/market-data/price-structure";
import { storedBars } from "@/lib/market-data/screen-table";
import { EARNINGS_LOOKAHEAD_DAYS, fetchEarningsWindow } from "@/lib/agent/triggers/earnings";
import { getCalendarForSymbol } from "@/lib/market-data/earnings-calendar";
import { sortStockRows, type StockTable, type StockTableRow } from "@/lib/agent/stock-table";
import { windowOpens } from "@/lib/agent/triggers/condition/read";
import { lineCell, lineStates, type LineContext, type LineState } from "@/lib/agent/triggers/distance";
import { conditionSentence, shapeOf } from "@/lib/agent/triggers/condition";
import type { Trigger } from "@/lib/agent/triggers/types";
import { isMarketOpen, lastSessionDay } from "@/lib/market-hours";
import { getOffHoursMoves, type OffHoursMove } from "@/lib/market-data/off-hours-move";

/** The thesis columns a table row reads beyond the facts' own. */
export type TableThesis = FactsRow & { conviction?: string | null; outlook?: string | null; setupId?: string | null; researchRun: { agentConfigId?: string | null; agentConfig?: { name: string | null } | null } | null };

const pct = (now: number | null | undefined, then: number | null | undefined): number | null =>
  now != null && then != null && then > 0 ? ((now - then) / then) * 100 : null;
/** Our status on a stock, in the words every row says it: up front, in get_theses and in get_stocks. */
export const STATUS_WORD: Record<string, string> = { HOLDING: "held", WATCHING: "watch", PROMOTED: "promoted", PASSED: "passed", RETIRED: "retired" };

/** The trades on a stock that wait for the owner, in the trade's own words (`tradeWords`, the one every trade line uses): "Sell 300 sh". */
function waitingLine(proposals: Array<{ side?: string; intent?: string | null; direction?: string | null; quantity?: number; moveTo?: string | null }>): string | null {
  if (proposals.length === 0) return null;
  return proposals.map((p) => tradeWords(p)).join(", ");
}

const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Our stocks' next report dates: YYYY-MM-DD, or null when the stock's calendar
 * couldn't be read (a failed read is not "nothing scheduled"; the cell says
 * so). The market's calendar for the next two weeks (the call the trigger
 * check makes), then each stock not on it asked for on its own, through the
 * one symbol read (getCalendarForSymbol, which counts today in Eastern time):
 * the whole market's calendar stops at 1,500 rows, short of a quarter. When
 * the market's calendar fails, every stock is asked for on its own. A stock
 * with nothing scheduled isn't in the map.
 */
export async function nextReports(now: Date, tickers: string[] = []): Promise<Map<string, string | null>> {
  const window = await fetchEarningsWindow({ now, lookbackDays: 0, lookaheadDays: EARNINGS_LOOKAHEAD_DAYS }).catch(() => null);
  const out = new Map<string, string | null>(window && !window.error ? Array.from(window.upcoming, ([ticker, r]) => [ticker.toUpperCase(), r.reportDate]) : []);
  const missing = [...new Set(tickers.map((t) => t.toUpperCase()))].filter((t) => !out.has(t));
  await Promise.all(
    missing.map(async (symbol) => {
      const read = await getCalendarForSymbol(symbol, now).catch(() => ({ next: null, failed: true }));
      if (read.failed) out.set(symbol, null);
      else if (read.next) out.set(symbol, read.next.reportDate);
    }),
  );
  return out;
}

/** Each stock's market value from the day's listing, by ticker; a stock not listed is left out. */
export async function marketCaps(tickers: string[]): Promise<Map<string, number>> {
  if (tickers.length === 0) return new Map();
  // A listing that can't be read leaves every cap out; the rest of the table is read as ever.
  const rows = await (async () => prisma.stockListing.findMany({ where: { symbol: { in: [...new Set(tickers.map((t) => t.toUpperCase()))] } }, select: { symbol: true, marketCap: true } }))().catch(() => []);
  return new Map(rows.filter((r) => r.marketCap != null && r.marketCap > 0).map((r) => [r.symbol, r.marketCap!]));
}

/** When each watch began and the price then: the first save on the stock that carries a price. */
export async function watchStarts(ids: string[]): Promise<Map<string, { at: Date; price: number }>> {
  if (ids.length === 0) return new Map();
  const first = await prisma.thesisUpdate
    .findMany({
      where: { thesisId: { in: ids }, priceAtTime: { not: null } },
      orderBy: { timestamp: "asc" },
      distinct: ["thesisId"],
      select: { thesisId: true, timestamp: true, priceAtTime: true },
    })
    .catch(() => []);
  return new Map(first.filter((u) => u.priceAtTime != null && u.priceAtTime > 0).map((u) => [u.thesisId, { at: u.timestamp, price: u.priceAtTime! }]));
}

/** What pricing a stock's lines reads, off its facts: the trigger check's own context, as far as a line needs it. */
export function lineContext(t: { id: string; ticker: string; direction: string | null }, load: StockFacts["load"], street?: LineContext["street"]): LineContext {
  const price = load.livePrice[t.ticker];
  const day = load.dayChange[t.ticker];
  const pos = load.positions.get(t.id);
  return {
    // A day's change we don't have is unknown (NaN), never 0: a move on the day then has no line.
    latestQuote: price != null && price > 0 ? { price, changePct: typeof day === "number" ? day : Number.NaN } : undefined,
    indicators: load.indicators.get(t.ticker.toUpperCase()) ?? null,
    street: street ?? null,
    position: pos ? { avgCost: pos.avgCost, peakPrice: pos.peakPrice } : null,
    thesis: { direction: t.direction },
  };
}

/**
 * A watch's nearest buy as a cell: met first, then the nearest line; a buy
 * with no price line (a report, RSI) by its sentence; "none" with no buy.
 */
export function buyCell(ladder: Trigger[], x: LineContext, eventDate: Date | null, now: Date): string {
  const buys = ladder.filter((t) => t.action === "ENTER");
  if (buys.length === 0) return "none";
  const price = x.latestQuote?.price;
  const priced = buys
    .map((t) => {
      const w = shapeOf(t.predicate);
      const lines = w ? lineStates(w, x) : [];
      // An "and" is met when every priced condition is; it is as far as its farthest.
      const far = lines.reduce<LineState | null>((a, l) => (a == null || Math.abs(l.toLinePct) > Math.abs(a.toLinePct) ? l : a), null);
      const opens = w ? windowOpens(w, eventDate) : null;
      return far && price != null ? { cell: lineCell(far, price), met: lines.every((l) => l.met), dist: Math.abs(far.toLinePct), opens } : null;
    })
    .filter((b): b is NonNullable<typeof b> => b != null)
    .sort((a, b) => Number(b.met) - Number(a.met) || a.dist - b.dist);
  const best = priced[0];
  if (!best) return conditionSentence(buys[0].predicate);
  const notYet = best.opens && best.opens > isoDay(now) ? ` · window opens ${new Date(`${best.opens}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" })}` : "";
  return best.cell + notYet;
}

/** A holding's floor as a cell: the tightest protective sale (ladder-health), priced by the check's reader. */
export function floorCell(ladder: Trigger[], floorTriggerId: string | null | undefined, x: LineContext): string {
  const t = floorTriggerId ? ladder.find((r) => r.id === floorTriggerId) : null;
  const w = t ? shapeOf(t.predicate) : null;
  const line = w ? lineStates(w, x)[0] : null;
  const price = x.latestQuote?.price;
  return line && price != null ? lineCell(line, price) : "none";
}

/**
 * While the market is shut, how each stock has traded since its last close (lib/market-data/off-hours-move.ts):
 * the move a trader reads before the open (gap g-reviewer-premarket, MU down 5.9% before the open on Dec 7).
 * Outside the session the facts' price is that close; only a close from the last session counts, so a stock
 * that hasn't traded since (a halt) has none. A split since the close puts the close in today's shares, as the
 * quote's own prior close is (live-quote.ts), so a 10-for-1 doesn't read as -90%. Empty in the session, and when
 * the bars can't be read.
 */
export async function sinceCloseMoves(
  prices: Pick<StockFacts["load"], "livePrice" | "priceAsOf">,
  tickers: string[],
  opts: { creds?: AlpacaCredentials; now?: Date } = {},
): Promise<Map<string, OffHoursMove>> {
  const now = opts.now ?? new Date();
  if (isMarketOpen(now) || tickers.length === 0) return new Map();
  try {
    const { splitsFor, splitFactor } = await import("@/lib/market-data/live-quote");
    const splits = await splitsFor(now, { caller: "other", creds: opts.creds });
    const since = lastSessionDay(now);
    const dayOf = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const today = dayOf(now);
    const closes = new Map(
      [...new Set(tickers)].flatMap((ticker) => {
        const close = prices.livePrice[ticker];
        const asOf = prices.priceAsOf[ticker];
        const at = asOf ? new Date(asOf) : null;
        if (!(close != null && close > 0) || !at || Number.isNaN(at.getTime()) || dayOf(at) < since) return [];
        const up = ticker.toUpperCase();
        return [[up, { close: close * splitFactor(splits[up] ?? [], dayOf(at), today), at }] as const];
      }),
    );
    return await getOffHoursMoves(closes, now);
  } catch (err) {
    console.warn(`[stock-table] the moves since the close couldn't be read: ${err instanceof Error ? err.message : err}`);
    return new Map();
  }
}

/** The facts one stock's market columns are written from: one source each, the same for every row (ER-150). */
export interface MarketFacts {
  /** The live quote (live-quote.ts): the latest trade in the session, the last close outside it; its time, the day's move and volume. */
  price: number | null;
  priceAt: string | null;
  dayPct: number | null;
  dayVolume: number | null;
  /** The indicator snapshot the triggers read (TickerIndicators): the averages, the 52-week high, the last closes, the normal volume, the strength against the S&P. */
  snap: IndicatorSnapshot | null;
  /** The company's value from the day's listing (`marketCaps`). */
  marketCap: number | null;
  /** The saved GICS place's industry (`getStockGics`). */
  industry: string | null;
  /** The earnings calendar (`nextReports`), as the earnings trigger reads it: a date; null when it couldn't be read; absent when nothing is scheduled. */
  report?: string | null;
  /** While the market is shut, the move since the close (`sinceCloseMoves`). */
  sinceClose?: OffHoursMove;
}

/** The market columns' cells, as a row carries them. */
export type MarketCells = Pick<
  StockTableRow,
  "industry" | "price" | "dayPct" | "sinceClosePct" | "sinceCloseShares" | "volume" | "move5dPct" | "vsSpy1M" | "vsSpy3M" | "vs21dPct" | "vs50dPct" | "offHighPct" | "marketCap" | "nextReport" | "reportNotRead" | "reportDays"
>;

const average = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * The one writer of a stock's market columns. Every move is the price now against its level: the 21-day is the
 * average of the last 21 closes (the screen table's vs_sma21), the 50-day and the 52-week high the snapshot's, the
 * 5-day the close 5 sessions back; the volume is the day's so far against its normal by this time of day. Pure.
 */
export function marketCells(m: MarketFacts, now: Date): MarketCells {
  const { snap, price } = m;
  const last21 = snap && snap.closes.length >= 21 ? snap.closes.slice(-21) : null;
  return {
    industry: m.industry,
    price,
    dayPct: m.dayPct,
    ...(m.sinceClose ? { sinceClosePct: m.sinceClose.pct, sinceCloseShares: m.sinceClose.shares } : {}),
    // Read at the price's own time: a stock with no print yet today still carries yesterday's whole day.
    volume: snap ? volumeRatio(snap, m.dayVolume, m.priceAt ? new Date(m.priceAt) : undefined) : null,
    move5dPct: snap && price != null ? movePctOverSessions(snap, price, 5) : null,
    vsSpy1M: snap?.rsVsSpy?.["1M"] ?? null,
    vsSpy3M: snap?.rsVsSpy?.["3M"] ?? null,
    vs21dPct: last21 ? pct(price, average(last21)) : null,
    vs50dPct: pct(price, snap?.sma?.[50]),
    offHighPct: pct(price, snap?.high52w),
    marketCap: m.marketCap,
    nextReport: m.report ?? null,
    ...(m.report === null ? { reportNotRead: true as const } : {}),
    reportDays: m.report ? Math.round((new Date(`${m.report}T12:00:00Z`).getTime() - new Date(`${isoDay(now)}T12:00:00Z`).getTime()) / DAY) : null,
  };
}

/**
 * A stock with no stored snapshot (one outside the book): the same snapshot, computed by the function that writes
 * them (`toIndicatorSnapshot`) from its stored year (DailyPrice), through `through` when given. One that can't be
 * read is left out.
 */
export async function snapshotsFromStoredYear(tickers: string[], through?: string): Promise<Map<string, IndicatorSnapshot>> {
  const out = new Map<string, IndicatorSnapshot>();
  if (tickers.length === 0) return out;
  try {
    const bars = await storedBars([...new Set([...tickers, "SPY"])], through);
    const spy = bars.get("SPY") ?? [];
    for (const t of tickers) {
      const own = bars.get(t) ?? [];
      const structure = own.length >= 2 ? computePriceStructure({ bars: own, spyBars: spy }) : null;
      if (structure) out.set(t, toIndicatorSnapshot(structure, own, spy));
    }
  } catch (err) {
    console.warn(`[stock-table] the stored years couldn't be read: ${err instanceof Error ? err.message : err}`);
  }
  return out;
}

/** Any stocks' market facts, each from its one source (`MarketFacts`), read once for all of them. A read that fails leaves its cells empty. */
export async function loadMarketFacts(tickers: string[], opts: { now?: Date; creds?: AlpacaCredentials } = {}): Promise<Map<string, MarketFacts>> {
  const now = opts.now ?? new Date();
  const all = [...new Set(tickers.map((t) => t.toUpperCase()))];
  if (all.length === 0) return new Map();
  const [quotes, stored, caps, places, reports] = await Promise.all([
    getLiveQuotes(all, { caller: "other", creds: opts.creds, now }).catch(() => ({}) as Awaited<ReturnType<typeof getLiveQuotes>>),
    loadIndicatorSnapshots(all, now).catch(() => new Map<string, IndicatorSnapshot>()),
    marketCaps(all),
    getStockGics(all).catch(() => new Map<string, StockGics>()),
    nextReports(now, all).catch(() => new Map<string, string | null>(all.map((t) => [t, null]))),
  ]);
  const snaps = new Map(stored);
  for (const [t, snap] of await snapshotsFromStoredYear(all.filter((t) => !snaps.has(t)))) snaps.set(t, snap);
  const livePrice: Record<string, number> = {};
  const priceAsOf: Record<string, string> = {};
  for (const t of all) {
    const q = quotes[t]?.quote;
    if (q && q.c > 0) {
      livePrice[t] = q.c;
      priceAsOf[t] = new Date(q.t * 1000).toISOString();
    }
  }
  const sinceClose = await sinceCloseMoves({ livePrice, priceAsOf }, all, { creds: opts.creds, now });
  return new Map(
    all.map((t) => {
      const q = quotes[t]?.quote;
      const facts: MarketFacts = {
        price: livePrice[t] ?? null,
        priceAt: priceAsOf[t] ?? null,
        dayPct: q?.dp ?? null,
        dayVolume: q?.v ?? null,
        snap: snaps.get(t) ?? null,
        marketCap: caps.get(t) ?? null,
        industry: gicsIndustryCell(places.get(t)?.place.subIndustry.code),
        ...(reports.has(t) ? { report: reports.get(t) } : {}),
        ...(sinceClose.has(t) ? { sinceClose: sinceClose.get(t)! } : {}),
      };
      return [t, facts] as const;
    }),
  );
}

/** The table for these stocks, off facts already loaded for them. */
export function stockTableFromFacts(
  theses: TableThesis[],
  facts: StockFacts,
  opts: {
    nameAnalyst: boolean;
    /** Each stock's next report (nextReports): a date, or null when its calendar couldn't be read. */
    reports: Map<string, string | null> | null;
    watchStarts?: Map<string, { at: Date; price: number }>;
    /** Each stock's saved GICS place (getStockGics), for the Industry column; absent, every stock reads as not classified. */
    places?: Map<string, StockGics>;
    /** While the market is shut, each stock's move since the close (sinceCloseMoves), by ticker. */
    sinceClose?: Map<string, OffHoursMove>;
    /** Each stock's market value (marketCaps), by ticker. */
    caps?: Map<string, number>;
  },
): StockTable {
  const { load } = facts;
  const now = facts.now;
  const days = (from: Date) => Math.max(0, Math.floor((now.getTime() - from.getTime()) / DAY));
  const rows: StockTableRow[] = theses.map((t) => {
    const price = load.livePrice[t.ticker] ?? null;
    const snap = load.indicators.get(t.ticker.toUpperCase()) ?? null;
    const held = t.status === "HOLDING";
    const pos = held ? (load.positions.get(t.id) ?? null) : null;
    const sources = facts.sources.get(t.id);
    const ladder = (load.ladders.get(t.id) ?? []) as Trigger[];
    const x = lineContext(t, load);
    const start = held ? null : (opts.watchStarts?.get(t.id) ?? null);
    const peak = pos?.peakPrice != null && price != null ? Math.max(pos.peakPrice, price) : (pos?.peakPrice ?? null);
    const T = t.ticker.toUpperCase();
    const market = marketCells(
      {
        price,
        priceAt: load.priceAsOf[t.ticker] ?? null,
        dayPct: load.dayChange[t.ticker] ?? null,
        dayVolume: load.dayVolume[t.ticker] ?? null,
        snap,
        marketCap: opts.caps?.get(T) ?? null,
        industry: gicsIndustryCell(opts.places?.get(T)?.place.subIndustry.code),
        ...(opts.reports?.has(T) ? { report: opts.reports.get(T) } : {}),
        ...(opts.sinceClose?.has(T) ? { sinceClose: opts.sinceClose.get(T)! } : {}),
      },
      now,
    );
    return {
      id: t.id,
      ticker: T,
      status: STATUS_WORD[t.status] ?? t.status.toLowerCase(),
      analyst: opts.nameAnalyst ? (t.researchRun?.agentConfig?.name ?? null) : null,
      situations: sources ? situationTags(sources) : [],
      playbook: t.setupId ?? null,
      ...market,
      buy: held ? null : buyCell(ladder, x, t.catalystDate, now),
      sinceWatchPct: start ? pct(price, start.price) : null,
      watchDays: start ? days(start.at) : null,
      shares: pos ? pos.quantity : null,
      valueUsd: pos && price != null ? pos.quantity * price : null,
      weightPct: pos && price != null && load.equity != null && load.equity > 0 ? ((pos.quantity * price) / load.equity) * 100 : null,
      gainUsd: pos && price != null && pos.avgCost != null ? pos.quantity * (price - pos.avgCost) : null,
      heldDays: pos?.openedAt ? days(new Date(pos.openedAt)) : null,
      sinceBuyPct: pct(price, pos?.avgCost),
      floor: held ? floorCell(ladder, facts.resolved.get(t.id)?.ladderHealth?.floor?.triggerId, x) : null,
      offPeakPct: pct(price, peak),
      outlook: t.outlook ?? (t.direction === "LONG" || t.direction === "SHORT" ? "not rated" : null),
      conviction: t.conviction ?? null,
      waiting: waitingLine(load.proposals.get(t.id) ?? []),
    };
  });
  const asOf = Object.values(load.priceAsOf).sort().at(-1) ?? null;
  return { asOf, rows: sortStockRows(rows) };
}

/** The account's table: every stock held or watched in one book (paper or live), each naming its analyst. Null when it can't be read. */
export async function loadStockTable(args: {
  userId: string;
  accountId: string;
  environment: "PAPER" | "LIVE";
  alpacaCreds?: AlpacaCredentials;
  now?: Date;
  /** Only these stocks: the line a tool's reply gives the stock it acted on. */
  tickers?: readonly string[];
}): Promise<StockTable | null> {
  try {
    const theses = await prisma.thesis.findMany({
      where: {
        userId: args.userId,
        status: { in: ["HOLDING", "WATCHING", "PROMOTED"] },
        ...(args.tickers ? { ticker: { in: args.tickers.map((t) => t.toUpperCase()) } } : {}),
        researchRun: { agentConfig: { accountId: args.accountId, tradingEnvironment: args.environment } },
      },
      orderBy: [{ ticker: "asc" }, { id: "asc" }],
      select: {
        id: true,
        ticker: true,
        status: true,
        direction: true,
        triggers: true,
        catalystDate: true,
        createdAt: true,
        setupId: true,
        outlook: true,
        conviction: true,
        researchRun: { select: { agentConfigId: true, agentConfig: { select: { name: true } } } },
      },
    });
    const [facts, reports, starts, places, caps] = await Promise.all([
      loadStockFacts(theses, { userId: args.userId, runEnvironment: args.environment, alpacaCreds: args.alpacaCreds, accountId: args.accountId, slots: null }),
      nextReports(args.now ?? new Date(), theses.map((t) => t.ticker)),
      watchStarts(theses.filter((t) => t.status !== "HOLDING").map((t) => t.id)),
      getStockGics(theses.map((t) => t.ticker)).catch(() => new Map<string, StockGics>()),
      marketCaps(theses.map((t) => t.ticker)),
    ]);
    const sinceClose = await sinceCloseMoves(facts.load, theses.map((t) => t.ticker), { creds: args.alpacaCreds, now: args.now });
    return stockTableFromFacts(theses, facts, { nameAnalyst: true, reports, watchStarts: starts, places, sinceClose, caps });
  } catch (err) {
    console.warn("[stock-table] the account's table couldn't be read:", err);
    return null;
  }
}
