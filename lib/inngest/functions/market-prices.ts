/**
 * market-prices — 5:30 PM ET every weekday: the whole market's stock list and
 * daily prices, for the evening screen table (review 5.9-1).
 *
 * 1. The list: every US common stock on Nasdaq's screener at or above the
 *    lowest market-cap floor among the enabled analysts (none if any has none),
 *    written over yesterday's (lib/market-data/stock-list.ts).
 * 2. What to fill: those stocks, SPY and the sector funds, and every stock on
 *    the book (a held stock below every floor still has its prices).
 * 3. Splits in the last 30 days: a split stock whose stored closes no longer
 *    match Alpaca's adjusted ones gets its whole year fetched again.
 * 4. 200 symbols a step: a stock with nothing stored gets about 13 months, the
 *    rest everything since their last stored day (lib/market-data/market-prices.ts).
 *    The first run fills the year; a missed night heals the next.
 * 5. Days older than the window go.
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
  storedMatches,
} from "@/lib/market-data/market-prices";

/** Symbols per step: a year for 200 is about 55,000 bars, six pages. */
const BATCH = 200;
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
    const today = await step.run("today", () => nyDate());

    const list = await step.run("stock-list", async () => {
      const analysts = await prisma.agentConfig.findMany({ where: { enabled: true }, select: { marketCapMin: true } });
      const floor = marketCapFloor(analysts.map((a) => a.marketCapMin));
      const listed = parseListings(await fetchNasdaqListings());
      const kept = inUniverse(listed, floor);
      await saveListings(kept, today);
      return { floor, listed: listed.length, symbols: kept.map((l) => l.symbol) };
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

    console.log(
      `[market-prices] ${today}: list ${list.symbols.length}/${list.listed} (floor ${list.floor ?? "none"}); ` +
        `filled ${symbols.length} symbols, ${written} rows, ${filledFull} whole years, ${refetch.length} refetched after a split` +
        (missing.length ? `; no bars for ${missing.length} (${missing.slice(0, 20).join(", ")}${missing.length > 20 ? ", …" : ""})` : "") +
        `; pruned ${pruned}`,
    );
    return { today, listed: list.symbols.length, symbols: symbols.length, written, filledFull, refetched: refetch, missing: missing.length, pruned };
  },
);
