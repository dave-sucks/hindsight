/**
 * gics-sweep: once a quarter, the GICS backfill again for every stock the
 * app knows that is still not classified (one shown in chat or discovery
 * but never researched, a new S&P 500 name, one first sight left empty).
 * The same picks as the one-off backfill (lib/universe/backfill-gics.ts):
 * an S&P 500 member's official sub-industry from the index's published
 * table (the model's pick only a logged check), any other stock's from two
 * models, saved as the agent's only when sure (`isSurePick`: the table's,
 * or both models agree, the model doesn't say unsure and no hint
 * disagrees); a flagged pick is logged and left empty for the Writer's save
 * or the owner. The
 * owner's are never touched, and a stock already classified is left to the
 * research agent's save. Expert review 1.14-8.
 *
 * gics-classify-one: the same pick for one stock the moment the app first
 * saves its company name (the S&P 500 table's when it is a member), so a
 * new stock is almost never empty. Never on
 * the request path: `getStockInfo` only sends `app/stock.classify`, with the
 * event id `stock-classify-<TICKER>`, so Inngest drops a second touch of the
 * same ticker within 24 hours. Two at a time, at most CLASSIFY_PER_DAY runs
 * in 24 hours (Inngest's rate limit: a run past it is skipped, shown as rate
 * limited in Inngest, and the stock waits for the sweep), and saved only
 * when sure. One pick is one gpt-5.4 call, about 3,200 tokens in and 30 out,
 * ~$0.009 (SMMT, Dec 5), so the ceiling caps it near $1.30 a day.
 */
import { inngest } from "@/lib/inngest/client";
import { gatherTickers, gatherHints, isSurePick, pickAll, writePicks } from "@/lib/universe/backfill-gics";

/** Stocks a step classifies: the hints are paced under Finnhub's rate limit (about a minute for 40), so a step stays well inside the function timeout. */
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
        if (!g.sp500Table) logger.warn(`[gics-sweep] S&P 500 table not read, its members fall back to the model: ${g.sp500Problem}`);
        const rows = await pickAll(await gatherHints(g));
        for (const r of rows.filter((x) => !isSurePick(x))) logger.info(`[gics-sweep] ${r.ticker} ${r.code ?? "-"} not saved: ${r.flags.join("; ")}`);
        for (const r of rows.filter((x) => x.modelDisagrees)) logger.info(`[gics-sweep] ${r.ticker} table ${r.code}, model ${r.modelDisagrees}: the table's saved`);
        return (await writePicks(rows.filter(isSurePick))).written;
      });
    }
    logger.info(`[gics-sweep] ${tickers.length} still empty, ${written} classified`);
    return { empty: tickers.length, written };
  },
);

/** The most first-sight runs in 24 hours (one model call each); past it a stock waits for the quarterly sweep. */
export const CLASSIFY_PER_DAY = 150;

export const gicsClassifyOne = inngest.createFunction(
  {
    id: "gics-classify-one",
    name: "GICS: classify a stock the app sees for the first time",
    retries: 1,
    concurrency: { limit: 2 },
    rateLimit: { limit: CLASSIFY_PER_DAY, period: "24h" },
  },
  { event: "app/stock.classify" },
  async ({ event, step, logger }) => {
    const T = String(event.data?.ticker ?? "").toUpperCase();
    if (!T) return { written: 0 };
    return step.run("classify", async () => {
      const g = await gatherTickers({ sp500: false, only: [T], emptyOnly: true });
      if (g.tickers.length === 0) return { written: 0 };
      if (!g.sp500Table) logger.warn(`[gics-classify-one] S&P 500 table not read, ${T} falls back to the model: ${g.sp500Problem}`);
      const rows = await pickAll(await gatherHints(g), { secondModel: null });
      for (const r of rows.filter((x) => x.modelDisagrees)) logger.info(`[gics-classify-one] ${r.ticker} table ${r.code}, model ${r.modelDisagrees}: the table's saved`);
      // Saved only when sure; a flagged pick is logged and left empty for the sweep.
      for (const r of rows.filter((x) => !isSurePick(x))) logger.info(`[gics-classify-one] ${r.ticker} ${r.code ?? "-"} not saved: ${r.flags.join("; ")}`);
      return writePicks(rows.filter(isSurePick));
    });
  },
);
