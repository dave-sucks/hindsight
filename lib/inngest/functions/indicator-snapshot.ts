/**
 * indicator-snapshot — 6:30 AM ET every weekday: compute the chart for every
 * ticker on the book and store the numbers a trigger reads. DAV-247.
 *
 * "On the book" = every HOLDING / WATCHING / PROMOTED thesis under an
 * enabled analyst, and every HOLDING one under a paused analyst (its sales
 * are still checked) — the set the trigger evaluator walks — plus a stock
 * sold in the last two weeks (its look back reads the closes since), SPY,
 * which the regime reading uses (DAV-251), and the 11 sector funds, whose
 * 50-day the market numbers' breadth line reads (expert review 2.3). One year of
 * completed SIP daily bars per ticker (lib/alpaca.ts getDailyBars), SPY
 * once, lib/market-data/price-structure.ts for the arithmetic, one
 * TickerIndicators row per (ticker, session).
 *
 * Also listens for `app/indicators.refresh` so a fresh deploy (or a person)
 * can fill the table without waiting for the morning.
 *
 * Fail-open per ticker: a name whose bars don't come back is skipped and
 * named in the log line; the rest are written.
 *
 * Then Wall Street's targets and ratings for the 30 of the book's stocks
 * pulled longest ago (lib/market-data/street-consensus-store.ts).
 */

import { inngest } from "@/lib/inngest/client";
import { getDailyBars } from "@/lib/alpaca";
import { CHART_SESSIONS } from "@/lib/market-data/benchmark-bars";
import { computeAndStoreSnapshot } from "@/lib/market-data/ensure-snapshots";
import { pullStreetMany, streetDue } from "@/lib/market-data/street-consensus-store";
import { MARKET_FUNDS } from "@/lib/market-data/market-numbers";
import { bookTickers } from "@/lib/market-data/book-tickers";

/** Tickers per step — bounds one step's wall time (≈10 Alpaca pulls). */
const CHUNK = 10;

export const indicatorSnapshot = inngest.createFunction(
  {
    id: "indicator-snapshot",
    name: "Indicator Snapshot (daily chart numbers for triggers)",
    retries: 1,
    concurrency: { limit: 1 },
  },
  [{ cron: "TZ=America/New_York 30 6 * * 1-5" }, { event: "app/indicators.refresh" }],
  async ({ step }) => {
    const tickers = await step.run("book-tickers", async () =>
      // SPY and the sector funds ride along: the market numbers read their snapshots (lib/market-data/market-numbers.ts).
      Array.from(new Set([...MARKET_FUNDS, ...(await bookTickers())])).sort(),
    );
    if (tickers.length === 0) return { written: 0, skipped: [] as string[] };

    const spy = await step.run("spy-bars", async () => (await getDailyBars("SPY", CHART_SESSIONS)).bars);

    let written = 0;
    const skipped: string[] = [];
    for (let i = 0; i < tickers.length; i += CHUNK) {
      const chunk = tickers.slice(i, i + CHUNK);
      const result = await step.run(`chunk-${i / CHUNK}`, async () => {
        let ok = 0;
        const missed: string[] = [];
        for (const ticker of chunk) {
          try {
            const snapshot = await computeAndStoreSnapshot(ticker, spy);
            if (!snapshot) {
              missed.push(`${ticker}(too few bars)`);
              continue;
            }
            ok++;
          } catch (err) {
            missed.push(`${ticker}(${err instanceof Error ? err.message.slice(0, 60) : "error"})`);
          }
        }
        return { ok, missed };
      });
      written += result.ok;
      skipped.push(...result.missed);
    }

    // Wall Street's targets and ratings; a stock whose pull fails keeps its last row.
    const due = await step.run("street-due", () =>
      streetDue(tickers.filter((t) => !MARKET_FUNDS.includes(t))).catch((err) => {
        console.warn(`[indicator-snapshot] no targets pulled: ${err instanceof Error ? err.message : err}`);
        return [] as string[];
      }),
    );
    let street = 0;
    const streetMissed: string[] = [];
    for (let i = 0; i < due.length; i += CHUNK) {
      const result = await step.run(`street-${i / CHUNK}`, () => pullStreetMany(due.slice(i, i + CHUNK)));
      street += result.written;
      streetMissed.push(...result.missed);
    }

    console.log(
      `[indicator-snapshot] wrote ${written}/${tickers.length}` +
        (skipped.length ? `; skipped ${skipped.join(", ")}` : "") +
        `; street ${street}/${due.length}` +
        (streetMissed.length ? `; street missed ${streetMissed.join(", ")}` : ""),
    );
    return { written, skipped, street, streetMissed };
  },
);
