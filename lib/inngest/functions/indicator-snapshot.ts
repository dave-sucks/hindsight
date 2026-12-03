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
 * Then the Wall Street targets and EPS consensus for the same stocks
 * (lib/market-data/street-consensus-store.ts), one StreetConsensus row each.
 */

import { inngest } from "@/lib/inngest/client";
import { prisma } from "@/lib/prisma";
import { getDailyBars } from "@/lib/alpaca";
import { CHART_SESSIONS } from "@/lib/market-data/benchmark-bars";
import { computeAndStoreSnapshot } from "@/lib/market-data/ensure-snapshots";
import { pullStreetMany } from "@/lib/market-data/street-consensus-store";
import { MARKET_FUNDS } from "@/lib/market-data/market-numbers";
import { RECENTLY_SOLD_WINDOW_DAYS } from "@/lib/agent/sold-review";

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
    const tickers = await step.run("book-tickers", async () => {
      const rows = await prisma.thesis.findMany({
        where: {
          OR: [
            {
              status: { in: ["HOLDING", "WATCHING", "PROMOTED"] },
              // A paused analyst's held stocks too: their sales are still checked.
              OR: [{ researchRun: { agentConfig: { enabled: true } } }, { status: "HOLDING" }],
            },
            // A stock sold in the last two weeks: its look back reads what it has done since the sale (expert review 3.5-7).
            { status: "RETIRED", retiredReason: "SOLD", closedAt: { gte: new Date(Date.now() - RECENTLY_SOLD_WINDOW_DAYS * 86_400_000) } },
          ],
        },
        select: { ticker: true },
        distinct: ["ticker"],
      });
      // SPY and the sector funds ride along: the market numbers read their snapshots (lib/market-data/market-numbers.ts).
      return Array.from(new Set([...MARKET_FUNDS, ...rows.map((r) => r.ticker.toUpperCase())])).sort();
    });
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

    // Wall Street targets and EPS consensus for the same stocks, half a second
    // apart; a stock whose pull fails keeps yesterday's row.
    const book = tickers.filter((t) => !MARKET_FUNDS.includes(t));
    let street = 0;
    const streetMissed: string[] = [];
    for (let i = 0; i < book.length; i += CHUNK) {
      const result = await step.run(`street-${i / CHUNK}`, () => pullStreetMany(book.slice(i, i + CHUNK)));
      street += result.written;
      streetMissed.push(...result.missed);
    }

    console.log(
      `[indicator-snapshot] wrote ${written}/${tickers.length}` +
        (skipped.length ? `; skipped ${skipped.join(", ")}` : "") +
        `; street ${street}/${book.length}` +
        (streetMissed.length ? `; street missed ${streetMissed.join(", ")}` : ""),
    );
    return { written, skipped, street, streetMissed };
  },
);
