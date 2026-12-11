/**
 * What the trigger check reads for each stock, loading only what its triggers read. The one read of "is it true
 * now": the check, place_trade's and edit_triggers' replies (true-now.ts) and the stock table read it, so what
 * fires a trade is what an agent is told.
 */
import { prisma } from "@/lib/prisma";
import { getLiveQuotes, type LiveQuoteResult } from "@/lib/market-data/live-quote";
import type { QuoteCaller } from "@/lib/market-data/quote-budget";
import { quoteAgeMs, staleForTrading } from "@/lib/market-data/quote-age";
import { SHAPE_CHECKER } from "@/lib/agent/triggers/condition/read";
import { conditionsOf, readsSource, readsThePosition, shapeOf, type Source, type When } from "@/lib/agent/triggers/condition";
import type { EvaluationContext, GroupFundRead } from "@/lib/agent/triggers/evaluate";
import { EARNINGS_LOOKAHEAD_DAYS, fetchEarningsWindow, reconcileUpcomingReport, TRIGGER_EARNINGS_LOOKBACK_DAYS, type EarningsWindow } from "@/lib/agent/triggers/earnings";
import type { Trigger } from "@/lib/agent/triggers/types";
import { getTodaySessionBars, type AlpacaCredentials } from "@/lib/alpaca";
import { raiseWaterMarks } from "@/lib/trading/water-mark";
import { positionsOfTheses } from "@/lib/trading/position-thesis";
import { ensureIndicatorSnapshots } from "@/lib/market-data/ensure-snapshots";
import { loadGroupFunds } from "@/lib/market-data/group-funds";
import { newestStreetRows } from "@/lib/market-data/street-consensus-store";
import { fetchBookFilings, type BookFilings } from "@/lib/market-data/sec-filings";

/** Reads the move from yesterday's close (its own, or against its group's): on the close it needs that close in hand. */
function readsTheDaysMove(p: When): boolean {
  const w = shapeOf(p);
  return w != null && conditionsOf(w).some((c) => (c.watch === "move" && c.variable === "prev_close") || c.watch === "group_move");
}

/** A trigger read off our open position: on the close it needs the position in hand. */
function readsPosition(p: When): boolean {
  const w = shapeOf(p);
  return w != null && readsThePosition(w);
}

export function shapeForLoading(p: When) {
  try {
    return shapeOf(p);
  } catch {
    return null;
  }
}

/** Does the pass load `source` for it: the snapshot, today's volume, the earnings calendar, filings. */
function reads(p: When, source: Source): boolean {
  const w = shapeForLoading(p);
  return w != null && readsSource(w, source);
}

/** Does this predicate read the earnings calendar at all? Drives the fetch. */
export const needsEarningsData = (p: When) => reads(p, "earnings");
/** Does this predicate ask about a report that hasn't happened yet? Drives the lookahead. */
export const needsUpcomingEarnings = (p: When) => SHAPE_CHECKER.readsUpcomingReport(p);
/** Does this predicate read SEC filings? Drives the one EDGAR call. */
export const needsFilings = (p: When) => reads(p, "filings");
/** Does this predicate watch the Market Reviewer's notes? Drives the one query, and selects the triggers of the pass a saved note starts. */
export const needsNotes = (p: When) => reads(p, "notes");
/** How far back a note counts: a rule saved today doesn't fire on last week's note. */
const NOTE_LOOKBACK_MS = 24 * 60 * 60 * 1000;
/** Does this predicate read the daily indicator snapshot? Drives the load. */
export const needsIndicators = (p: When) => reads(p, "snapshot");
/** Does this predicate read Wall Street's targets? Drives the Street row load. */
export const needsStreet = (p: When) => reads(p, "street");
/** Does this predicate read the stock's group fund (expert review 1.15)? Drives the fund's load. */
export const needsFund = (p: When) => reads(p, "fund");
/** Does this predicate read today's session volume? Drives the Alpaca call. */
export const needsTodayVolume = (p: When) => reads(p, "volume");

type Position = NonNullable<EvaluationContext["position"]>;

/** Each held stock's open position, found by the one link: what we paid, the high since we bought (raised from `marks` first) and the day we bought. */
async function openPositions(theses: ReadStock[], marks: { quotes: Record<string, LiveQuoteResult>; now: Date } | null): Promise<Map<string, Position>> {
  const held = theses.filter((t) => t.status === "HOLDING");
  const link = held.length ? await positionsOfTheses(held.map((t) => t.id)) : new Map<string, string>();
  const found = link.size
    ? await prisma.position.findMany({
        where: { id: { in: [...link.keys()] }, status: "OPEN" },
        select: { id: true, symbol: true, direction: true, openedAt: true, avgCost: true, peakPrice: true, peakAt: true, troughPrice: true, troughAt: true },
        orderBy: { openedAt: "desc" },
      })
    : [];
  const positions = marks ? await raiseWaterMarks(found, marks.quotes, marks.now) : found;
  const out = new Map<string, Position>();
  for (const p of positions) {
    const thesisId = link.get(p.id)!;
    if (!out.has(thesisId)) out.set(thesisId, { avgCost: p.avgCost, peakPrice: p.peakPrice, openedAt: p.openedAt });
  }
  return out;
}

/** A stock as the check reads it. */
export interface ReadStock {
  id: string;
  userId: string;
  ticker: string;
  status: string;
  direction: string | null;
  createdAt: Date;
  lastReviewedAt?: Date | null;
  catalystDate: Date | null;
}

/** One stock's read: the context its triggers are read against, and what the check's own steps read beside it. */
export interface StockRead {
  ctx: EvaluationContext;
  /** The quote as it came, before the close pass puts the day's close in its place. */
  quote: { price: number; changePct: number; prevClose?: number; open: number | null; stale: boolean } | undefined;
  todayBar: { close: number; high: number; low: number; volume: number } | undefined;
  /** The calendar's report date beside the one believed (DAV-293). */
  calendarDate: string | null;
  /** The trigger has everything it reads in hand: an input that didn't load is not a false. */
  inHand: (t: Trigger) => boolean;
}

/**
 * Each stock read for its triggers, loading only what they read. The check passes its pass (`session`: the close
 * reads the day's bar, and the session's pass raises each position's high); every other reader passes none.
 */
export async function readStocks(
  stocks: Array<{ thesis: ReadStock; triggers: Trigger[] }>,
  opts: { now: Date; session?: "INTRADAY" | "CLOSE" | "NOTES"; caller?: QuoteCaller; creds?: AlpacaCredentials; quotes?: Record<string, LiveQuoteResult> },
): Promise<Map<string, StockRead>> {
  const { now, session, creds } = opts;
  const caller = opts.caller ?? "other";
  const candidates = stocks.map((s) => ({ thesis: s.thesis, ladder: s.triggers }));
  const checked = (c: (typeof candidates)[number]) => c.ladder;
  const out = new Map<string, StockRead>();
  if (candidates.length === 0) return out;

  // Cap unique tickers per tick. Theses past the cap defer to the next
  // tick.
  const uniqueTickers = Array.from(
    new Set(candidates.map((c) => c.thesis.ticker)),
  ).slice(0, 200);
  // The whole book in one call, and never the caller that yields when a
  // vendor's minute runs low (lib/market-data/quote-budget).
  const liveQuotes = opts.quotes ?? (await getLiveQuotes(uniqueTickers, { caller, creds, now }));
  // A held stock's position; the session's pass raises each one's high from these quotes first.
  const positionOf = await openPositions(
    candidates.map((c) => c.thesis),
    session === "INTRADAY" ? { quotes: liveQuotes, now } : null,
  );
  const quoteResults = uniqueTickers.map((ticker) => {
    const { quote: q, error } = liveQuotes[ticker.toUpperCase()] ?? { quote: null };
    if (!q) {
      console.error(`[check-read] NO PRICE ${ticker} — its price triggers are not checked this pass: ${error ?? "no quote"}`);
      return [ticker, null] as const;
    }
    // A stale quote still scores sells and reviews — skipping a stop is
    // the worse failure — but a buy never fires on it (shouldFire reads
    // `stale`; DAV-261). See lib/market-data/quote-age.
    const stale = staleForTrading(q, new Date());
    if (stale) {
      const age = quoteAgeMs(q);
      console.warn(
        `[check-read] STALE QUOTE ${ticker}: ${age != null ? Math.round(age / 60_000) + "min old" : "no timestamp"} (price ${q.c}, ${q.source}) — sells evaluate, buys wait`,
      );
    }
    // Daily % change vs prior close. Null when the prior close is unknown
    // (live-quote never invents one); only then 0, because we genuinely
    // can't tell.
    const changePct = q.dp ?? 0;
    // Prior close: a gap reads it.
    const prevClose = q.pc ?? undefined;
    // Today's regular-session open — gap reads it. A quote from an
    // earlier session carries that session's open, which is not today's.
    const etDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const open = etDay(new Date(q.t * 1000)) === etDay(now) ? q.o : null;
    return [ticker, { price: q.c, changePct, prevClose, open, stale }] as const;
  });
  const quoteByTicker = new Map(quoteResults);

  // The daily indicator snapshot — only for tickers with a rung that
  // reads the chart. A ticker added since 06:30 has none yet; a few are
  // computed on the spot each pass so a mid-day add isn't dark until
  // tomorrow (ensure-snapshots, DAV-247 review).
  const chartTickers = Array.from(
    new Set(
      candidates
        .filter((c) => checked(c).some((t) => needsIndicators(t.predicate)))
        .map((c) => c.thesis.ticker),
    ),
  ).filter((t) => uniqueTickers.includes(t));
  const indicators = chartTickers.length
    ? await ensureIndicatorSnapshots(chartTickers, { now }).catch((err) => {
        console.error("[check-read] indicator snapshots unavailable — chart kinds read false:", err);
        return new Map();
      })
    : new Map();

  // The group fund of each stock with a rung that reads it, its snapshot and its price now
  // (the day's close on the close pass). A fund with no price this pass isn't read.
  const fundTickers = Array.from(
    new Set(candidates.filter((c) => checked(c).some((t) => needsFund(t.predicate))).map((c) => c.thesis.ticker)),
  ).filter((t) => uniqueTickers.includes(t));
  const funds = fundTickers.length
    ? await loadGroupFunds(fundTickers, now).catch((err) => {
        console.error("[check-read] group funds unavailable — group's-fund rungs read false:", err);
        return new Map<string, { symbol: string; snapshot: GroupFundRead["snapshot"] }>();
      })
    : new Map<string, { symbol: string; snapshot: GroupFundRead["snapshot"] }>();
  const fundSymbols = Array.from(new Set([...funds.values()].map((f) => f.symbol)));
  const fundPrices = new Map<string, number>();
  if (fundSymbols.length) {
    if (session === "CLOSE") {
      const bars = await getTodaySessionBars(fundSymbols, creds, now, caller).catch(() => ({}) as Record<string, { close: number }>);
      for (const f of fundSymbols) if (bars[f]) fundPrices.set(f, bars[f].close);
    } else {
      const q = await getLiveQuotes(fundSymbols, { caller, creds, now }).catch(() => ({}) as Record<string, LiveQuoteResult>);
      for (const f of fundSymbols) {
        const c = q[f]?.quote?.c;
        if (typeof c === "number" && c > 0) fundPrices.set(f, c);
      }
    }
  }
  const fundOf = (ticker: string) => {
    const f = funds.get(ticker);
    const price = f ? fundPrices.get(f.symbol) : undefined;
    return f && price != null ? { symbol: f.symbol, snapshot: f.snapshot, price } : null;
  };

  // Wall Street's targets, the newest row within 14 days, only for tickers
  // with a rung on a Street variable. No row (none stored, too old, the
  // 06:30 pull down): the rung reads false and says so when it is read.
  const streetTickers = Array.from(
    new Set(candidates.filter((c) => checked(c).some((t) => needsStreet(t.predicate))).map((c) => c.thesis.ticker)),
  ).filter((t) => uniqueTickers.includes(t));
  const street = streetTickers.length
    ? await newestStreetRows(streetTickers, now).catch((err) => {
        console.error("[check-read] Street rows unavailable — Street variables read false:", err);
        return new Map();
      })
    : new Map();

  // Today's consolidated bar: volume for the volume and gap triggers, and on
  // the close pass the day's close itself.
  const wantsTodayBar =
    session === "CLOSE" ||
    candidates.some((c) => checked(c).some((t) => needsTodayVolume(t.predicate)));
  const todayBars = wantsTodayBar ? await getTodaySessionBars(uniqueTickers, creds, now, caller) : {};

  // Reported earnings for the whole firm in ONE call, only when some
  // thesis in this batch actually carries an earnings trigger. The
  // window is short enough that the entire market's recent reports come
  // back in ~18KB, so this is cheaper than fanning out per ticker and
  // stays cheap as the book grows. A failure returns an empty map and
  // logs — price triggers still evaluate. See ./earnings.
  const wantsEarnings = candidates.some((c) =>
    checked(c).some((t) => needsEarningsData(t.predicate)),
  );
  // The forward half (scheduled reports) only when a before-earnings
  // is armed somewhere — it triples the payload for nothing otherwise.
  const wantsUpcoming = candidates.some((c) =>
    checked(c).some((t) => needsUpcomingEarnings(t.predicate)),
  );
  const earnings: EarningsWindow = wantsEarnings
    ? await fetchEarningsWindow({
        now,
        lookbackDays: TRIGGER_EARNINGS_LOOKBACK_DAYS,
        lookaheadDays: wantsUpcoming ? EARNINGS_LOOKAHEAD_DAYS : 0,
      })
    : { reported: new Map(), upcoming: new Map() };

  // Watched SEC filings for every name carrying a filing trigger, in ONE
  // EDGAR search call (no Finnhub). A failed read names itself and those
  // triggers wait — the lookback plus the fired-filing memory means the
  // next pass loses nothing.
  const filingTickers = Array.from(
    new Set(
      candidates
        .filter((c) => checked(c).some((t) => needsFilings(t.predicate)))
        .map((c) => c.thesis.ticker),
    ),
  );
  const filingsRead: BookFilings = filingTickers.length
    ? await fetchBookFilings({ tickers: filingTickers, now })
    : { byTicker: new Map() };
  if (filingsRead.error) {
    console.error(
      `[check-read] SEC filings unavailable — filing triggers not evaluated this pass: ${filingsRead.error}`,
    );
  }

  // The Market Reviewer's high notes of the last day, for the owners of every stock carrying a trigger that watches them: a handful of rows, matched to each stock below. One query.
  const noteStocks = candidates.filter((c) => checked(c).some((t) => needsNotes(t.predicate)));
  const highNotes = noteStocks.length
    ? await prisma.sharedNote.findMany({
        where: {
          author: "MARKET_REVIEWER",
          impact: "high",
          audience: "STOCKS",
          userId: { in: Array.from(new Set(noteStocks.map((c) => c.thesis.userId))) },
          createdAt: { gte: new Date(now.getTime() - NOTE_LOOKBACK_MS) },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true, userId: true, tickers: true, body: true, createdAt: true },
      })
    : [];

  for (const { thesis } of candidates) {
    const quote = quoteByTicker.get(thesis.ticker) ?? undefined;
    const todayBar = todayBars[thesis.ticker];
    // Prior close for the day's move: the quote's, else yesterday's close
    // off the snapshot — so a missed quote at 16:20 doesn't skip a day's
    // close-basis rungs when the closing bar itself is in hand.
    const snapPrev = indicators.get(thesis.ticker)?.closes.at(-1);
    const prevForClose = quote?.prevClose ?? (typeof snapPrev === "number" ? snapPrev : undefined);
    const latestQuote =
      session === "CLOSE" && todayBar
        ? {
            price: todayBar.close,
            changePct: prevForClose ? ((todayBar.close - prevForClose) / prevForClose) * 100 : (quote?.changePct ?? 0),
            prevClose: prevForClose,
          }
        : quote
          ? { price: quote.price, changePct: quote.changePct, prevClose: quote.prevClose, stale: quote.stale }
          : undefined;

    const position = positionOf.get(thesis.id) ?? null;
    // Which report date to believe. The calendar is the source that
    // scales; the thesis's own catalyst date is the one a writer read off
    // the company. Reconciled once here so the predicate that fires and
    // the sentence that explains it can't disagree (DAV-293).
    const upcomingRead = reconcileUpcomingReport(
      earnings.upcoming.get(thesis.ticker),
      thesis.catalystDate ?? null,
    );
    const notes = highNotes.filter((n) => n.userId === thesis.userId && n.tickers.includes(thesis.ticker));
    const ctx: EvaluationContext = {
      latestQuote,
      session: session === "CLOSE" ? "CLOSE" : session ? "INTRADAY" : undefined,
      // a news note reads this: the Market Reviewer's high notes on the stock in the last day.
      notes,
      indicators: indicators.get(thesis.ticker) ?? null,
      fund: fundOf(thesis.ticker),
      street: street.get(thesis.ticker) ?? null,
      today: { open: quote?.open ?? null, volume: todayBar?.volume ?? null },
      // earnings beat / miss read this. Absent when the name
      // hasn't reported inside the lookback window, which is the
      // overwhelmingly common case — those predicates then return false.
      earnings: earnings.reported.get(thesis.ticker) ?? null,
      // before-earnings reads this — the next scheduled report, when
      // one is inside the lookahead.
      upcomingEarnings: upcomingRead.report,
      // filing reads this — the name's watched filings in the lookback.
      filings: filingsRead.byTicker.get(thesis.ticker) ?? null,
      // the move from our entry and the trail read the open position's
      // entry cost + water mark; absent (WATCHING) → they return false.
      position,
      thesis: {
        createdAt: thesis.createdAt,
        lastReviewedAt: thesis.lastReviewedAt ?? null,
        catalystDate: thesis.catalystDate ?? null,
        direction: thesis.direction,
      },
      now,
    };

    // On the close a trigger is read only with everything it reads in hand: an input that didn't load is not a false.
    const read = (t: Trigger) =>
      (!needsIndicators(t.predicate) || indicators.has(thesis.ticker)) &&
      (!needsStreet(t.predicate) || street.has(thesis.ticker)) &&
      (!needsFund(t.predicate) || ctx.fund != null) &&
      (!(needsEarningsData(t.predicate) || needsUpcomingEarnings(t.predicate)) || !earnings.error) &&
      (!needsFilings(t.predicate) || !filingsRead.error) &&
      (!readsPosition(t.predicate) || position != null) &&
      // The day's move needs yesterday's close: with no quote and no snapshot close it reads 0, not false.
      (!readsTheDaysMove(t.predicate) || prevForClose != null);

    out.set(thesis.id, { ctx, quote, todayBar, calendarDate: upcomingRead.calendarDate, inHand: read });
  }
  return out;
}
