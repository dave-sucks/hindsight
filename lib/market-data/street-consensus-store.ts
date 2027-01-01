/**
 * The stored side of Wall Street's numbers (street-consensus.ts): the targets
 * and ratings, one StreetConsensus row per stock per day, and the EPS
 * estimates, one EpsEstimate row per stock, with each pull's reply kept as
 * received in EstimatePull. A failed pull writes nothing, so the last row
 * stands.
 */
import { prisma } from "@/lib/prisma";
import { finnhub } from "@/lib/agent/research-helpers";
import { getCalendarForSymbol } from "@/lib/market-data/earnings-calendar";
import { alphaVantageReply, nyDay, readEstimates, readRatings, sentisenseStocks, sentisenseTargets, type EpsEstimateFacts, type StreetFacts } from "@/lib/market-data/street-consensus";

const ONE_DAY_MS = 86_400_000;
/** A stock's last row is read this long, then reads as absent. */
const KEEP_DAYS = 14;
/**
 * Stocks pulled each weekday morning, the ones pulled longest ago first, so a
 * longer watchlist waits longer for its turn and costs no more. SentiSense's
 * free plan gives 1,000 calls a month: 30 on up to 23 weekdays is 690, its
 * list 31 and the probe 23, which leaves about 250 for stocks read for the
 * first time. At 30 a morning, 300 stocks stay inside KEEP_DAYS.
 */
const MORNING_PULLS = 30;
/** The same for EPS estimates: Alpha Vantage's free plan gives 25 calls a day, and the probe takes one, which leaves 4 for stocks read for the first time. */
const MORNING_ESTIMATES = 20;
/** The vendor's name on each kept pull of the estimates. */
const ESTIMATE_SOURCE = "alphavantage";
/** The last day of Nasdaq's rows. SentiSense counts other analysts, so a move is never read from one to the other. */
const NASDAQ_LAST_DAY = "2026-12-17";

/** Pull a stock's targets and ratings and store them. Throws, writing nothing, when either is missing. */
export async function pullStreet(ticker: string, now: Date = new Date()): Promise<StreetFacts> {
  const T = ticker.toUpperCase();
  const [targets, recs] = await Promise.all([sentisenseTargets(T), finnhub(`/stock/recommendation?symbol=${T}`, 2)]);
  const ratings = readRatings(recs.data);
  if (!ratings) throw new Error(recs.error ?? "finnhub: no ratings");
  const { buy, hold, sell } = ratings;
  const facts = { ticker: T, ...targets, buy, hold, sell };
  await prisma.streetConsensus.upsert({
    where: { ticker_asOf: { ticker: T, asOf: facts.asOf } },
    create: { ...facts, fetchedAt: now },
    update: { ...facts, fetchedAt: now },
  });
  return facts;
}

/** This morning's stocks: of those SentiSense follows, the 30 pulled longest ago, one with no row first. */
export async function streetDue(tickers: string[], now: Date = new Date()): Promise<string[]> {
  const [followed, rows] = await Promise.all([sentisenseStocks(), newestStreetRows(tickers, now)]);
  const pulledAt = (t: string) => rows.get(t.toUpperCase())?.fetchedAt.getTime() ?? 0;
  return tickers.filter((t) => followed.has(t.toUpperCase())).sort((a, b) => pulledAt(a) - pulledAt(b)).slice(0, MORNING_PULLS);
}

/** Pull each stock in turn, `gapMs` apart; one stock's failure never stops the others. */
export async function pullMany(tickers: string[], pull: (ticker: string) => Promise<unknown>, gapMs: number): Promise<{ written: number; missed: string[] }> {
  let written = 0;
  const missed: string[] = [];
  for (const [i, ticker] of tickers.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, gapMs));
    try {
      await pull(ticker);
      written++;
    } catch (err) {
      missed.push(`${ticker}(${err instanceof Error ? err.message.slice(0, 60) : "error"})`);
    }
  }
  return { written, missed };
}

/** The newest stored row for each ticker, from the last 14 New York days. */
export async function newestStreetRows(tickers: string[], now: Date = new Date()): Promise<Map<string, StreetFacts & { fetchedAt: Date }>> {
  if (tickers.length === 0) return new Map();
  const rows = await prisma.streetConsensus.findMany({
    where: { ticker: { in: tickers.map((t) => t.toUpperCase()) }, asOf: { gte: nyDay(new Date(now.getTime() - KEEP_DAYS * ONE_DAY_MS)) } },
    orderBy: { asOf: "desc" },
    distinct: ["ticker"],
  });
  return new Map(rows.map((r) => [r.ticker, r]));
}

/** The newest row from about a month ago (the newest on or before 30 days back, within 45), to say which way the Street moved. */
export async function monthAgoStreetRows(tickers: string[], now: Date = new Date()): Promise<Map<string, StreetFacts>> {
  if (tickers.length === 0) return new Map();
  const rows = await prisma.streetConsensus.findMany({
    where: {
      ticker: { in: tickers.map((t) => t.toUpperCase()) },
      asOf: { gt: NASDAQ_LAST_DAY, lte: nyDay(new Date(now.getTime() - 30 * ONE_DAY_MS)), gte: nyDay(new Date(now.getTime() - 45 * ONE_DAY_MS)) },
    },
    orderBy: { asOf: "desc" },
    distinct: ["ticker"],
  });
  return new Map(rows.map((r) => [r.ticker, r]));
}

/** The newest row. A stock with none in 14 days is pulled now, when SentiSense follows it; null when that fails or it doesn't. */
export async function streetFor(ticker: string, now: Date = new Date()): Promise<StreetFacts | null> {
  const T = ticker.toUpperCase();
  const newest = (await newestStreetRows([T], now)).get(T);
  if (newest) return newest;
  try {
    return (await sentisenseStocks()).has(T) ? await pullStreet(T, now) : null;
  } catch (err) {
    console.warn(`[street-consensus] ${T}: pull failed, nothing stored: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}

/** Pull a stock's EPS estimates, write them over its row and keep the reply as received. Throws, writing nothing, when the source refuses, or the report calendar or the company's currency can't be read; a stock it has none for is stored as that, so it waits its turn like the rest. */
export async function pullEstimate(ticker: string, now: Date = new Date()): Promise<EpsEstimateFacts> {
  const T = ticker.toUpperCase();
  const today = nyDay(now);
  const [reply, calendar, stored, profile] = await Promise.all([
    alphaVantageReply(T),
    getCalendarForSymbol(T, now),
    // The calendar goes back about a month; the nightly reports go further.
    prisma.reportResult.findFirst({ where: { symbol: T, reportDate: { lt: today } }, orderBy: { reportDate: "desc" }, select: { reportDate: true } }),
    finnhub(`/stock/profile2?symbol=${T}`, 2),
  ]);
  const rows = reply.estimates ?? [];
  if (calendar.failed || profile.error) throw new Error(profile.error ?? "finnhub: no earnings calendar");
  const next = calendar.next?.reportDate ?? null;
  const last = [calendar.latest?.reportDate, stored?.reportDate].filter((d) => d != null).sort().at(-1) ?? (next ? null : today);
  const company = profile.data as { currency?: string; estimateCurrency?: string } | null;
  const facts = {
    ticker: T,
    asOf: today,
    currency: company?.estimateCurrency || company?.currency || "USD",
    ...readEstimates(rows, next, last),
  };
  await prisma.epsEstimate.upsert({ where: { ticker: T }, create: facts, update: facts });
  // Every read uses the row above, so a reply that can't be kept costs only the history.
  if (rows.length > 0) {
    await prisma.estimatePull
      .create({ data: { ticker: T, source: ESTIMATE_SOURCE, payload: reply as object } })
      .catch((err) => console.warn(`[street-consensus] ${T}: reply not kept: ${err instanceof Error ? err.message : err}`));
  }
  return facts;
}

/** Each ticker's stored estimates, when pulled in the last 14 New York days. */
export async function newestEstimates(tickers: string[], now: Date = new Date()): Promise<Map<string, EpsEstimateFacts>> {
  if (tickers.length === 0) return new Map();
  const rows = await prisma.epsEstimate.findMany({
    where: { ticker: { in: tickers.map((t) => t.toUpperCase()) }, asOf: { gte: nyDay(new Date(now.getTime() - KEEP_DAYS * ONE_DAY_MS)) } },
  });
  return new Map(rows.map((r) => [r.ticker, r]));
}

/** This morning's stocks for estimates: the 20 pulled longest ago, one with no row first. */
export async function estimatesDue(tickers: string[], now: Date = new Date()): Promise<string[]> {
  const rows = await newestEstimates(tickers, now);
  const pulledOn = (t: string) => rows.get(t.toUpperCase())?.asOf ?? "";
  return [...tickers].sort((a, b) => pulledOn(a).localeCompare(pulledOn(b))).slice(0, MORNING_ESTIMATES);
}

/** The last pull asked for by a read. The next waits for it: Alpha Vantage refuses a second call in the same second, and one read can cover ten stocks. */
let lastPull: Promise<unknown> = Promise.resolve();

/** The stored estimates. A stock with none in 14 days is pulled now; null when that fails. */
export async function estimateFor(ticker: string, now: Date = new Date()): Promise<EpsEstimateFacts | null> {
  const T = ticker.toUpperCase();
  const stored = (await newestEstimates([T], now)).get(T);
  if (stored) return stored;
  try {
    const pull = lastPull.then(() => pullEstimate(T, now));
    lastPull = pull.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 1_100)));
    return await pull;
  } catch (err) {
    console.warn(`[street-consensus] ${T}: no estimates stored: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}
