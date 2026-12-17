/**
 * A stock past its line, a plain reader (`readStockData`), no tool of its own:
 * get_stocks' row and full (./get-stocks.ts) and the Writer's pull
 * (pull-data.ts) read it here. Up to MAX_TICKERS stocks a call, each in the
 * words of `formatStockData` (lib/agent/thesis-research/format-data-block.ts):
 * at row the chart's levels, the last report and the next, Wall Street with
 * its change over the month and the valuation; at full the same with every
 * report shown, then the financials, the returns on capital, insider trades
 * and the event date on file (`loadResearch`). The model reads that text; the
 * Writer's pull reads the JSON beside it.
 *
 * One source for each number: the price is the live quote
 * (lib/market-data/live-quote.ts, one batched call a reply); the market cap is
 * the day's listing (`marketCaps`, the stock row's); every level the
 * stock's row and the trigger check read is the 6:30 snapshot's
 * (TickerIndicators, `chartOnSnapshot`), the rest of the chart is read from
 * the bars through the same session. No headlines: news is the web search's.
 *
 * Vendor calls a stock at row: Finnhub's profile, its EPS history, its
 * as-filed quarters and its earnings calendar (4; its recommendation trends
 * only when the stored Street row has no rating split); Alpaca's daily bars
 * (1); EDGAR's filing index (1, the results 8-Ks); Nasdaq's Street row when
 * the stored one is a day old. At full, more: Finnhub's as-filed years, its
 * metrics and its insider trades; EDGAR's Form 4s and its full-text search
 * for a dated event. Per reply: one batched Alpaca quote (the S&P's in it),
 * one batched read of today's session, SPY's and the group funds' bars from
 * their cache, and the Street's rows a month ago in one database query.
 */

import { monthAgoStreetRows, streetFor } from "@/lib/market-data/street-consensus-store";
import type { StreetFacts } from "@/lib/market-data/street-consensus";
import { finnhub } from "@/lib/agent/research-helpers";
import { getDailyBars, getTodaySessionBars } from "@/lib/alpaca";
import { computePriceStructure, type DailyBar, type PriceStructure } from "@/lib/market-data/price-structure";
import { getBenchmarkBars, CHART_SESSIONS } from "@/lib/market-data/benchmark-bars";
import { readPrice } from "@/lib/market-data/quote-age";
import { getLiveQuotes, type LiveQuoteResult } from "@/lib/market-data/live-quote";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import { chartOnSnapshot, type IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { checkUniverse, type UniverseCheck } from "@/lib/agent/universe";
import { getStockGics, type StockGics } from "@/lib/universe/stock-gics";
import { gicsFundFor } from "@/lib/universe/gics";
import { getTickerHistories, formatTickerHistory, type TickerHistory } from "@/lib/agent/context-bundle";
import { loadReports, REPORT_SESSIONS, type Reports } from "@/lib/agent/thesis-research/data/reports";
import { coverageFrom, streetHasSplit } from "@/lib/agent/thesis-research/data/analyst-coverage";
import { formatStockData, type StockDetail, type StockResearch } from "@/lib/agent/thesis-research/format-data-block";
import { loadFinancials } from "@/lib/agent/thesis-research/data/financials-deep";
import { loadInsiderActivity } from "@/lib/agent/thesis-research/data/insider-activity";
import { describeCluster, fetchOpenMarketBuys, insiderCluster } from "@/lib/market-data/insider-cluster";
import { searchCatalystEvents } from "@/lib/market-data/catalyst-calendar";
import { pickCatalystOnFile } from "@/lib/agent/thesis-research/catalyst-on-file";
import { qualityText } from "@/lib/agent/context/stock-data";
import { lastCloseAt, moveSince, type DayBar } from "@/lib/discovery/pick-grades";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { day, dayBound, priceNowOf, signed } from "@/lib/agent/proposal-line";
import type { ToolContext } from "@/lib/agent/tool-context";
import { marketCaps } from "@/lib/agent/stock-table-load";

/** The most stocks one call reads; the rest are named, to ask for again. */
export const MAX_TICKERS = 10;


/**
 * The move since a New York date against the S&P's: from the last close that
 * day's morning knew (`lastCloseAt`) to the price now, the same math as a
 * proposal's line (lib/agent/proposal-line.ts).
 */
export function sinceLine(since: string, at: Date, bars: readonly DayBar[], spy: readonly DayBar[], now: { price: number; close: string | null } | null, spyNow: number | null): string {
  const then = lastCloseAt(bars, at);
  const sp = moveSince(spy, at, spyNow);
  if (!then || !now) return `Since ${day(since)}: not priced (no stored close that day).`;
  const to = now.close ? `${day(now.close)}'s close $${now.price.toFixed(2)}` : `$${now.price.toFixed(2)} now`;
  return `Since ${day(since)}: ${signed(now.price / then.close - 1)}, from ${day(then.date)}'s close $${then.close.toFixed(2)} to ${to}; the S&P ${sp != null ? signed(sp) : "not priced"}.`;
}

/** What a reply carries for each stock: the text the model reads and the JSON the screen and the Writer's pull read. */
export interface StockDataEntry {
  ticker: string;
  text: string;
  /** Our history with the stock (formatTickerHistory), for the Writer's data block. */
  priorCoverage?: string;
  priceWarning?: string;
  quote: { price: number; changePct: number; high: number | null; low: number | null; open: number | null } | null;
  company: { name: string; marketCap: number | null; exchange: string } | null;
  technicals: (Omit<PriceStructure, "verdict"> & { volumeFeed: "sip" | "iex"; today: { open: number | null; gapPct: number | null } | null }) | null;
  reports: Reports | null;
  /** At full: the research sections' facts. */
  research?: StockResearch;
}

/** What one call shares across its stocks. */
interface Shared {
  now: Date;
  detail: StockDetail;
  /** The Street's newest row from about a month ago, by ticker; null when the read failed. */
  monthAgo: Map<string, StreetFacts> | null;
  quotes: Record<string, LiveQuoteResult>;
  today: Record<string, { volume: number }>;
  snapshots: Map<string, IndicatorSnapshot>;
  gics: Map<string, StockGics>;
  spy: DailyBar[] | undefined;
  /** Our history with each stock, one batched read for the call (getTickerHistories); empty outside an analyst's run. */
  histories: Map<string, TickerHistory>;
  since: { ymd: string; at: Date; bars: Map<string, DayBar[]>; spyNow: number | null } | null;
  /** Each stock's market cap from the day's listing (`marketCaps`): the one the stock's row says. */
  caps: Map<string, number>;
}

/**
 * What a research read adds, each from its one loader, read side by side: five years of the filed statements and
 * the ratios, the returns on capital, the insiders' trades over 90 days and their open-market buying over 30, and
 * the company's own dated event (said only where its filings speak of the FDA). Never throws.
 */
export async function loadResearch(ticker: string, now: Date): Promise<StockResearch> {
  const T = ticker.toUpperCase();
  const [financials, insider, buys, events, quality] = await Promise.allSettled([
    loadFinancials(T),
    loadInsiderActivity(T, 90),
    fetchOpenMarketBuys(T),
    searchCatalystEvents({ now, tickers: [T], eventWindowDays: [-60, 400], announcedWithinDays: 400, maxFilings: 6 }),
    qualityText(T, now),
  ]);
  const found = events.status === "fulfilled" && !events.value.error ? events.value : null;
  return {
    financials: financials.status === "fulfilled" ? financials.value : null,
    insider: insider.status === "fulfilled" ? insider.value : null,
    insiderCluster: buys.status === "fulfilled" && buys.value ? describeCluster(insiderCluster(buys.value, 30)) : null,
    // A dated event, else "none dated" where the filings matched the FDA phrases, else nothing: a company that never
    // speaks of the FDA gets no FDA line (expert review F2-5).
    catalystOnFile: found ? (pickCatalystOnFile(found.events) ?? (found.matched > 0 ? null : undefined)) : { failed: true },
    quality: quality.status === "fulfilled" ? quality.value : `## $${T}'s returns, from its filed annual statements\nThe filed statements couldn't be read.`,
  };
}

async function oneStock(ticker: string, ctx: ToolContext, shared: Shared): Promise<StockDataEntry> {
  const T = ticker.toUpperCase();
  const { now } = shared;
  const quoteResult = shared.quotes[T] ?? { quote: null, error: "no quote" };
  const quote = quoteResult.quote;
  const place = shared.gics.get(T)?.place ?? null;
  const fund = gicsFundFor(place?.subIndustry.code);

  // Our history with this stock, for the Writer's pull to print; get_stocks' text leaves it out (our record is
  // get_theses'). Account-wide (2026-08-27): another seat's trade is labelled with the seat.
  const history = shared.histories.get(T) ?? null;

  // The research loaders don't wait on the rest.
  const research = shared.detail === "full" ? loadResearch(T, now) : null;
  const [profileResult, street, own, sector] = await Promise.all([
    finnhub(`/stock/profile2?symbol=${T}`, 2),
    streetFor(T).catch(() => null as StreetFacts | null),
    getDailyBars(T, REPORT_SESSIONS, ctx.alpacaCreds).catch((err) => {
      console.warn(`[tool] get_stocks (full): bars failed for ${T}:`, err instanceof Error ? err.message : err);
      return null;
    }),
    fund ? getBenchmarkBars(fund.fund, ctx.alpacaCreds).catch(() => undefined) : Promise.resolve(undefined),
  ]);
  // Finnhub's monthly trend only where the stored row has no rating split.
  const [reports, recs] = await Promise.all([
    loadReports(T, own?.bars ?? null, now).catch(() => null),
    streetHasSplit(street) ? Promise.resolve({ data: null as unknown }) : finnhub(`/stock/recommendation?symbol=${T}`, 2),
  ]);

  const profile = profileResult.data as Record<string, unknown> | null;

  // ── The chart: the bars through the snapshot's session, its levels the snapshot's ──
  const snap = shared.snapshots.get(T) ?? null;
  const bars = own ? (snap ? own.bars.filter((b) => b.date <= snap.asOf) : own.bars).slice(-CHART_SESSIONS) : null;
  const tail = bars?.at(-1);
  const lastBar = tail ? { price: tail.close, date: tail.date } : null;
  let technicals: StockDataEntry["technicals"] = null;
  const structure = bars
    ? computePriceStructure({
        bars,
        price: quote?.c ?? null,
        spyBars: shared.spy,
        sectorBars: sector,
        sectorEtf: fund?.fund ?? null,
        sectorFundName: fund?.name ?? null,
        report: reports?.latest ? { date: reports.latest.reportDate, hour: reports.latest.hour } : null,
      })
    : null;
  if (structure && bars && own) {
    // The chart's numbers without its one-word verdict (expert review 2.4): the averages, base, swings and trend checks say it.
    const { verdict: _verdict, ...chart } = snap ? chartOnSnapshot(structure, snap) : structure;
    void _verdict;
    const todayBar = shared.today[T];
    const open = quote?.o ?? null;
    const prevClose = quote?.pc ?? null;
    technicals = {
      ...chart,
      volumeFeed: own.feed,
      today: todayBar
        ? {
            open,
            gapPct: open != null && prevClose ? Math.round(((open - prevClose) / prevClose) * 10000) / 100 : null,
          }
        : null,
    };
  } else if (own) console.warn(`[tool] get_stocks (full): ${own.bars.length} bars for ${T} — too few for a chart.`);

  // How old the price is, in words when it isn't live (lib/market-data/quote-age): NVDA 2026-09-14 read as
  // above its 50-day while it traded below it, on a failed quote with nothing said.
  const priceReading = readPrice({ ticker: T, quote, quoteError: quoteResult.error, lastClose: lastBar, now });
  const quoteData = quote && quote.c
    ? { price: quote.c, changePct: quote.dp ?? 0, high: quote.h, low: quote.l, open: quote.o }
    : null;
  const company = profile && profile.name
    ? { name: profile.name as string, marketCap: shared.caps.get(T) ?? null, exchange: (profile.exchange as string) ?? "" }
    : null;
  const coverage = coverageFrom(street, recs.data, quote?.c ?? null);

  // The analyst's universe, said where the stock falls outside it; held and watched stocks pass in code.
  let universeCheck: UniverseCheck | undefined;
  if ((ctx.sectors?.length ?? 0) > 0 || (ctx.exclusionList?.length ?? 0) > 0 || ctx.marketCapMin != null || ctx.marketCapMax != null) {
    universeCheck = checkUniverse(
      { ticker: T, sector: place?.sector.name ?? null, marketCap: company?.marketCap ?? null },
      {
        sectors: ctx.sectors,
        marketCapMin: ctx.marketCapMin ?? null,
        marketCapMax: ctx.marketCapMax ?? null,
        exclusionList: ctx.exclusionList,
        positionTickers: ctx.positionTickers,
        watchlistTickers: ctx.watchlist,
      },
    );
  }

  const since = shared.since
    ? sinceLine(shared.since.ymd, shared.since.at, shared.since.bars.get(T) ?? [], shared.since.bars.get(BENCHMARK) ?? [], priceNowOf(quote, shared.since.bars.get(T) ?? [], now), shared.since.spyNow)
    : null;

  const priorCoverage = history ? formatTickerHistory(history) : null;
  const marketCap = company?.marketCap ?? null;
  const researched = research ? await research : undefined;
  const text = formatStockData({
    ticker: T,
    pulledAt: now,
    detail: shared.detail,
    stockData: {
      ticker: T,
      companyName: company?.name ?? null,
      exchange: company?.exchange ?? null,
      gics: shared.gics.get(T) ?? null,
      // The Company line in GICS words only: the vendors' words are the Writer's, to pick a classification by.
      classificationHints: null,
      priceWarning: priceReading.warning,
      quote: quoteData ? { current: quoteData.price, changePercent: quoteData.changePct, open: quoteData.open, dayHigh: quoteData.high, dayLow: quoteData.low, marketCap } : undefined,
      technicals,
    },
    reports,
    analystCoverage: { ...coverage, ...(shared.monthAgo ? { monthAgo: shared.monthAgo.get(T) ?? null } : {}), errors: [] },
    reportingCurrency: typeof profile?.currency === "string" ? profile.currency : null,
    since,
    outsideUniverse: universeCheck && !universeCheck.inUniverse ? universeCheck.failedReasons.join("; ") : null,
    research: researched,
  });

  return {
    ticker: T,
    text,
    ...(priorCoverage ? { priorCoverage } : {}),
    ...(priceReading.warning ? { priceWarning: priceReading.warning } : {}),
    quote: quoteData,
    company,
    technicals,
    reports,
    ...(researched ? { research: researched } : {}),
  };
}



/** What a read returns: each stock's entry (its text, and the facts it was written from), and the stocks past MAX_TICKERS. */
export interface StockDataRead {
  stocks: StockDataEntry[];
  more: string | null;
}

/**
 * Up to MAX_TICKERS stocks at row (the default) or full. `since`: each stock's move since that New York date against
 * the S&P's. The stock's line and chart line are said beside each text (get_stocks), never in it (ER-150 item 3).
 */
export async function readStockData(tickers: string[], opts: { detail?: StockDetail; since?: string; ctx: ToolContext }): Promise<StockDataRead> {
  const { since, ctx } = opts;
  const detail = opts.detail ?? "row";
    const asked = [...new Set(tickers.map((t) => t.trim().toUpperCase().replace(/^\$/, "")).filter(Boolean))];
    const shown = asked.slice(0, MAX_TICKERS);
    const left = asked.slice(MAX_TICKERS);
    const now = new Date();
    const sinceAt = dayBound(since, false);

    // One batched quote, the S&P's in it: the price, the move since a date, and an ended thesis's Since all read it.
    const [quotes, today, snapshots, gics, caps, spy, sinceBars, monthAgo] = await Promise.all([
      getLiveQuotes([...shown, BENCHMARK], { caller: "other", creds: ctx.alpacaCreds, now }),
      getTodaySessionBars(shown, ctx.alpacaCreds, now).catch(() => ({}) as Record<string, { volume: number }>),
      loadIndicatorSnapshots(shown, now).catch(() => new Map<string, IndicatorSnapshot>()),
      getStockGics(shown).catch(() => new Map<string, StockGics>()),
      marketCaps(shown),
      getBenchmarkBars("SPY", ctx.alpacaCreds).catch(() => undefined),
      sinceAt && since
        ? loadDailyBars([...shown, BENCHMARK], new Date(Date.parse(`${since}T12:00:00Z`) - 10 * 86_400_000).toISOString().slice(0, 10)).catch(() => new Map<string, DayBar[]>())
        : Promise.resolve(null),
      monthAgoStreetRows(shown, now).catch(() => null),
    ]);
    // Our history with every stock asked, one query per kind for all of them.
    const histories = ctx.analystId
      ? await getTickerHistories({ analystId: ctx.analystId, accountId: ctx.accountId, tickers: shown, quotes }).catch(() => new Map<string, TickerHistory>())
      : new Map<string, TickerHistory>();
    const shared: Shared = {
      now,
      detail,
      monthAgo,
      quotes,
      today,
      snapshots,
      gics,
      spy,
      histories,
      caps,
      since:
        sinceAt && since && sinceBars
          ? { ymd: since, at: sinceAt, bars: sinceBars, spyNow: priceNowOf(quotes[BENCHMARK]?.quote, sinceBars.get(BENCHMARK) ?? [], now)?.price ?? null }
          : null,
    };
    const stocks = await Promise.all(shown.map((t) => oneStock(t, ctx, shared)));
    const more = left.length ? `${left.length} more not read (${left.join(", ")}): ask for them in another call.` : null;

    return { stocks, more };
}
