/**
 * gics-sweep: once a quarter, the GICS backfill again for every stock the
 * app knows that is still not classified (one shown in chat or discovery
 * but never researched, a new S&P 500 name). The same picks as the one-off
 * backfill (lib/universe/backfill-gics.ts), saved as the agent's; the
 * owner's are never touched, and a stock already classified is left to the
 * research agent's save. Expert review 1.14-8.
 *
 * gics-classify-one: the same pick for one stock the moment the app first
 * saves its company name (`getStockInfo` sends `app/stock.classify`), so a
 * new stock is almost never empty. Never on the request path: the page,
 * chat or discovery that touched the ticker only sends the event. One run
 * per ticker a day (the event's key), two at a time, at most
 * CLASSIFY_PER_DAY a day (logged when hit), and saved only when the pick is
 * sure: no hint disagrees and the model doesn't say unsure. Anything else
 * stays empty for the quarterly sweep. One pick is one gpt-5.4 call, about
 * 3,200 tokens in and 30 out, ~$0.009 (SMMT, Dec 5), so the ceiling caps it
 * near $1.30 a day.
 */
import { inngest } from "@/lib/inngest/client";
import { prisma } from "@/lib/prisma";
import { gatherTickers, gatherHints, pickAll, writePicks } from "@/lib/universe/backfill-gics";

/** Stocks a step classifies: the hints are throttled to Finnhub's rate limit, so a step stays well inside the function timeout. */
const STEP_SIZE = 40;

export const gicsSweep = inngest.createFunction(
  { id: "gics-sweep", name: "GICS sweep (stocks still not classified)", retries: 1 },
  // 7:00 AM ET on the first day of January, April, July and October.
  { cron: "TZ=America/New_York 0 7 1 1,4,7,10 *" },
  async ({ step, logger }) => {
    const tickers = await step.run("stocks still empty", async () => {
      const g = await gatherTickers({ sp500: true, emptyOnly: true });
      return g.tickers;
    });
    let written = 0;
    for (let i = 0; i < tickers.length; i += STEP_SIZE) {
      const chunk = tickers.slice(i, i + STEP_SIZE);
      written += await step.run(`classify ${i + 1}-${i + chunk.length}`, async () => {
        const g = await gatherTickers({ sp500: true, only: chunk, emptyOnly: true });
        const rows = await pickAll(await gatherHints(g));
        for (const r of rows.filter((x) => x.flags.length)) logger.info(`[gics-sweep] ${r.ticker} ${r.code ?? "-"}: ${r.flags.join("; ")}`);
        return (await writePicks(rows.filter((r) => r.code))).written;
      });
    }
    logger.info(`[gics-sweep] ${tickers.length} still empty, ${written} classified`);
    return { empty: tickers.length, written };
  },
);

/** The most first-sight picks in 24 hours; past it a stock waits for the quarterly sweep. */
export const CLASSIFY_PER_DAY = 150;

export const gicsClassifyOne = inngest.createFunction(
  {
    id: "gics-classify-one",
    name: "GICS: classify a stock the app sees for the first time",
    retries: 1,
    concurrency: { limit: 2 },
    idempotency: "event.data.ticker",
  },
  { event: "app/stock.classify" },
  async ({ event, step, logger }) => {
    const T = String(event.data?.ticker ?? "").toUpperCase();
    if (!T) return { written: 0 };
    return step.run("classify", async () => {
      // The ceiling counts the agent's saves in the last 24 hours: these picks,
      // and the few the Writer's saves and name refreshes add, which only make it stricter.
      const recent = await prisma.stockInfo.count({ where: { gicsSetBy: "AGENT", updatedAt: { gte: new Date(Date.now() - 86_400_000) } } });
      if (recent >= CLASSIFY_PER_DAY) {
        logger.warn(`[gics-classify-one] daily ceiling hit (${recent} agent picks in 24h, ceiling ${CLASSIFY_PER_DAY}): ${T} left for the quarterly sweep`);
        return { written: 0, ceiling: true };
      }
      const g = await gatherTickers({ sp500: false, only: [T], emptyOnly: true });
      if (g.tickers.length === 0) return { written: 0 };
      const rows = await pickAll(await gatherHints(g), { secondModel: null });
      // Saved only when sure; a flagged pick is logged and left empty for the sweep.
      for (const r of rows.filter((x) => x.flags.length)) logger.info(`[gics-classify-one] ${r.ticker} ${r.code ?? "-"} not saved: ${r.flags.join("; ")}`);
      return writePicks(rows.filter((r) => r.code && r.flags.length === 0));
    });
  },
);
