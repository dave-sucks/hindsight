/**
 * get_stock_data — migrated to defineTool().
 *
 * One stock's price, company, valuation, Wall Street's view and the chart
 * (lib/market-data/price-structure.ts: a year of daily bars read into
 * moving averages, ATR, swings, base, gaps, relative strength). Alpaca for
 * the live price and the bars, Finnhub for the profile and the reported EPS.
 * No headlines: news is the web search's (expert review 4.4-4).
 */

import { z } from "zod";
import { streetFor } from "@/lib/market-data/street-consensus-store";
import type { StreetFacts } from "@/lib/market-data/street-consensus";
import { defineTool } from "@/lib/agent/define-tool";
import { finnhub } from "@/lib/agent/research-helpers";
import { getDailyBars, getTodaySessionBars } from "@/lib/alpaca";
import {
  computePriceStructure,
  type PriceStructure,
} from "@/lib/market-data/price-structure";
import { getBenchmarkBars, CHART_SESSIONS } from "@/lib/market-data/benchmark-bars";
import { latestReport } from "@/lib/market-data/earnings-calendar";
import { readPrice } from "@/lib/market-data/quote-age";
import { getLiveQuote } from "@/lib/market-data/live-quote";
import { checkUniverse } from "@/lib/agent/universe";
import { getStockGics, type StockGics } from "@/lib/universe/stock-gics";
import { gicsFundFor } from "@/lib/universe/gics";
import { trailingPe } from "@/lib/agent/thesis-research/valuation";
import type { UniverseCheck } from "@/lib/agent/universe";
import {
  getTickerHistory,
  formatTickerHistory,
  formatTickerHistoryShort,
} from "@/lib/agent/context-bundle";
import { minutesIntoSession, sessionProgress } from "@/lib/market-hours";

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

export const getStockData = defineTool({
  description:
    "One stock's price, company, the P/E on the last four reported quarters, Wall Street's ratings and targets, and the chart: a year of daily bars read into moving averages (20/50/150/200-day with slope), ATR, swing high and low, the current base and its pivot, recent gaps, volume against its average, relative strength against SPY and the sector fund, and the trend checks. " +
    "A stock with its row in your message already has its price, its averages, its range and Wall Street's view there: call this for a fresh quote before you trade it, for a stock with no row (a rival, a new name), or for the chart's swings, base and gaps the row doesn't carry. " +
    "It has no news: the web search does.",
  schema: z.object({
    ticker: z.string().describe("Stock ticker symbol, e.g. AAPL"),
    include_technicals: z
      .boolean()
      .optional()
      .describe("Include the chart (price structure from a year of daily bars). Default true."),
  }),
  ui: "tool-ui" as const,
  groupId: "Researching",

  progressLabel: (args) => `Pulling $${args.ticker.toUpperCase()}'s snapshot`,

  // Our history leads the summary; `data.priorCoverage` is for the Writer's data block (pull-data.ts), so the model reads it once.
  forModel: (result) => {
    if (!result.ok) return result;
    const data = result.data as Record<string, unknown> | undefined;
    if (!data || !("priorCoverage" in data)) return result;
    const { priorCoverage: _said, ...rest } = data;
    void _said;
    return { ...result, data: rest };
  },

  execute: async ({ ticker, include_technicals }, ctx) => {
    const doTechnicals = include_technicals !== false;

    // ── Our history with THIS name, attached to the research call ────────
    // This is the tool that runs on every candidate, so it is where "what
    // happened last time we looked at this stock" belongs. Leaving it to a
    // separate get_theses call the agent may or may not make is the exact
    // shape of the 2026-08-25 failure: the triage graded 13 names, called
    // no history tool at all, and scored them on a scout's public record
    // instead of our own P&L.
    //
    // Covers what the book-level block cannot: names we researched and
    // declined, or watched and dropped, without ever trading them.
    // Fail-open — history is context, never a reason a data pull dies.
    // Account-wide, not seat-only (principal's call, 2026-08-27): a name is
    // a name. AKAM lost $396 on Catalyst and $675 on Momentum independently
    // and neither run could see the other's result. Other seats' trades are
    // labelled with the seat so a different mandate reads as evidence
    // rather than a verdict.
    const priorCoverage = ctx.analystId
      ? await getTickerHistory({
          analystId: ctx.analystId,
          accountId: ctx.accountId,
          ticker,
        })
      : null;
    // The Writer reads this in its data block and has no get_theses to look the rest up with.
    const priorCoverageNote = priorCoverage
      ? formatTickerHistory(priorCoverage, { lookup: ctx.runMode !== "THESIS_WRITER" })
      : null;
    // The chat row gets a one-liner; the full paragraph goes to the model.
    const priorCoverageChip = priorCoverage
      ? formatTickerHistoryShort(priorCoverage)
      : null;

    // Candle data comes from Alpaca only (getDailyBars: SIP, IEX fallback).
    // Finnhub `/stock/candle` requires the paid plan (403 on basic) and FMP
    // is gone (2026-09-08).
    const [quoteResult, profileResult, earningsResult, recsResult, priceTargetResult] =
      await Promise.all([
        getLiveQuote(ticker, { caller: "other", creds: ctx.alpacaCreds }),
        finnhub(`/stock/profile2?symbol=${ticker}`, 2),
        // The reported quarters' EPS: the P/E on the last four, as the valuation lines read it (expert review 2.4).
        finnhub(`/stock/earnings?symbol=${ticker}`, 2),
        finnhub(`/stock/recommendation?symbol=${ticker}`, 2),
        // The Street's targets and rating split: the stored Nasdaq row (the
        // same one every agent's row carries), pulled fresh when a day old.
        streetFor(ticker).then((s) => ({ data: s, error: undefined as string | undefined })).catch((e: unknown) => ({ data: null, error: e instanceof Error ? e.message : "street" })),
      ]);

    const quote = quoteResult.quote;
    // The stock's saved GICS place, read once for the fund and the universe check.
    let gicsRead: Promise<StockGics | undefined> | null = null;
    const savedGics = () =>
      (gicsRead ??= getStockGics([ticker]).then((m) => m.get(ticker.toUpperCase())).catch(() => undefined));
    const profile = profileResult.data as Record<string, unknown> | null;
    const reported = Array.isArray(earningsResult.data) ? (earningsResult.data as Array<{ actual?: unknown; period?: unknown }>) : [];
    const recommendations = recsResult.data;

    const errors: string[] = [];
    if (quoteResult.error) errors.push(quoteResult.error);
    if (profileResult.error) errors.push(profileResult.error);
    if (earningsResult.error) errors.push(earningsResult.error);

    const latestRec = Array.isArray(recommendations)
      ? (recommendations as Record<string, number>[])[0]
      : null;

    // ── The chart ──────────────────────────────────────────────────────────
    // A year of completed daily sessions → lib/market-data/price-structure.ts.
    // SPY and the sector ETF come from the shared benchmark cache. The live
    // quote is the price distances are measured from. Fail-open: no bars, no
    // chart block — never a reason the research call dies.
    let techData:
      | (Omit<PriceStructure, "verdict"> & {
          volumeFeed: "sip" | "iex";
          /**
           * Today's session so far — the chart above is completed sessions
           * only, so "is today's breakout on volume?" needs its own read
           * (DAV-247 review: the tactical volume gate read a field #628
           * removed). Consolidated volume, to the minute. Null
           * before the first print or when the vendor didn't answer.
           */
          today: {
            volumeSoFar: number;
            /** volumeSoFar against a FULL day's 20-day average: during the session, part of a day against a whole one. */
            volumeVsAvg20: number | null;
            /** The minutes of trading volumeSoFar covers, of sessionMinutes (equal once the session is over). */
            minutesIntoSession: number | null;
            sessionMinutes: number | null;
            /** What the number is, in words (todayVolumeRead). */
            volumeRead: string | null;
            open: number | null;
            gapPct: number | null;
          } | null;
        })
      | null = null;
    let lastBar: { price: number; date: string } | null = null;
    if (doTechnicals) {
      // The stock's own group's fund, from its saved GICS place (expert review 1.14-9); none until it is classified.
      const fund = gicsFundFor((await savedGics())?.place.subIndustry.code);
      const sectorEtf = fund?.fund ?? null;
      const [own, spy, sector, report] = await Promise.all([
        getDailyBars(ticker, CHART_SESSIONS, ctx.alpacaCreds).catch((err) => {
          console.warn(`[tool] get_stock_data: bars failed for ${ticker}:`, err instanceof Error ? err.message : err);
          return null;
        }),
        getBenchmarkBars("SPY", ctx.alpacaCreds).catch(() => undefined),
        sectorEtf ? getBenchmarkBars(sectorEtf, ctx.alpacaCreds).catch(() => undefined) : undefined,
        latestReport(ticker).catch(() => null),
      ]);
      const tail = own?.bars.at(-1);
      if (tail) lastBar = { price: tail.close, date: tail.date };
      const structure = own
        ? computePriceStructure({
            bars: own.bars,
            price: quote?.c ?? null,
            spyBars: spy,
            sectorBars: sector,
            sectorEtf,
            sectorFundName: fund?.name ?? null,
            report: report ? { date: report.reportDate, hour: report.hour } : null,
          })
        : null;
      if (structure && own) {
        const todayBar = (await getTodaySessionBars([ticker.toUpperCase()]).catch(() => ({}) as Record<string, { volume: number }>))[ticker.toUpperCase()];
        const recentVols = own.bars.slice(-20).map((b) => b.volume);
        const avg20 = recentVols.length === 20 ? recentVols.reduce((a, b) => a + b, 0) / 20 : null;
        const open = quote?.o ?? null;
        const prevClose = quote?.pc ?? null;
        const ratio = todayBar && avg20 ? Math.round((todayBar.volume / avg20) * 100) / 100 : null;
        const progress = sessionProgress(new Date());
        // The chart's numbers without its one-word verdict (expert review 2.4): the averages, base, swings and trend checks say it.
        const { verdict: _verdict, ...chart } = structure;
        techData = {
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
      }
      else if (own) console.warn(`[tool] get_stock_data: ${own.bars.length} bars for ${ticker} — too few for a chart.`);
    }

    // ── Price targets ──────────────────────────────────────────────────────
    const street = priceTargetResult.data as StreetFacts | null;
    const targetsData = street
      ? { consensus: street.targetAvg, high: street.targetHigh, low: street.targetLow, median: undefined as number | undefined, numAnalysts: street.analysts, asOf: street.asOf }
      : null;

    // ── Normalize data ─────────────────────────────────────────────────────
    const fPct = (n: number | null | undefined) => n != null ? `${n >= 0 ? "+" : ""}${n.toFixed(2)}%` : "";
    const fCompact = (n: number | null | undefined) => {
      if (n == null) return "";
      if (n >= 1e12) return `$${(n / 1e12).toFixed(1)}T`;
      if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
      if (n >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
      return `$${n.toLocaleString()}`;
    };

    // How old the price is, in words when it isn't live (lib/market-data/
    // quote-age). A failed quote used to leave the chart measured from the
    // last close with nothing said — NVDA 2026-09-14 read as above its
    // 50-day while it was trading below it.
    const priceReading = readPrice({ ticker, quote, quoteError: quoteResult.error, lastClose: lastBar, now: new Date() });
    const quoteData = quote && quote.c
      ? { price: quote.c, change: quote.d ?? 0, changePct: quote.dp ?? 0, high: quote.h, low: quote.l, open: quote.o, prevClose: quote.pc, asOf: priceReading.asOf, ageMinutes: priceReading.ageMinutes, live: priceReading.live }
      : null;
    // The sector and industry are the stock's saved GICS place, the one
    // classification (expert review 1.14-2); never Finnhub's word.
    const place = (await savedGics())?.place ?? null;
    const companyData = profile && profile.name
      ? {
          name: profile.name as string,
          sector: place?.sector.name ?? NOT_CLASSIFIED_YET,
          industry: place?.industry.name ?? NOT_CLASSIFIED_YET,
          marketCap: marketCapAt(profile, quote?.c ?? null),
          exchange: (profile.exchange as string) ?? "",
          country: (profile.country as string) ?? "",
        }
      : null;
    // One number per fact (expert review 2.4): the P/E at the live price on the last four reported quarters, as the valuation lines give it.
    const quarterlyEps = [...reported]
      .sort((a, b) => String(b.period ?? "").localeCompare(String(a.period ?? "")))
      .map((q) => (typeof q.actual === "number" ? q.actual : NaN))
      .filter((n) => Number.isFinite(n));
    const financialsData = { peTrailing: trailingPe(quote?.c ?? null, quarterlyEps) };
    // The rating split from the same row as the targets; Finnhub's monthly trend only without one.
    const consensusData = street && street.buy + street.hold + street.sell > 0
      ? { buy: street.buy, hold: street.hold, sell: street.sell, strongBuy: 0, strongSell: 0 }
      : latestRec
        ? { buy: latestRec.buy, hold: latestRec.hold, sell: latestRec.sell, strongBuy: latestRec.strongBuy, strongSell: latestRec.strongSell }
        : null;

    // ── Summary ────────────────────────────────────────────────────────────
    const sParts: string[] = [];
    if (priceReading.warning) sParts.push(`⚠ ${priceReading.warning}`);
    if (companyData?.name) sParts.push(`${ticker} — ${companyData.name}`);
    else sParts.push(ticker);
    if (quoteData) sParts.push(`$${quoteData.price} (${fPct(quoteData.changePct)})`);

    const metaParts: string[] = [];
    if (companyData) metaParts.push(place ? `${place.sector.name} › ${place.industry.name}` : "industry not classified yet");
    if (companyData?.marketCap) metaParts.push(fCompact(companyData.marketCap));
    if (financialsData.peTrailing != null) metaParts.push(`P/E ${financialsData.peTrailing.toFixed(1)} on the last four quarters`);
    if (consensusData) {
      const total = consensusData.strongBuy + consensusData.buy + consensusData.hold + consensusData.sell + consensusData.strongSell;
      if (total > 0) metaParts.push(`${Math.round((consensusData.strongBuy + consensusData.buy) / total * 100)}% Buy`);
    }
    if (metaParts.length > 0) sParts.push(metaParts.join(" · "));
    if (techData) {
      const techParts: string[] = [];
      if (techData.rsi14 != null) techParts.push(`RSI ${Math.round(techData.rsi14)}`);
      if (techParts.length > 0) sParts.push(techParts.join(", "));
    }

    const tickerSummaryParts: string[] = [];
    if (priceReading.warningShort) tickerSummaryParts.push(`⚠ ${priceReading.warningShort}`);
    if (companyData?.name) tickerSummaryParts.push(companyData.name);
    if (metaParts.length > 0) tickerSummaryParts.push(metaParts.join(" · "));
    // The chart numbers the agent was handed, on the row — the same object it
    // reads, so the row is proof of what it saw.
    if (techData) {
      const $ = (n: number) => `$${n.toFixed(2)}`;
      const vs = (m: { value: number; pctFromPrice: number } | null | undefined, label: string) =>
        m ? `${label} ${$(m.value)} (${m.pctFromPrice >= 0 ? "+" : ""}${m.pctFromPrice.toFixed(1)}%)` : null;
      const chart = [
        vs(techData.sma.d50, "50-day"),
        vs(techData.sma.d200, "200-day"),
        techData.base && !techData.base.brokenOut ? `base breakout ${$(techData.base.pivot)}` : null,
        techData.swings.lastLow ? `swing low ${$(techData.swings.lastLow.price)}` : null,
        techData.atr14 ? `moves ${$(techData.atr14.dollars)}/day` : null,
        techData.today?.volumeVsAvg20 != null ? `volume ${todayVolumeRead(techData.today.volumeVsAvg20, techData.today.sessionMinutes != null ? { minutes: techData.today.minutesIntoSession ?? 0, total: techData.today.sessionMinutes } : null)}` : null,
      ].filter(Boolean);
      if (chart.length) tickerSummaryParts.push(chart.join(" · "));
    }

    // ── Universe check (informational) ──────────────────────────────────
    // If the analyst has a Universe fence, check whether this ticker falls
    // inside it. The result is included in the data payload so the agent
    // sees "outside Universe — sector mismatch" in the tool result and can
    // decide whether to proceed. This is belt-and-suspenders alongside the
    // prompt-level enforcement.
    let universeCheck: UniverseCheck | undefined;
    const hasFence =
      (ctx.sectors?.length ?? 0) > 0 ||
      (ctx.exclusionList?.length ?? 0) > 0 ||
      ctx.marketCapMin != null ||
      ctx.marketCapMax != null;

    if (hasFence) {
      // The stock's saved GICS sector (expert review 1.14-2); none until
      // it is classified. Held and watched stocks bypass the fence in code.
      const saved = await savedGics();
      universeCheck = checkUniverse(
        {
          ticker,
          sector: saved?.place.sector.name ?? null,
          marketCap: companyData?.marketCap ?? null,
        },
        {
          sectors: ctx.sectors,
          marketCapMin: ctx.marketCapMin ?? null,
          marketCapMax: ctx.marketCapMax ?? null,
          exclusionList: ctx.exclusionList,
          positionTickers: ctx.positionTickers,
          watchlistTickers: ctx.watchlist,
        },
      );
      if (!universeCheck.inUniverse) {
        sParts.push(`⚠ Outside Universe: ${universeCheck.failedReasons.join("; ")}`);
      }
    }

    return {
      // Prior coverage leads the summary. The model reads this line before
      // it reads the price — which is the point.
      summary:
        (priorCoverageNote ? `[Our history with $${ticker}] ${priorCoverageNote} ` : "") +
        sParts.join(". ") +
        ".",
      data: {
        ...(priorCoverageNote ? { priorCoverage: priorCoverageNote } : {}),
        ...(priceReading.warning ? { priceWarning: priceReading.warning } : {}),
        quote: quoteData,
        company: companyData,
        financials: financialsData,
        technicals: techData,
        analystConsensus: consensusData,
        priceTargets: targetsData,
        ...(universeCheck ? { universeCheck } : {}),
        ...(errors.length > 0 ? { apiErrors: errors } : {}),
        tickers: [
          {
            ticker,
            tag: priorCoverageChip ? "Prior coverage" : "Research",
            summary: priorCoverageChip
              ? `${priorCoverageChip} ${tickerSummaryParts.join(". ")}`
              : tickerSummaryParts.join(". "),
          },
        ],
      },
      sources: [
        quote?.source === "finnhub"
          ? { provider: "Finnhub", title: `${ticker} Real-Time Quote`, url: "https://finnhub.io/docs/api/quote" }
          : { provider: "Alpaca", title: `${ticker} Real-Time Quote`, url: "https://docs.alpaca.markets/reference/stocksnapshots-1" },
        { provider: "Finnhub", title: `${ticker} Company Profile`, url: "https://finnhub.io/docs/api/company-profile2" },
        { provider: "Finnhub", title: `${ticker} Reported Earnings`, url: "https://finnhub.io/docs/api/company-earnings" },
        ...(consensusData ? [{ provider: "Finnhub", title: `${ticker} Analyst Consensus`, url: "https://finnhub.io/docs/api/recommendation-trends" }] : []),
        ...(techData ? [{ provider: "Alpaca", title: `${ticker} One-Year Daily Bars`, url: "https://alpaca.markets/docs/api-references/market-data-api/stock-pricing-data/historical/" }] : []),
      ],
    };
  },
});
