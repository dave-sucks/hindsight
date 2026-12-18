/**
 * market-prices — 5:30 PM ET every weekday: the whole market's stock list,
 * daily prices and reports, and the evening screen table built from them
 * (review 5.9-1).
 *
 * 1. The list: every US common stock on Nasdaq's screener at or above the
 *    lowest market-cap floor among the enabled analysts (none if any has none),
 *    written over yesterday's (lib/market-data/stock-list.ts). When Nasdaq
 *    doesn't answer, the night fills the stored list as it stands and says so
 *    in its log line.
 * 2. What to fill: those stocks, SPY and the sector funds, and every stock on
 *    the book (a held stock below every floor still has its prices).
 * 3. Splits in the last 30 days: a split stock whose stored closes no longer
 *    match Alpaca's adjusted ones gets its whole year fetched again.
 * 4. 200 symbols a step: a stock with nothing stored gets about 13 months, the
 *    rest everything since their last stored day (lib/market-data/market-prices.ts).
 *    The first run fills the year; a missed night heals the next.
 * 5. Days older than the window go.
 * 6. Every company's reports, past and coming, from Finnhub's calendar
 *    (lib/market-data/report-results.ts).
 * 7. Every company's reported figures from the SEC's XBRL frames: twelve
 *    quarters and three years, one step a frame, each written over its stored
 *    rows (lib/market-data/sec-frames.ts). Read every evening because 10-Qs
 *    land all through the quarter, most within days of the report, and an
 *    evening's read is about 230 calls (about 75 MB, a minute and a half at
 *    the SEC's 10 a second). A frame the SEC doesn't answer keeps its rows.
 * 8. The evening screen table: one row per stock for tonight's close, written
 *    over last evening's, with its growth and margins from those figures, then
 *    the strength ranks across it (lib/market-data/screen-table.ts). No
 *    trigger reads it yet.
 *
 * Alpaca's daily bars, consolidated tape, split-adjusted; no live quote and no
 * Data Cache. Calls go through the quote budget as "other", so the trigger
 * check keeps its share. Also listens for `app/market-prices.refresh`.
 */

import { inngest } from "@/lib/inngest/client";
import { prisma } from "@/lib/prisma";
import { getDailyBarsMany, getSplits } from "@/lib/alpaca";
import { fetchNasdaqListings, inUniverse, marketCapFloor, parseListings } from "@/lib/market-data/stock-list";
import { MARKET_FUNDS } from "@/lib/market-data/market-numbers";
import { bookTickers } from "@/lib/market-data/book-tickers";
import {
  daysBefore,
  HISTORY_DAYS,
  lastStoredDates,
  nyDate,
  planFill,
  pruneOldDays,
  saveBars,
  saveListings,
  storedCloses,
  storedListings,
  storedMatches,
} from "@/lib/market-data/market-prices";
import {
  newestStoredReport,
  pruneOldReports,
  readFrom,
  readWindow,
  REPORTS_AHEAD_DAYS,
  saveWindow,
  windows,
} from "@/lib/market-data/report-results";
import { finishScreenTable, storedBars, writeScreenRows } from "@/lib/market-data/screen-table";
import { framesFor } from "@/lib/market-data/company-figures";
import { pruneOldFrames, refreshFrame, tickersByCik } from "@/lib/market-data/sec-frames";

/** Symbols per step: a year for 200 is about 55,000 bars, six pages. */
const BATCH = 200;
/** Stocks per screen-table step: a year each read from the table and charted twice. */
const SCREEN_BATCH = 400;
/** How far back a split is looked for. */
const SPLIT_LOOKBACK_DAYS = 30;

export const marketPrices = inngest.createFunction(
  {
    id: "market-prices",
    name: "Market Prices (the whole market's list and daily prices)",
    retries: 2,
    concurrency: { limit: 1 },
  },
  [{ cron: "TZ=America/New_York 30 17 * * 1-5" }, { event: "app/market-prices.refresh" }],
  async ({ step }) => {
    const { today, startedAt } = await step.run("today", () => ({ today: nyDate(), startedAt: new Date().toISOString() }));

    const list = await step.run("stock-list", async () => {
      const analysts = await prisma.agentConfig.findMany({ where: { enabled: true }, select: { marketCapMin: true } });
      const floor = marketCapFloor(analysts.map((a) => a.marketCapMin));
      let rows: unknown[] | null = null;
      let nasdaqError = "";
      try {
        rows = await fetchNasdaqListings();
      } catch (err) {
        nasdaqError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
        console.warn(`[market-prices] nasdaq screener failed, filling the stored list: ${nasdaqError}`);
      }
      if (rows) {
        const listed = parseListings(rows);
        const kept = inUniverse(listed, floor);
        await saveListings(kept, today);
        return { floor, listed: listed.length, symbols: kept.map((l) => l.symbol), usedStored: null as string | null, nasdaqError };
      }
      // Nasdaq didn't answer: tonight fills last night's list, which changes slowly, and the prices, reports and screen table still land.
      const stored = await storedListings();
      if (!stored.seenOn) throw new Error(`nasdaq screener failed and no stored list: ${nasdaqError}`);
      const kept = inUniverse(stored.listings, floor);
      return { floor, listed: stored.listings.length, symbols: kept.map((l) => l.symbol), usedStored: stored.seenOn, nasdaqError };
    });

    const symbols = await step.run("what-to-fill", async () =>
      Array.from(new Set([...list.symbols, ...MARKET_FUNDS, ...(await bookTickers())])).sort(),
    );

    const refetch = await step.run("splits", async () => {
      const splits = await getSplits(daysBefore(today, SPLIT_LOOKBACK_DAYS), today, { caller: "other" });
      const wanted = new Set(symbols);
      const split = Object.keys(splits).filter((s) => wanted.has(s));
      if (split.length === 0) return [] as string[];
      const from = daysBefore(today, SPLIT_LOOKBACK_DAYS + 10);
      const out: string[] = [];
      for (let i = 0; i < split.length; i += BATCH) {
        const chunk = split.slice(i, i + BATCH);
        const [fresh, stored] = await Promise.all([getDailyBarsMany(chunk, from, { caller: "other" }), storedCloses(chunk, from)]);
        for (const s of chunk) if (!storedMatches(stored.get(s) ?? [], fresh[s] ?? [])) out.push(s);
      }
      return out;
    });
    const refetchSet = new Set(refetch);

    let written = 0;
    let filledFull = 0;
    const missing: string[] = [];
    for (let i = 0; i < symbols.length; i += BATCH) {
      const batch = symbols.slice(i, i + BATCH);
      const r = await step.run(`prices-${i / BATCH}`, async () => {
        const plan = planFill(batch, await lastStoredDates(batch), refetchSet, today);
        let rows = 0;
        const got = new Set<string>();
        if (plan.full.length > 0) {
          const bars = await getDailyBarsMany(plan.full, daysBefore(today, HISTORY_DAYS), { caller: "other" });
          rows += await saveBars(bars, plan.full);
          for (const s of Object.keys(bars)) if (bars[s].length > 0) got.add(s);
        }
        if (plan.catchUp.length > 0 && plan.catchUpFrom) {
          const bars = await getDailyBarsMany(plan.catchUp, plan.catchUpFrom, { caller: "other" });
          rows += await saveBars(bars);
          for (const s of Object.keys(bars)) if (bars[s].length > 0) got.add(s);
        }
        return { rows, full: plan.full.filter((s) => got.has(s)).length, missing: plan.full.filter((s) => !got.has(s)) };
      });
      written += r.rows;
      filledFull += r.full;
      missing.push(...r.missing);
    }

    const pruned = await step.run("prune", () => pruneOldDays(today));

    const reports = await step.run("reports", async () => {
      const from = readFrom(today, await newestStoredReport(today));
      let saved = 0;
      const failed: string[] = [];
      for (const [a, b] of windows(from, daysBefore(today, -REPORTS_AHEAD_DAYS))) {
        const rows = await readWindow(a, b);
        if (rows == null) failed.push(`${a}..${b}`);
        else saved += await saveWindow(a, b, rows);
      }
      return { from, saved, failed, pruned: await pruneOldReports(today) };
    });

    const { quarters, years } = framesFor(today);
    const figures: { frame: string; rows: number | null; error?: string }[] = [];
    for (const frame of [...quarters, ...years]) {
      figures.push(
        await step.run(`sec-figures-${frame}`, async () => {
          try {
            const byCik = await tickersByCik(symbols);
            if (!byCik) return { frame, rows: null, error: "SEC company list unavailable" };
            return { frame, rows: await refreshFrame(frame, byCik) };
          } catch (err) {
            return { frame, rows: null, error: err instanceof Error ? err.message : String(err) };
          }
        }),
      );
    }
    const framesPruned = await step.run("sec-figures-prune", () => pruneOldFrames(today));
    const figuresFailed = figures.filter((f) => f.rows == null);

    let screened = 0;
    const short: string[] = [];
    for (let i = 0; i < symbols.length; i += SCREEN_BATCH) {
      const r = await step.run(`screen-${i / SCREEN_BATCH}`, async () => {
        const spy = (await storedBars(["SPY"])).get("SPY") ?? [];
        return writeScreenRows(symbols.slice(i, i + SCREEN_BATCH), spy, today);
      });
      screened += r.written;
      short.push(...r.short);
    }
    const table = await step.run("screen-finish", () => finishScreenTable(new Date(startedAt)));

    console.log(
      `[market-prices] ${today}: list ${list.symbols.length}/${list.listed} (floor ${list.floor ?? "none"})` +
        (list.usedStored ? ` from the stored list of ${list.usedStored}, Nasdaq failed (${list.nasdaqError})` : "") +
        `; ` +
        `filled ${symbols.length} symbols, ${written} rows, ${filledFull} whole years, ${refetch.length} refetched after a split` +
        (missing.length ? `; no bars for ${missing.length} (${missing.slice(0, 20).join(", ")}${missing.length > 20 ? ", …" : ""})` : "") +
        `; pruned ${pruned}` +
        `; reports ${reports.saved} from ${reports.from}` +
        (reports.failed.length ? ` (failed ${reports.failed.join(", ")})` : "") +
        `; SEC figures ${figures.length - figuresFailed.length}/${figures.length} frames, ${framesPruned} old rows pruned` +
        (figuresFailed.length ? ` (kept stored rows for ${figuresFailed.map((f) => `${f.frame}: ${f.error}`).join("; ")})` : "") +
        `; screen table ${screened} rows, ${table.ranked} ranked, ${table.dropped} dropped, ${short.length} too short`,
    );
    return {
      today,
      listed: list.symbols.length,
      listFrom: list.usedStored ?? "nasdaq",
      symbols: symbols.length,
      written,
      filledFull,
      refetched: refetch,
      missing: missing.length,
      pruned,
      reports,
      figures,
      screened,
      ranked: table.ranked,
    };
  },
);
