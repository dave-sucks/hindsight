/**
 * Live trigger matching for buildRunInput.
 *
 * Walks every ACTIVE + WATCHING thesis owned by the analyst, batch-fetches
 * latest quotes for the union of tickers, and runs each thesis's
 * price-side predicates through evaluateTrigger. Returns matches the
 * agent should see at run start — independent of the 15-min trigger
 * cron's delivery latency.
 *
 * Why this exists separately from trigger-evaluator.ts: the cron path
 * fires async events that spawn tactical runs. This path is synchronous
 * and just produces a "current state" snapshot for the daily-run prompt.
 * Same evaluator function (`evaluateTrigger`) — different consumer.
 *
 * Earnings predicates are NOT evaluated here — they read the calendar,
 * which this path doesn't fetch, and their fires already arrive via
 * triggersFiredSinceLastRun. The chart kinds read the daily indicator
 * snapshot, loaded once for the batch (DAV-247).
 */
import { prisma } from "@/lib/prisma";
import type { AlpacaCredentials } from "@/lib/alpaca";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import {
  loadLevelSources,
  resolveThesisLadder,
} from "@/lib/agent/triggers/load-levels";
import { evaluateTrigger, type GroupFundRead } from "@/lib/agent/triggers/evaluate";
import { loadGroupFunds } from "@/lib/market-data/group-funds";
import { isMarketOpen } from "@/lib/market-hours";
import { conditionSentence } from "@/lib/agent/triggers/condition";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import { newestStreetRows } from "@/lib/market-data/street-consensus-store";
import { readsTheTape, shapeOf } from "@/lib/agent/triggers/condition";
import type { Trigger } from "@/lib/agent/triggers/types";
import type { When } from "@/lib/agent/triggers/condition";

/** Evaluable against a fresh quote and the daily snapshot alone: no earnings calendar, no filings, no schedule. */
function isPriceOrTimePredicate(p: When): boolean {
  const w = shapeOf(p);
  return w != null && readsTheTape(w);
}

export interface LiveMatch {
  thesisId: string;
  ticker: string;
  triggerId: string;
  action: string;
  predicateSummary: string;
  rationale: string;
  matchDetail: string;
}

export async function evaluateLiveTriggerMatches({
  analystId,
  alpacaCreds,
}: {
  analystId: string;
  alpacaCreds?: AlpacaCredentials;
}): Promise<LiveMatch[]> {
  // Every active+watching thesis. No `triggers: { not: [] }` filter —
  // since the cascade landed, a thesis with an empty own-array can still
  // carry analyst / account / default rungs, and filtering on the stored
  // column would hide exactly the holdings protected only by inherited
  // minimums.
  const theses = await prisma.thesis.findMany({
    where: {
      researchRun: { agentConfigId: analystId },
      status: { in: ["HOLDING", "WATCHING"] },
    },
    select: {
      id: true,
      ticker: true,
      status: true,
      direction: true,
      triggers: true,
      // Cascade inputs — matching-now must evaluate the RESOLVED ladder,
      // or the daily run never sees an inherited rung sitting live.
      triggerState: true,
      createdAt: true,
      lastReviewedAt: true,
      catalystDate: true,
    },
  });

  if (theses.length === 0) return [];

  // Anchor held-row time questions to the paired open position's openedAt for
  // ACTIVE (held) theses. One query over this analyst's OPEN positions on
  // the relevant tickers; WATCHING rows keep their createdAt clock.
  const activeTickers = Array.from(
    new Set(
      theses
        .filter(
          (t: { status: string }) =>
            t.status === "HOLDING",
        )
        .map((t: { ticker: string }) => t.ticker),
    ),
  );
  const positionInfoByTicker = new Map<
    string,
    { openedAt: Date; avgCost: number | null; peakPrice: number | null }
  >();
  if (activeTickers.length > 0) {
    const openPositions = await prisma.position.findMany({
      where: {
        analystId,
        symbol: { in: activeTickers },
        status: "OPEN",
      },
      select: {
        symbol: true,
        openedAt: true,
        avgCost: true,
        peakPrice: true,
      },
      orderBy: { openedAt: "desc" },
    });
    for (const p of openPositions) {
      if (!positionInfoByTicker.has(p.symbol)) {
        positionInfoByTicker.set(p.symbol, {
          openedAt: p.openedAt,
          avgCost: p.avgCost,
          peakPrice: p.peakPrice,
        });
      }
    }
  }

  // The live price, from the one place it comes from (lib/market-data/
  // live-quote): the tape in the session, the last close outside it. The
  // latest trade this replaced matched the 08:00 run's triggers against
  // pre-market prints. A stock with no price matches no price trigger.
  const tickers: string[] = Array.from(
    new Set(theses.map((t: { ticker: string }) => t.ticker)),
  );
  const prices: Record<string, number> = {};
  for (const [ticker, { quote }] of Object.entries(
    await getLiveQuotes(tickers, { caller: "other", creds: alpacaCreds }),
  )) {
    if (quote) prices[ticker] = quote.c;
  }

  const matches: LiveMatch[] = [];
  const now = new Date();
  // Chart kinds read yesterday's snapshot. Fail-open: no snapshot → those
  // kinds read false, the rest still evaluate.
  const indicators = await loadIndicatorSnapshots(tickers).catch(() => new Map());
  // Wall Street's targets, the newest row within 14 days: a rung on a Street variable reads it; none → false.
  const street = await newestStreetRows(tickers, now).catch(() => new Map());
  // Each stock's group fund and its price, outside the session its last close: a group's-fund rung reads it; none → false.
  const funds = await loadGroupFunds(tickers, now).catch(() => new Map<string, { symbol: string; snapshot: GroupFundRead["snapshot"] }>());
  const fundSymbols = Array.from(new Set([...funds.values()].map((f) => f.symbol)));
  const fundPrices: Record<string, number> = {};
  if (fundSymbols.length) {
    for (const [s, { quote }] of Object.entries(await getLiveQuotes(fundSymbols, { caller: "other", creds: alpacaCreds }).catch(() => ({})))) {
      if (quote) fundPrices[s] = quote.c;
    }
  }

  // ANALYST + ACCOUNT levels once for the batch — this function is
  // already scoped to a single analyst.
  const levelSources = (await loadLevelSources([analystId])).get(analystId);

  for (const thesis of theses) {
    // Each trigger read as saved: its own timing, as in the five-minute check.
    const triggers = resolveThesisLadder(thesis, levelSources, `thesis=${thesis.id}`) as Trigger[];

    const price = prices[thesis.ticker];
    // changePct from a single quote isn't available without a prior
    // close — we synthesize it as 0 for the evaluator's price-quote
    // shape. The move-from-a-close predicate uses recentPrices instead,
    // which we don't load here; move-from-a-close matches require the
    // full cron path with recent-prices data.
    const latestQuote =
      price != null ? { price, changePct: 0 } : undefined;

    for (const trigger of triggers) {
      if (!isPriceOrTimePredicate(trigger.predicate)) continue;

      const posInfo =
        thesis.status === "HOLDING"
          ? positionInfoByTicker.get(thesis.ticker) ?? null
          : null;
      const fires = evaluateTrigger(trigger.predicate, {
        latestQuote,
        // A close-basis level isn't true mid-session — it waits for the close.
        session: isMarketOpen(now) ? "INTRADAY" : undefined,
        indicators: indicators.get(thesis.ticker) ?? null,
        fund: (() => {
          const f = funds.get(thesis.ticker);
          return f && fundPrices[f.symbol] != null ? { symbol: f.symbol, snapshot: f.snapshot, price: fundPrices[f.symbol] } : null;
        })(),
        street: street.get(thesis.ticker) ?? null,
        // the move from our entry and the trail read entry cost + water
        // mark from the open position; WATCHING rows get null → false.
        position: posInfo
          ? {
              avgCost: posInfo.avgCost,
              peakPrice: posInfo.peakPrice,
              openedAt: posInfo.openedAt,
            }
          : null,
        thesis: {
          createdAt: thesis.createdAt,
          lastReviewedAt: thesis.lastReviewedAt ?? null,
          catalystDate: thesis.catalystDate ?? null,
          direction: thesis.direction,
        },
        now,
      });

      if (fires) {
        const matchDetail =
          latestQuote != null
            ? `current price $${latestQuote.price.toFixed(2)}`
            : "(time-based)";
        matches.push({
          thesisId: thesis.id,
          ticker: thesis.ticker,
          triggerId: trigger.id,
          action: trigger.action,
          predicateSummary: conditionSentence(trigger.predicate),
          rationale: trigger.rationale,
          matchDetail,
        });
      }
    }
  }

  return matches;
}
