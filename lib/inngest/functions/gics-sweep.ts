/**
 * gics-sweep: once a quarter, the GICS backfill again for every stock the
 * app knows that is still not classified (one shown in chat or discovery
 * but never researched, a new S&P 500 name). The same picks as the one-off
 * backfill (lib/universe/backfill-gics.ts), saved as the agent's; the
 * owner's are never touched, and a stock already classified is left to the
 * research agent's save. Expert review 1.14-8.
 *
 * gics-classify-one: the same pick for one stock the moment the app first
 * saves its company name (`getStockInfo`), so a new stock is almost never
 * empty.
 */
import { inngest } from "@/lib/inngest/client";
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
      const g = await gatherTickers({ sp500: false, only: [T], emptyOnly: true });
      if (g.tickers.length === 0) return { written: 0 };
      const rows = await pickAll(await gatherHints(g), { secondModel: null });
      for (const r of rows.filter((x) => x.flags.length)) logger.info(`[gics-classify-one] ${r.ticker} ${r.code ?? "-"}: ${r.flags.join("; ")}`);
      return writePicks(rows.filter((r) => r.code));
    });
  },
);
