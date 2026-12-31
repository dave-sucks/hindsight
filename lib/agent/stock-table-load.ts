/**
 * The stock table's rows, read off a stock's facts (lib/agent/stock-facts.ts):
 * the same load get_stocks and the thesis sheet read, so no two surfaces
 * disagree about a stock. get_stocks builds its analyst's table from the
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
import { situationTags, situationsFor } from "@/lib/agent/situations";
import { movePctOverSessions, toIndicatorSnapshot, volumeRatio, type IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import { computePriceStructure } from "@/lib/market-data/price-structure";
import { storedBars } from "@/lib/market-data/screen-table";
import { EARNINGS_LOOKAHEAD_DAYS, fetchEarningsWindow } from "@/lib/agent/triggers/earnings";
import { getCalendarForSymbol } from "@/lib/market-data/earnings-calendar";
import { savedNextReports } from "@/lib/market-data/report-results";
import { sortStockRowsBy, type SinceFacts, type StockTable, type StockTableRow } from "@/lib/agent/stock-table";
import { openPositionCells, soldPositionWords } from "@/lib/agent/position-line";
import { soldByWords } from "@/lib/agent/sold-review";
import { positionsOfTheses } from "@/lib/trading/position-thesis";
import { positionCosts } from "@/lib/trading/sale-result";
import { lineStates, lineWords, type LineState } from "@/lib/agent/triggers/distance";
import { conditionsOf, shapeOf, whenText } from "@/lib/agent/triggers/condition";
import { conditionHolds } from "@/lib/agent/triggers/evaluate";
import { sentenceOf } from "@/lib/agent/triggers/condition/describe";
import type { Trigger } from "@/lib/agent/triggers/types";
import { readStocks, type StockRead } from "@/lib/agent/triggers/check-read";
import { firstBuysOf, type FirstBuy } from "@/lib/trading/first-buy";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { lastCloseAt, moveFrom, type DayBar } from "@/lib/discovery/pick-grades";
import { ENDED_STATUSES } from "@/lib/thesis-status";
import { opinionsWritten, type OpinionWritten } from "@/lib/thesis/opinion-written";
import { priceNowOf } from "@/lib/agent/proposal-line";
import { loadSpyAt } from "@/lib/market-data/spy-at";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { isMarketOpen, lastSessionDay } from "@/lib/market-hours";
import { getOffHoursMoves, type OffHoursMove } from "@/lib/market-data/off-hours-move";

/** The thesis columns a table row reads beyond the facts' own. */
export type TableThesis = FactsRow & Partial<Pick<StartThesis, "retiredReason" | "closedAt" | "updatedAt">> & { conviction?: string | null; outlook?: string | null; setupId?: string | null; researchRun: { agentConfigId?: string | null; agentConfig?: { name: string | null } | null } | null };

const pct = (now: number | null | undefined, then: number | null | undefined): number | null =>
  now != null && then != null && then > 0 ? ((now - then) / then) * 100 : null;
/** Our status on a stock, in the words every row says it: up front and in get_stocks. */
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
 * so). The market's calendar for the next two weeks, read now (the call the
 * trigger check makes); past it, the dates the evening read saved
 * (savedNextReports); then each stock with neither asked for on its own, through
 * the one symbol read (getCalendarForSymbol, which counts today in Eastern
 * time). One call a stock for a whole book, beside one a stock for its
 * headlines, is more than the vendor allows in a minute. A stock with nothing
 * scheduled isn't in the map.
 */
export async function nextReports(now: Date, tickers: string[] = []): Promise<Map<string, string | null>> {
  const window = await fetchEarningsWindow({ now, lookbackDays: 0, lookaheadDays: EARNINGS_LOOKAHEAD_DAYS }).catch(() => null);
  const live = window && !window.error ? window.upcoming : null;
  const out = new Map<string, string | null>(Array.from(live ?? [], ([ticker, r]) => [ticker.toUpperCase(), r.reportDate]));
  const unlisted = [...new Set(tickers.map((t) => t.toUpperCase()))].filter((t) => !out.has(t));
  const today = now.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const saved = await savedNextReports(unlisted, today).catch(() => new Map<string, string>());
  // A saved date inside the two weeks just read, and not on that calendar, has moved or already posted, as one of today may have when that read failed: that stock is asked for.
  const readTo = live ? isoDay(new Date(now.getTime() + EARNINGS_LOOKAHEAD_DAYS * DAY)) : today;
  for (const [ticker, date] of saved) if (date > readTo) out.set(ticker, date);
  await Promise.all(
    unlisted.filter((t) => !out.has(t)).map(async (symbol) => {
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

/** Where a thesis's status began, before the price now is set against it: `SinceFacts` (lib/agent/stock-table.ts) without its move and days. */
export type SinceStart = Pick<SinceFacts, "from" | "price" | "spPct"> & {
  at: Date;
};

/** A thesis as `sinceStarts` reads it: its status, and for one that ended, what its row keeps of the end. */
type StartThesis = {
  id: string;
  status: string;
  ticker?: string;
  retiredReason?: string | null;
  closedAt?: Date | null;
  updatedAt?: Date;
};

/** How a thesis ended, the word the Since cell and the Status say: passed, or retired as sold, replaced or dropped (INVALIDATED reads as dropped). */
function endedAs(status: string, retiredReason: string | null | undefined): "passed" | "sold" | "replaced" | "dropped" | null {
  if (status === "PASSED") return "passed";
  if (status !== "RETIRED") return null;
  return retiredReason === "SOLD" ? "sold" : retiredReason === "REPLACED" ? "replaced" : "dropped";
}

/** The status change that passed on or retired each thesis, read off its Activity: its words, and a retirement's reason. */
async function endingsOf(ids: string[]): Promise<Map<string, { at: Date; why: string | null; retiredReason: string | null }>> {
  const rows = ids.length
    ? await prisma.thesisUpdate.findMany({
        where: { thesisId: { in: ids }, OR: ENDED_STATUSES.map((to) => ({ fieldChanges: { path: ["status", "to"], equals: to } })) },
        orderBy: { timestamp: "desc" },
        select: { thesisId: true, timestamp: true, rationale: true, fieldChanges: true },
      })
    : [];
  const out = new Map<string, { at: Date; why: string | null; retiredReason: string | null }>();
  for (const r of rows) {
    if (out.has(r.thesisId)) continue;
    const reason = (r.fieldChanges as { retiredReason?: { to?: unknown } } | null)?.retiredReason?.to;
    out.set(r.thesisId, { at: r.timestamp, why: r.rationale?.replace(/^\[USER\]\s*/, "") || null, retiredReason: typeof reason === "string" ? reason : null });
  }
  return out;
}

/** The day a thesis ended: its status change's Activity line; one from before they were kept, its closedAt, else its last update. */
const endedOn = (x: { changedAt?: Date | null; closedAt?: Date | null; updatedAt: Date }): Date => x.changedAt ?? x.closedAt ?? x.updatedAt;

/** Why each thesis passed on or retired ended, as written, and the day it was: the newest look at it since, else its ending's Activity line, else the reason it closed with. */
export async function whyEnded(ids: string[]): Promise<Map<string, { at: Date; why: string }>> {
  if (ids.length === 0) return new Map();
  const [theses, endings] = await Promise.all([
    prisma.thesis.findMany({
      where: { id: { in: ids } },
      select: { id: true, closeReason: true, invalidReason: true, closedAt: true, updatedAt: true, updates: { where: { type: "REVIEWED" }, orderBy: { timestamp: "desc" }, take: 1, select: { timestamp: true, rationale: true } } },
    }),
    endingsOf(ids),
  ]);
  return new Map(
    theses.flatMap((t) => {
      const end = endings.get(t.id);
      const look = end && t.updates[0]?.rationale && t.updates[0].timestamp > end.at ? t.updates[0] : null;
      const why = look?.rationale ?? end?.why ?? t.closeReason ?? t.invalidReason;
      return why ? [[t.id, { at: look?.timestamp ?? endedOn({ changedAt: end?.at, closedAt: t.closedAt, updatedAt: t.updatedAt }), why }] as const] : [];
    }),
  );
}

/** The ids of the theses passed on or retired that match, newest ended first, cut to the limit, and how many more. */
export async function endedTheses(where: object, opts: { limit: number; since?: Date | null }): Promise<{ ids: string[]; more: number }> {
  const found = await prisma.thesis.findMany({ where, select: { id: true, closedAt: true, updatedAt: true } });
  const endings = await endingsOf(found.map((r) => r.id));
  const all = found
    .map((r) => ({ id: r.id, on: endedOn({ changedAt: endings.get(r.id)?.at, closedAt: r.closedAt, updatedAt: r.updatedAt }) }))
    .filter((x) => !opts.since || x.on >= opts.since)
    .sort((a, b) => b.on.getTime() - a.on.getTime());
  return { ids: all.slice(0, opts.limit).map((x) => x.id), more: Math.max(0, all.length - opts.limit) };
}

/**
 * Our status on a stock as its Status cell says it, the word alone: held, watch, promoted, passed, or how a retired
 * one ended (sold, dropped, replaced). Why it ended is in its opinion and its notes.
 */
export function statusCell(t: { status: string; retiredReason?: string | null }, start: Pick<SinceStart, "from"> | null | undefined): string {
  const word = STATUS_WORD[t.status] ?? t.status.toLowerCase();
  // How it ended, the same word its Since says (sinceStarts reads the ending's Activity line when the column is empty).
  const as = t.status === "RETIRED" && endedAs(t.status, t.retiredReason) ? (start?.from ?? endedAs(t.status, t.retiredReason)) : null;
  return as || word;
}

/**
 * Where each thesis's status began, by thesis id: a holding's first buy (its open position's first filled buy, by the
 * position's id), a watch's first saved price (`watchStarts`, which the caller may already hold); and the S&P over the
 * same days, from SPY's price at that moment (`loadSpyAt`; for one that ended, its close, as the stock's is) to its
 * price now. A thesis whose start isn't on record is left out.
 */
export async function sinceStarts(
  theses: ReadonlyArray<StartThesis>,
  positions: StockFacts["load"]["positions"],
  opts: { now: Date; creds?: AlpacaCredentials; watchStarts?: Map<string, { at: Date; price: number }> },
): Promise<Map<string, SinceStart>> {
  const held = theses.flatMap((t) => (t.status === "HOLDING" && positions.get(t.id) ? [{ id: t.id, pos: positions.get(t.id)! }] : []));
  const ended = theses.filter((t) => endedAs(t.status, t.retiredReason) && t.ticker);
  const watched = theses.filter((t) => t.status !== "HOLDING" && !ended.includes(t)).map((t) => t.id);
  const [buys, watches, endings] = await Promise.all([
    firstBuysOf(held.map((h) => h.pos.id)).catch(() => new Map<string, FirstBuy>()),
    opts.watchStarts ? Promise.resolve(opts.watchStarts) : watchStarts(watched),
    endingsOf(ended.map((t) => t.id)).catch(() => new Map<string, { at: Date; why: string | null; retiredReason: string | null }>()),
  ]);
  const starts = new Map<string, Omit<SinceStart, "spPct">>();
  for (const h of held) {
    const b = buys.get(h.pos.id);
    if (b && b.price > 0) starts.set(h.id, { from: "bought", at: new Date(b.at ?? h.pos.openedAt), price: b.price });
  }
  for (const id of watched) {
    const w = watches.get(id);
    if (w) starts.set(id, { from: "watch", at: w.at, price: w.price });
  }
  // One that ended: the day it was passed on or retired (endedOn), at that day's last close.
  const endedAt = new Map(ended.map((t) => [t.id, endedOn({ changedAt: endings.get(t.id)?.at, closedAt: t.closedAt ?? null, updatedAt: t.updatedAt ?? opts.now })] as const));
  if (starts.size === 0 && ended.length === 0) return new Map();
  const oldest = [...[...starts.values()].map((s) => s.at), ...endedAt.values()].reduce((a, at) => (at < a ? at : a), opts.now);
  const endedTickers = [...new Set(ended.map((t) => t.ticker!.toUpperCase()))];
  const [bars, quotes] = await Promise.all([
    loadDailyBars([BENCHMARK, ...endedTickers], etDateOf(new Date(oldest.getTime() - 7 * DAY))).catch(() => new Map<string, DayBar[]>()),
    getLiveQuotes([BENCHMARK], { caller: "other", creds: opts.creds, now: opts.now }).catch(() => ({}) as Awaited<ReturnType<typeof getLiveQuotes>>),
  ]);
  const spy = bars.get(BENCHMARK) ?? [];
  const spyNow = priceNowOf(quotes[BENCHMARK]?.quote, spy, opts.now)?.price ?? null;
  const spyAt = await loadSpyAt([...starts.values()].map((s) => s.at), spy, opts.creds);
  for (const t of ended) {
    const at = endedAt.get(t.id)!;
    const then = lastCloseAt(bars.get(t.ticker!.toUpperCase()) ?? [], at);
    const as = endedAs(t.status, t.retiredReason ?? endings.get(t.id)?.retiredReason)!;
    // With no close on record for that day (price 0), the Since cell says nothing.
    starts.set(t.id, { from: as, at, price: then && then.close > 0 ? then.close : 0 });
  }
  return new Map(
    [...starts].map(([id, s]) => {
      const move = moveFrom(endedAt.has(id) ? lastCloseAt(spy, s.at)?.close : spyAt(s.at), spyNow);
      return [id, { ...s, spPct: move != null ? move * 100 : null }] as const;
    }),
  );
}

/** A thesis's Since: its start against the price now, the days since and the S&P over them; none without a price then. */
export function sinceOf(start: SinceStart | null | undefined, price: number | null, now: Date): SinceFacts | null {
  return start && start.price > 0 ? { from: start.from, on: start.at.toISOString(), price: start.price, pct: pct(price, start.price), days: Math.max(0, Math.floor((now.getTime() - start.at.getTime()) / DAY)), spPct: start.spPct } : null;
}

/**
 * The last sale of each thesis that has one, by thesis id: its newest closed position (by the one link, its orders'
 * thesis id), as the position writer says a sold one ("sold 25 sh Dec 2 at $105.00, made +$125 (+5.0%)"), and who or
 * what sold it (`soldByWords`). For the theses we don't hold: a watch we sold before, a retired one.
 */
export async function lastSales(thesisIds: readonly string[]): Promise<Map<string, string>> {
  const links = await positionsOfTheses(thesisIds);
  if (links.size === 0) return new Map();
  const closed = await prisma.position.findMany({
    where: { id: { in: [...links.keys()] }, status: "CLOSED" },
    select: { id: true, quantity: true, avgCost: true, openedAt: true, closedAt: true, closePrice: true, realizedPnl: true, closeReason: true, closeSource: true },
  });
  const costs = await positionCosts(prisma, closed.map((p) => p.id)).catch(() => new Map<string, number>());
  const newest = new Map<string, (typeof closed)[number]>();
  for (const p of closed) {
    const id = links.get(p.id)!;
    const had = newest.get(id);
    if (!had || (p.closedAt ?? p.openedAt) > (had.closedAt ?? had.openedAt)) newest.set(id, p);
  }
  return new Map(
    [...newest].map(([id, p]) => {
      const by = soldByWords(p.closeReason ?? null, p.closeSource ?? null);
      return [id, `${soldPositionWords({ quantity: p.quantity > 0 ? p.quantity : null, avgCost: p.avgCost, openedAt: p.openedAt, closedAt: p.closedAt, closePrice: p.closePrice, realizedPnl: p.realizedPnl, cost: costs.get(p.id) ?? null })}${by ? `; ${by}` : ""}`];
    }),
  );
}

/** Each priced trigger's lines today off the trigger check's own read, each saying whether its trigger is true as a whole and, reached but not, which part isn't: the row's `lines` and the Triggers cell's words. */
export function linesNow(ladder: Trigger[], read: StockRead | undefined): Record<string, LineState[]> {
  if (!read) return {};
  return Object.fromEntries(ladder.flatMap((r) => {
    const w = shapeOf(r.predicate);
    const ls = w ? lineStates(w, read.ctx) : [];
    if (!w || !ls.length) return [];
    const holds = conditionHolds(r, read.ctx);
    // Each part as it stands, not against what the trigger already fired on; with a part the read couldn't load, none is named.
    const off = holds || !read.inHand(r) || !ls.every((l) => l.met) ? [] : conditionsOf(w).filter((c) => !conditionHolds({ predicate: c }, read.ctx));
    return [[r.id, ls.map((l) => ({ ...l, holds, ...(off.length ? { notTrue: whenText({ match: "all", conditions: off }) } : {}) }))] as const];
  }));
}

/** The stock's own triggers, not the rules it inherits from its analyst and the account. */
const ownTriggers = (ladder: Trigger[]) => ladder.filter((r) => ((r as { level?: string }).level ?? "THESIS") === "THESIS");

/** Each stock as the trigger check reads it (check-read.ts), off the quotes its facts read: what its lines are priced against. Empty when it can't be read. */
export function tableReads(theses: FactsRow[], facts: StockFacts, who: { userId: string; creds?: AlpacaCredentials }): Promise<Map<string, StockRead>> {
  const stocks = theses.map((t) => ({ thesis: { ...t, userId: who.userId }, triggers: facts.load.ladders.get(t.id) ?? [] }));
  return readStocks(stocks, { now: facts.now, creds: who.creds, quotes: facts.load.quotes }).catch(() => new Map());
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
  "industry" | "price" | "dayPct" | "sinceClosePct" | "sinceCloseShares" | "volume" | "move5dPct" | "vsSpy1M" | "vsSpy3M" | "vs21dPct" | "vs50dPct" | "vs200dPct" | "offHighPct" | "lastLegPct" | "offHigh20Pct" | "high20Sessions" | "dailyRangePct" | "base" | "marketCap" | "nextReport" | "reportNotRead" | "reportDays"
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
    vs200dPct: pct(price, snap?.sma?.[200]),
    offHighPct: pct(price, snap?.high52w),
    lastLegPct: pct(price, snap?.low3m),
    offHigh20Pct: pct(price, snap?.high20),
    high20Sessions: snap?.high20Sessions ?? null,
    dailyRangePct: snap?.adr20Pct ?? null,
    base: snap?.base,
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
    /** Where each thesis's status began (sinceStarts), by thesis id; absent, Since is empty. */
    starts?: Map<string, SinceStart>;
    /** Each thesis we don't hold's last sale, by thesis id (`lastSales`): its Position. */
    sales?: Map<string, string>;
    /** Each stock's saved GICS place (getStockGics), for the Industry column; absent, every stock reads as not classified. */
    places?: Map<string, StockGics>;
    /** While the market is shut, each stock's move since the close (sinceCloseMoves), by ticker. */
    sinceClose?: Map<string, OffHoursMove>;
    /** Each stock's market value (marketCaps), by ticker. */
    caps?: Map<string, number>;
    /** Each stock as the trigger check reads it (tableReads), by thesis id; absent, each trigger is its sentence. */
    reads?: Map<string, StockRead>;
    /** When each opinion was last written (opinionsWritten), by thesis id; one with no line on record came with its write-up, the day the thesis began. Absent, the cell is empty. */
    opinions?: Map<string, Pick<OpinionWritten, "at">>;
  },
): StockTable {
  const { load } = facts;
  const now = facts.now;
  const rows: StockTableRow[] = theses.map((t) => {
    const price = load.livePrice[t.ticker] ?? null;
    const snap = load.indicators.get(t.ticker.toUpperCase()) ?? null;
    const held = t.status === "HOLDING";
    const pos = held ? (load.positions.get(t.id) ?? null) : null;
    const sources = facts.sources.get(t.id);
    const ladder = (load.ladders.get(t.id) ?? []) as Trigger[];
    const lines = linesNow(ladder, opts.reads?.get(t.id));
    const start = opts.starts?.get(t.id) ?? null;
    const T = t.ticker.toUpperCase();
    const opinionAt = opts.opinions && t.outlook ? (opts.opinions.get(t.id)?.at ?? t.createdAt) : null;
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
      status: statusCell(t, start),
      analyst: opts.nameAnalyst ? (t.researchRun?.agentConfig?.name ?? null) : null,
      situations: sources ? situationTags(sources) : [],
      situationCodes: sources ? situationsFor(sources) : [],
      playbook: t.setupId ?? null,
      ...market,
      // Held: the open position's shares, cost, gain and the rest of its words. Not held: its last sale, when it had one.
      ...(pos
        ? openPositionCells({ quantity: pos.quantity, avgCost: pos.avgCost, openedAt: pos.openedAt ? new Date(pos.openedAt) : null, peakPrice: pos.peakPrice, direction: t.direction }, { price, equity: load.equity, now, dayPct: load.dayChange[t.ticker] ?? null, mostInOne: load.mostInOne.get(t.id) ?? null })
        : { position: t.status !== "HOLDING" ? (opts.sales?.get(t.id) ?? null) : null }),
      since: sinceOf(start, price, now),
      triggers: ownTriggers(ladder).map((r) => (lines[r.id] ? `${sentenceOf(r)} (${lineWords(lines[r.id])})` : sentenceOf(r))),
      outlook: t.outlook ?? (t.direction === "LONG" || t.direction === "SHORT" ? "not rated" : null),
      opinionWritten: opinionAt ? etDateOf(opinionAt) : null,
      opinionDays: opinionAt ? Math.max(0, Math.floor((now.getTime() - opinionAt.getTime()) / DAY)) : null,
      conviction: t.conviction ?? null,
      waiting: waitingLine(load.proposals.get(t.id) ?? []),
    };
  });
  const asOf = Object.values(load.priceAsOf).sort().at(-1) ?? null;
  return { asOf, rows: sortStockRowsBy(rows, "day", "desc") };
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
        lastReviewedAt: true,
        createdAt: true,
        setupId: true,
        outlook: true,
        conviction: true,
        researchRun: { select: { agentConfigId: true, agentConfig: { select: { name: true } } } },
      },
    });
    const [facts, reports, places, caps] = await Promise.all([
      loadStockFacts(theses, { userId: args.userId, runEnvironment: args.environment, alpacaCreds: args.alpacaCreds, accountId: args.accountId, slots: null }),
      nextReports(args.now ?? new Date(), theses.map((t) => t.ticker)),
      getStockGics(theses.map((t) => t.ticker)).catch(() => new Map<string, StockGics>()),
      marketCaps(theses.map((t) => t.ticker)),
    ]);
    const [sinceClose, starts, reads, sales, opinions] = await Promise.all([
      sinceCloseMoves(facts.load, theses.map((t) => t.ticker), { creds: args.alpacaCreds, now: args.now }),
      sinceStarts(theses, facts.load.positions, { now: facts.now, creds: args.alpacaCreds }),
      tableReads(theses, facts, { userId: args.userId, creds: args.alpacaCreds }),
      lastSales(theses.filter((t) => t.status !== "HOLDING").map((t) => t.id)).catch(() => new Map<string, string>()),
      opinionsWritten(theses.map((t) => t.id)).catch(() => undefined),
    ]);
    return stockTableFromFacts(theses, facts, { nameAnalyst: true, reports, starts, places, sinceClose, caps, reads, sales, opinions });
  } catch (err) {
    console.warn("[stock-table] the account's table couldn't be read:", err);
    return null;
  }
}
