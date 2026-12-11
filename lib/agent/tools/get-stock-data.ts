/**
 * A stock in full: get_stocks' depth full (./get-stocks.ts, ER-150) and the
 * Writer's pull (pull-data.ts) read it here; on no agent's list as its own
 * tool. Up to MAX_TICKERS stocks a call (docs/plans/TOOLS.md
 * §2, "A stock's data"): each stock's price, the chart, the company, its
 * reports with how it traded each, Wall Street's view and the valuation, in
 * the words of the stock's data sent up front (`formatStockData`,
 * lib/agent/thesis-research/format-data-block.ts). The model reads that text;
 * the screen and the Writer's pull (pull-data.ts) read the JSON beside it.
 *
 * One source for each number: the price is the live quote
 * (lib/market-data/live-quote.ts, one batched call a reply); every level the
 * stock's row and the trigger check read is the 6:30 snapshot's
 * (TickerIndicators, `chartOnSnapshot`), the rest of the chart is read from
 * the bars through the same session. No annual statements (ER-91) and no
 * headlines: news is the web search's (expert review 4.4-4).
 *
 * Vendor calls a stock: Finnhub's profile, its EPS history, its as-filed
 * quarters and its earnings calendar (4; its recommendation trends only when
 * the stored Street row has no rating split); Alpaca's daily bars (1); EDGAR's
 * filing index (1, the results 8-Ks); Nasdaq's Street row when the stored one
 * is a day old. Per reply: one batched Alpaca quote (the S&P's in it), one
 * batched read of today's session, SPY's and the group funds' bars from their
 * cache, and our history with all the stocks in one database query per kind.
 */

import { z } from "zod";
import { streetFor } from "@/lib/market-data/street-consensus-store";
import type { StreetFacts } from "@/lib/market-data/street-consensus";
import { defineTool } from "@/lib/agent/define-tool";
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
import { trailingPe } from "@/lib/agent/thesis-research/valuation";
import { getTickerHistories, formatTickerHistory, formatTickerHistoryShort, type TickerHistory } from "@/lib/agent/context-bundle";
import { minutesIntoSession, sessionProgress } from "@/lib/market-hours";
import { loadReports, REPORT_SESSIONS, type Reports } from "@/lib/agent/thesis-research/data/reports";
import { coverageFrom, streetHasSplit } from "@/lib/agent/thesis-research/data/analyst-coverage";
import { formatStockData } from "@/lib/agent/thesis-research/format-data-block";
import { lastCloseAt, moveSince, type DayBar } from "@/lib/discovery/pick-grades";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { dayBound, priceNowOf } from "@/lib/agent/proposal-line";
import type { ToolContext } from "@/lib/agent/tool-context";

/** The most stocks one call reads; the rest are named, to ask for again. */
export const MAX_TICKERS = 10;

const NOT_CLASSIFIED_YET = "not classified yet";

/** Market cap at the live price: the profile's shares outstanding (millions) times it; the profile's own figure, at its last price, without one. */
function marketCapAt(profile: Record<string, unknown>, price: number | null): number | null {
  const shares = typeof profile.shareOutstanding === "number" ? profile.shareOutstanding : null;
  if (shares && price && price > 0) return shares * 1_000_000 * price;
  return typeof profile.marketCapitalization === "number" ? profile.marketCapitalization * 1_000_000 : null;
}

/**
 * Today's volume, saying what it is: a count so far is that many minutes of trading against a FULL
 * day's 20-day average, so it reads low early in the session (P at 10:09 on 2026-11-19: 0.48× after
 * 39 minutes, passed as "a hard no"). With the last session's, labelled as that day's.
 */
export function todayVolumeRead(
  ratio: number | null,
  progress: { minutes: number; total: number } | null,
  last?: { ratio: number | null; date: string | null },
): string | null {
  if (ratio == null) return null;
  const now =
    progress && progress.minutes >= progress.total
      ? `today's full session ${ratio}× its 20-day average`
      : progress && progress.minutes > 0
        ? `so far today, ${minutesIntoSession(progress)}: ${ratio}× a full day's 20-day average`
        : progress
          ? `so far today, before the open: ${ratio}× a full day's 20-day average`
          : `today ${ratio}× its 20-day average`;
  return last?.ratio != null && last.date ? `${now}; the last full session (${last.date}) was ${last.ratio}×` : now;
}

const signed = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`;
const dayWords = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * The move since a New York date against the S&P's: from the last close that
 * day's morning knew (`lastCloseAt`) to the price now, the same math as a
 * proposal's line (lib/agent/proposal-line.ts).
 */
export function sinceLine(since: string, at: Date, bars: readonly DayBar[], spy: readonly DayBar[], now: { price: number; close: string | null } | null, spyNow: number | null): string {
  const then = lastCloseAt(bars, at);
  const sp = moveSince(spy, at, spyNow);
  if (!then || !now) return `Since ${dayWords(since)}: not priced (no stored close that day).`;
  const to = now.close ? `${dayWords(now.close)}'s close $${now.price.toFixed(2)}` : `$${now.price.toFixed(2)} now`;
  return `Since ${dayWords(since)}: ${signed(now.price / then.close - 1)}, from ${dayWords(then.date)}'s close $${then.close.toFixed(2)} to ${to}; the S&P ${sp != null ? signed(sp) : "not priced"}.`;
}

/** What a reply carries for each stock: the text the model reads and the JSON the screen and the Writer's pull read. */
export interface StockDataEntry {
  ticker: string;
  text: string;
  /** The screen's one line for it. */
  chip: string;
  /** Our history with the stock (formatTickerHistory), for the Writer's data block. */
  priorCoverage?: string;
  priceWarning?: string;
  quote: { price: number; change: number; changePct: number; high: number | null; low: number | null; open: number | null; prevClose: number | null; asOf: string | null; ageMinutes: number | null; live: boolean } | null;
  company: { name: string; sector: string; industry: string; marketCap: number | null; exchange: string; country: string } | null;
  financials: { peTrailing: number | null };
  technicals: (Omit<PriceStructure, "verdict"> & { volumeFeed: "sip" | "iex"; today: { volumeSoFar: number; volumeVsAvg20: number | null; minutesIntoSession: number | null; sessionMinutes: number | null; volumeRead: string | null; open: number | null; gapPct: number | null } | null }) | null;
  analystConsensus: { buy: number; hold: number; sell: number; strongBuy: number; strongSell: number } | null;
  priceTargets: { consensus: number; high: number; low: number; median: undefined; numAnalysts: number; asOf: string } | null;
  reports: Reports | null;
  universeCheck?: UniverseCheck;
  apiErrors?: string[];
}

/** What one call shares across its stocks. */
interface Shared {
  now: Date;
  quotes: Record<string, LiveQuoteResult>;
  today: Record<string, { volume: number }>;
  snapshots: Map<string, IndicatorSnapshot>;
  gics: Map<string, StockGics>;
  spy: DailyBar[] | undefined;
  /** Our history with each stock, one batched read for the call (getTickerHistories); empty outside an analyst's run. */
  histories: Map<string, TickerHistory>;
  since: { ymd: string; at: Date; bars: Map<string, DayBar[]>; spyNow: number | null } | null;
}

async function oneStock(ticker: string, ctx: ToolContext, shared: Shared): Promise<StockDataEntry> {
  const T = ticker.toUpperCase();
  const { now } = shared;
  const quoteResult = shared.quotes[T] ?? { quote: null, error: "no quote" };
  const quote = quoteResult.quote;
  const place = shared.gics.get(T)?.place ?? null;
  const fund = gicsFundFor(place?.subIndustry.code);

  // Our history with this stock, attached to every read of it (the 2026-08-25 triage graded 13 names on a
  // scout's record instead of ours). Account-wide (2026-08-27): another seat's trade is labelled with the seat.
  const history = shared.histories.get(T) ?? null;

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

  const errors: string[] = [];
  if (quoteResult.error) errors.push(quoteResult.error);
  if (profileResult.error) errors.push(profileResult.error);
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
    const recentVols = bars.slice(-20).map((b) => b.volume);
    const avg20 = recentVols.length === 20 ? recentVols.reduce((a, b) => a + b, 0) / 20 : null;
    const ratio = todayBar && avg20 ? Math.round((todayBar.volume / avg20) * 100) / 100 : null;
    const progress = sessionProgress(now);
    const open = quote?.o ?? null;
    const prevClose = quote?.pc ?? null;
    technicals = {
      ...chart,
      volumeFeed: own.feed,
      today: todayBar
        ? {
            volumeSoFar: todayBar.volume,
            volumeVsAvg20: ratio,
            minutesIntoSession: progress?.minutes ?? null,
            sessionMinutes: progress?.total ?? null,
            volumeRead: todayVolumeRead(ratio, progress, { ratio: structure.volume.lastVsAvg20, date: tail?.date ?? null }),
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
    ? { price: quote.c, change: quote.d ?? 0, changePct: quote.dp ?? 0, high: quote.h, low: quote.l, open: quote.o, prevClose: quote.pc, asOf: priceReading.asOf, ageMinutes: priceReading.ageMinutes, live: priceReading.live }
    : null;
  // The sector and industry are the stock's saved GICS place, the one classification (expert review 1.14-2); never a vendor's word.
  const company = profile && profile.name
    ? {
        name: profile.name as string,
        sector: place?.sector.name ?? NOT_CLASSIFIED_YET,
        industry: place?.industry.name ?? NOT_CLASSIFIED_YET,
        marketCap: marketCapAt(profile, quote?.c ?? null),
        exchange: (profile.exchange as string) ?? "",
        country: (profile.country as string) ?? "",
      }
    : null;
  const coverage = coverageFrom(street, recs.data, quote?.c ?? null);
  const consensus = coverage.consensus
    ? { buy: coverage.consensus.bullish, hold: coverage.consensus.neutral, sell: coverage.consensus.bearish, strongBuy: 0, strongSell: 0 }
    : null;
  const priceTargets = street
    ? { consensus: street.targetAvg, high: street.targetHigh, low: street.targetLow, median: undefined, numAnalysts: street.analysts, asOf: street.asOf }
    : null;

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
  const text = formatStockData({
    ticker: T,
    pulledAt: now,
    history: priorCoverage,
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
      analystTargets: null,
    },
    reports,
    analystCoverage: { ...coverage, errors: [] },
    reportingCurrency: typeof profile?.currency === "string" ? profile.currency : null,
    since,
    outsideUniverse: universeCheck && !universeCheck.inUniverse ? universeCheck.failedReasons.join("; ") : null,
  });

  return {
    ticker: T,
    text,
    ...(priorCoverage ? { priorCoverage } : {}),
    ...(priceReading.warning ? { priceWarning: priceReading.warning } : {}),
    quote: quoteData,
    company,
    financials: { peTrailing: trailingPe(quote?.c ?? null, reports?.quarterlyEps ?? []) },
    technicals,
    analystConsensus: consensus,
    priceTargets,
    reports,
    ...(universeCheck ? { universeCheck } : {}),
    ...(errors.length ? { apiErrors: errors } : {}),
    chip: chipOf(T, history ? formatTickerHistoryShort(history) : null, company, priceReading.warningShort, technicals, coverage.consensus, reports),
  };
}

/** The screen's line for a stock: what it is, the price's age when old, and the chart numbers the agent was handed. */
function chipOf(
  T: string,
  prior: string | null,
  company: StockDataEntry["company"],
  warningShort: string | null,
  t: StockDataEntry["technicals"],
  consensus: { bullish: number; neutral: number; bearish: number } | null,
  reports: Reports | null,
): string {
  const $ = (n: number) => `$${n.toFixed(2)}`;
  const vs = (m: { value: number; pctFromPrice: number } | null | undefined, label: string) => (m ? `${label} ${$(m.value)} (${m.pctFromPrice >= 0 ? "+" : ""}${m.pctFromPrice.toFixed(1)}%)` : null);
  const total = consensus ? consensus.bullish + consensus.neutral + consensus.bearish : 0;
  const parts = [
    prior,
    warningShort ? `⚠ ${warningShort}` : null,
    company ? `${company.name} · ${company.sector === NOT_CLASSIFIED_YET ? "industry not classified yet" : `${company.sector} › ${company.industry}`}` : T,
    total > 0 ? `${Math.round((consensus!.bullish / total) * 100)}% Buy` : null,
    t
      ? [
          vs(t.sma.d50, "50-day"),
          vs(t.sma.d200, "200-day"),
          t.base && !t.base.brokenOut ? `base breakout ${$(t.base.pivot)}` : null,
          t.swings.lastLow ? `swing low ${$(t.swings.lastLow.price)}` : null,
          t.atr14 ? `moves ${$(t.atr14.dollars)}/day` : null,
          t.today?.volumeVsAvg20 != null ? `volume ${todayVolumeRead(t.today.volumeVsAvg20, t.today.sessionMinutes != null ? { minutes: t.today.minutesIntoSession ?? 0, total: t.today.sessionMinutes } : null)}` : null,
        ].filter(Boolean).join(" · ")
      : null,
    reports?.nextReport ? `next report ${reports.nextReport.date}` : null,
  ];
  return parts.filter(Boolean).join(". ");
}

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a New York date, YYYY-MM-DD");

export const getStockData = defineTool({
  description:
    `Up to ${MAX_TICKERS} stocks' data in one call, each in the words of the stock's data sent up front: the price, the chart (a year of daily bars read into the 20/50/150/200-day averages with their direction, ATR, RSI, the 20-day and 52-week range, the last swing high and low, the base and its pivot, recent gaps, volume against its average, strength against the S&P and the group's fund, the trend checks), the company's GICS place, its last eight reports with how the stock traded each and the next one, Wall Street's ratings and targets, and the valuation at today's price. ` +
    "The averages, range, ATR, RSI and strength against the S&P are this morning's snapshot, the numbers each stock's row and the triggers read. " +
    "A stock with its row or its data in your message has its price as of the time given there, with its averages, its range and Wall Street's view: call this when you need a later price, for stocks with no row (a rival, a new name), or for the swings, base, gaps and reports the row doesn't carry. Ask for every stock you mean to read in one call. " +
    "It has no news (the web search does) and no annual statements.",
  schema: z.object({
    tickers: z.array(z.string().min(1).max(10)).min(1).describe(`The stocks, e.g. ["AAPL", "MSFT"]: up to ${MAX_TICKERS} a call; past that, the reply names the rest to ask for again.`),
    since: ymd.optional().describe("A New York date, YYYY-MM-DD: each stock's move since that day against the S&P's."),
  }),
  ui: "tool-ui" as const,
  groupId: "Researching",

  progressLabel: (args) => {
    const names = (args.tickers ?? []).map((t) => `$${t.toUpperCase()}`);
    return names.length === 1 ? `Pulling ${names[0]}'s snapshot` : `Pulling ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`;
  },

  // The model reads each stock's text; the JSON is the screen's and the Writer's pull's.
  forModel: (result) => {
    if (!result.ok) return result;
    const data = result.data as { stocks?: Array<{ text?: unknown }>; more?: unknown } | undefined;
    const texts = (data?.stocks ?? []).map((s) => (typeof s.text === "string" ? s.text : null)).filter((t): t is string => t != null);
    if (!texts.length) return result;
    return [...texts, ...(typeof data?.more === "string" ? [data.more] : [])].join("\n\n");
  },

  execute: async ({ tickers, since }, ctx) => {
    const asked = [...new Set(tickers.map((t) => t.trim().toUpperCase().replace(/^\$/, "")).filter(Boolean))];
    const shown = asked.slice(0, MAX_TICKERS);
    const left = asked.slice(MAX_TICKERS);
    const now = new Date();
    const sinceAt = dayBound(since, false);

    // One batched quote, the S&P's in it: the price, the move since a date, and a passed stock's line all read it.
    const [quotes, today, snapshots, gics, spy, sinceBars] = await Promise.all([
      getLiveQuotes([...shown, BENCHMARK], { caller: "other", creds: ctx.alpacaCreds, now }),
      getTodaySessionBars(shown, ctx.alpacaCreds, now).catch(() => ({}) as Record<string, { volume: number }>),
      loadIndicatorSnapshots(shown, now).catch(() => new Map<string, IndicatorSnapshot>()),
      getStockGics(shown).catch(() => new Map<string, StockGics>()),
      getBenchmarkBars("SPY", ctx.alpacaCreds).catch(() => undefined),
      sinceAt && since
        ? loadDailyBars([...shown, BENCHMARK], new Date(Date.parse(`${since}T12:00:00Z`) - 10 * 86_400_000).toISOString().slice(0, 10)).catch(() => new Map<string, DayBar[]>())
        : Promise.resolve(null),
    ]);
    // Our history with every stock asked, one query per kind for all of them.
    const histories = ctx.analystId
      ? await getTickerHistories({ analystId: ctx.analystId, accountId: ctx.accountId, tickers: shown, quotes }).catch(() => new Map<string, TickerHistory>())
      : new Map<string, TickerHistory>();
    const shared: Shared = {
      now,
      quotes,
      today,
      snapshots,
      gics,
      spy,
      histories,
      since:
        sinceAt && since && sinceBars
          ? { ymd: since, at: sinceAt, bars: sinceBars, spyNow: priceNowOf(quotes[BENCHMARK]?.quote, sinceBars.get(BENCHMARK) ?? [], now)?.price ?? null }
          : null,
    };
    const stocks = await Promise.all(shown.map((t) => oneStock(t, ctx, shared)));
    const more = left.length ? `${left.length} more not read (${left.join(", ")}): ask for them in another call.` : null;

    return {
      summary: `${stocks.length} stock${stocks.length === 1 ? "" : "s"}' data${more ? `; ${more}` : "."}`,
      data: {
        stocks,
        ...(more ? { more } : {}),
        items: [
          ...stocks.map((s) => ({ kind: "ticker" as const, ticker: s.ticker, tag: s.priorCoverage ? "Prior coverage" : "Research", text: s.chip })),
          ...(more ? [{ kind: "generic" as const, text: more }] : []),
        ],
      },
      sources: stocks.flatMap((s) => [
        quotes[s.ticker]?.quote?.source === "finnhub"
          ? { provider: "Finnhub", title: `${s.ticker} Real-Time Quote`, url: "https://finnhub.io/docs/api/quote" }
          : { provider: "Alpaca", title: `${s.ticker} Real-Time Quote`, url: "https://docs.alpaca.markets/reference/stocksnapshots-1" },
        { provider: "Finnhub", title: `${s.ticker} Company Profile`, url: "https://finnhub.io/docs/api/company-profile2" },
        { provider: "Finnhub", title: `${s.ticker} Earnings`, url: "https://finnhub.io/docs/api/company-earnings" },
        { provider: "SEC EDGAR", title: `${s.ticker} results filings (8-K item 2.02)`, url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${s.ticker}&type=8-K` },
        ...(s.technicals ? [{ provider: "Alpaca", title: `${s.ticker} Daily Bars`, url: "https://alpaca.markets/docs/api-references/market-data-api/stock-pricing-data/historical/" }] : []),
      ]),
    };
  },
});
