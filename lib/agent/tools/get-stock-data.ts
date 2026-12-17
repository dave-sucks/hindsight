/**
 * A stock in full, a plain reader (`readStockData`), no tool of its own: get_stocks' depth full (./get-stocks.ts).
 * Up to MAX_TICKERS stocks a call: each stock's price, the chart, the company, its financials and returns, its reports
 * with how it traded each, the event date the company filed, Wall Street's view, the valuation and the insiders, in
 * the words of `formatStockData` (lib/agent/thesis-research/format-data-block.ts). The model reads that text; the
 * screen and the Writer's save read the facts beside it.
 *
 * One source for each number: the price is the live quote (lib/market-data/live-quote.ts, one batched call a reply);
 * the market cap is the day's listing (`marketCaps`, the stock row's); every level the stock's row and the trigger
 * check read is the 6:30 snapshot's (TickerIndicators, `chartOnSnapshot`), the rest of the chart is read from the bars
 * through the same session. No headlines: news is the web search's.
 *
 * Vendor calls a stock: Finnhub's profile, its EPS history, its as-filed quarters and annual statements, its earnings
 * calendar, its insider transactions and open-market buys (its recommendation trends only when the stored Street row
 * has no rating split); Alpaca's daily bars; EDGAR's filing index, its 8-K event search and the company's SIC code;
 * Nasdaq's Street row when the stored one is a day old. Per reply: one batched Alpaca quote (the S&P's in it), one
 * batched read of today's session, and SPY's and the group funds' bars from their cache.
 */

import { streetFor } from "@/lib/market-data/street-consensus-store";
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
import { loadReports, REPORT_SESSIONS, type Reports } from "@/lib/agent/thesis-research/data/reports";
import { coverageFrom, streetHasSplit } from "@/lib/agent/thesis-research/data/analyst-coverage";
import { formatStockData } from "@/lib/agent/thesis-research/format-data-block";
import { lastCloseAt, moveSince, type DayBar } from "@/lib/discovery/pick-grades";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { day, dayBound, priceNowOf, signed } from "@/lib/agent/proposal-line";
import type { ToolContext } from "@/lib/agent/tool-context";
import { marketCaps } from "@/lib/agent/stock-table-load";
import { loadFinancials } from "@/lib/agent/thesis-research/data/financials-deep";
import { loadInsiderActivity } from "@/lib/agent/thesis-research/data/insider-activity";
import { describeCluster, fetchOpenMarketBuys, insiderCluster } from "@/lib/market-data/insider-cluster";
import { searchCatalystEvents } from "@/lib/market-data/catalyst-calendar";
import { pickCatalystOnFile, type CatalystOnFile } from "@/lib/agent/thesis-research/catalyst-on-file";
import { loadCompanyList, loadCompanySic } from "@/lib/market-data/sec-filings";
import type { CatalystOnFileInput, FinancialsInput } from "@/lib/agent/thesis-research/format-data-block";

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
  priceWarning?: string;
  quote: { price: number; changePct: number; high: number | null; low: number | null; open: number | null } | null;
  company: { name: string; marketCap: number | null; exchange: string } | null;
  technicals: (Omit<PriceStructure, "verdict"> & { volumeFeed: "sip" | "iex"; today: { open: number | null; gapPct: number | null } | null }) | null;
  reports: Reports | null;
  /** Its saved GICS place and who set it, null when it isn't classified yet. */
  gics: StockGics | null;
  /** The dated event the company filed (a PDUFA date from its 8-K): null when none, or EDGAR couldn't be read. */
  catalystOnFile: CatalystOnFile | null;
}

/** The SEC's industry code for the company, a hint beside Finnhub's word for picking or checking its GICS place. */
async function secIndustry(T: string): Promise<string | null> {
  const cik = (await loadCompanyList().catch(() => null))?.byTicker.get(T)?.cik;
  const sic = cik ? await loadCompanySic(cik).catch(() => null) : null;
  return sic ? `${sic.sic} ${sic.description}`.trim() : null;
}

/** Its returns from its filed annual statements as of `asOf`, under their heading. */
export async function qualityText(ticker: string, asOf: Date): Promise<string> {
  const [{ getReportedFinancials }, { businessQuality, businessQualityText, qualityGap }] = await Promise.all([import("@/lib/market-data/finnhub-financials"), import("@/lib/market-data/business-quality")]);
  const { periods, error } = await getReportedFinancials(ticker, "annual", 12);
  if (error && !periods.length) return `## $${ticker.toUpperCase()}'s returns, from its filed annual statements\nThe filed statements couldn't be read (${error}).`;
  return businessQualityText(ticker, businessQuality(periods, asOf), qualityGap(periods, asOf));
}

/** What one call shares across its stocks. */
interface Shared {
  now: Date;
  quotes: Record<string, LiveQuoteResult>;
  today: Record<string, { volume: number }>;
  snapshots: Map<string, IndicatorSnapshot>;
  gics: Map<string, StockGics>;
  spy: DailyBar[] | undefined;
  since: { ymd: string; at: Date; bars: Map<string, DayBar[]>; spyNow: number | null } | null;
  /** Each stock's market cap from the day's listing (`marketCaps`): the one the stock's row says. */
  caps: Map<string, number>;
  /** The stocks are ours, each read after its row, which says Wall Street's view. */
  streetOnRow: boolean;
}

async function oneStock(ticker: string, ctx: ToolContext, shared: Shared): Promise<StockDataEntry> {
  const T = ticker.toUpperCase();
  const { now } = shared;
  const quoteResult = shared.quotes[T] ?? { quote: null, error: "no quote" };
  const quote = quoteResult.quote;
  const place = shared.gics.get(T)?.place ?? null;
  const fund = gicsFundFor(place?.subIndustry.code);

  const [profileResult, street, own, sector, financials, insider, buys, events, sic, returns] = await Promise.all([
    finnhub(`/stock/profile2?symbol=${T}`, 2),
    streetFor(T).catch(() => null as StreetFacts | null),
    getDailyBars(T, REPORT_SESSIONS, ctx.alpacaCreds).catch((err) => {
      console.warn(`[tool] get_stocks (full): bars failed for ${T}:`, err instanceof Error ? err.message : err);
      return null;
    }),
    fund ? getBenchmarkBars(fund.fund, ctx.alpacaCreds).catch(() => undefined) : Promise.resolve(undefined),
    loadFinancials(T).catch(() => null as FinancialsInput | null),
    loadInsiderActivity(T, 90).catch(() => null),
    fetchOpenMarketBuys(T).catch(() => null),
    // The company's own dated event, fenced to this one filer: one EDGAR search and a filing or two.
    searchCatalystEvents({ now, tickers: [T], eventWindowDays: [-60, 400], announcedWithinDays: 400, maxFilings: 6 }).catch(() => null),
    secIndustry(T).catch(() => null),
    qualityText(T, now).catch(() => null),
  ]);
  // A dated event, else "none dated" where the filings speak of the FDA, else nothing: a company that never does gets no FDA line.
  const picked = events && !events.error ? pickCatalystOnFile(events.events) : null;
  const onFile: CatalystOnFileInput = !events || events.error ? { failed: true } : (picked ?? (events.matched > 0 ? null : undefined));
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

  const marketCap = company?.marketCap ?? null;
  const text = formatStockData({
    ticker: T,
    pulledAt: now,
    stockData: {
      ticker: T,
      companyName: company?.name ?? null,
      exchange: company?.exchange ?? null,
      gics: shared.gics.get(T) ?? null,
      // Other vendors' words, to pick or check the classification by: never the answer.
      classificationHints: { finnhub: typeof profile?.finnhubIndustry === "string" && profile.finnhubIndustry ? profile.finnhubIndustry : null, sic },
      priceWarning: priceReading.warning,
      quote: quoteData ? { current: quoteData.price, changePercent: quoteData.changePct, open: quoteData.open, dayHigh: quoteData.high, dayLow: quoteData.low, marketCap } : undefined,
      technicals,
    },
    reports,
    analystCoverage: { ...coverage, errors: [] },
    reportingCurrency: typeof profile?.currency === "string" ? profile.currency : null,
    since,
    outsideUniverse: universeCheck && !universeCheck.inUniverse ? universeCheck.failedReasons.join("; ") : null,
    financials,
    returns,
    insider,
    insiderCluster: buys ? describeCluster(insiderCluster(buys, 30)) : null,
    catalystOnFile: onFile,
    streetOnRow: shared.streetOnRow,
  });

  return {
    ticker: T,
    text,
    ...(priceReading.warning ? { priceWarning: priceReading.warning } : {}),
    quote: quoteData,
    company,
    technicals,
    reports,
    gics: shared.gics.get(T) ?? null,
    catalystOnFile: picked,
  };
}



/** What a read returns: each stock's entry (its text, and the facts it was written from), and the stocks past MAX_TICKERS. */
export interface StockDataRead {
  stocks: StockDataEntry[];
  more: string | null;
}

/**
 * Up to MAX_TICKERS stocks in full. `since`: each stock's move since that New York date against the S&P's.
 * The stock's row and chart line are said beside each text (get_stocks), never in it (ER-150 item 3).
 */
export async function readStockData(tickers: string[], opts: { since?: string; ctx: ToolContext; streetOnRow?: boolean }): Promise<StockDataRead> {
  const { since, ctx } = opts;
    const asked = [...new Set(tickers.map((t) => t.trim().toUpperCase().replace(/^\$/, "")).filter(Boolean))];
    const shown = asked.slice(0, MAX_TICKERS);
    const left = asked.slice(MAX_TICKERS);
    const now = new Date();
    const sinceAt = dayBound(since, false);

    // One batched quote, the S&P's in it: the price, the move since a date, and an ended thesis's Since all read it.
    const [quotes, today, snapshots, gics, caps, spy, sinceBars] = await Promise.all([
      getLiveQuotes([...shown, BENCHMARK], { caller: "other", creds: ctx.alpacaCreds, now }),
      getTodaySessionBars(shown, ctx.alpacaCreds, now).catch(() => ({}) as Record<string, { volume: number }>),
      loadIndicatorSnapshots(shown, now).catch(() => new Map<string, IndicatorSnapshot>()),
      getStockGics(shown).catch(() => new Map<string, StockGics>()),
      marketCaps(shown),
      getBenchmarkBars("SPY", ctx.alpacaCreds).catch(() => undefined),
      sinceAt && since
        ? loadDailyBars([...shown, BENCHMARK], new Date(Date.parse(`${since}T12:00:00Z`) - 10 * 86_400_000).toISOString().slice(0, 10)).catch(() => new Map<string, DayBar[]>())
        : Promise.resolve(null),
    ]);
    const shared: Shared = {
      now,
      quotes,
      today,
      snapshots,
      gics,
      spy,
      caps,
      streetOnRow: opts.streetOnRow ?? false,
      since:
        sinceAt && since && sinceBars
          ? { ymd: since, at: sinceAt, bars: sinceBars, spyNow: priceNowOf(quotes[BENCHMARK]?.quote, sinceBars.get(BENCHMARK) ?? [], now)?.price ?? null }
          : null,
    };
    const stocks = await Promise.all(shown.map((t) => oneStock(t, ctx, shared)));
    const more = left.length ? `${left.length} more not read (${left.join(", ")}): ask for them in another call.` : null;

    return { stocks, more };
}
