// ── Trigger Evaluator ─────────────────────────────────────────────────────
// One cron, one consumer (the pure `evaluateTrigger` function in
// lib/agent/triggers/evaluate.ts): every 5 min during US market hours it
// walks every HOLDING/WATCHING thesis, prices the whole book in one Alpaca
// call (lib/market-data/live-quote; Finnhub is the fallback) and
// evaluates the ladder. Since 2026-09-02 it also pulls the firm-wide
// earnings calendar (one call for the whole batch) and evaluates
// earnings beat / miss off reported EPS vs estimate. See
// lib/agent/triggers/earnings.ts and docs/plans/EARNINGS_AND_MOVERS.md.
// (A second, signal-driven path consumed `app/signal.routed`; it went with
// the signal router, 2026-09-15.)
//
// A match emits `app/thesis.trigger.fired`, unless its fire mode leaves it
// for the next morning run (triggers/fire-mode.ts). A trigger fires when it
// becomes true (`lastFiredAt`), and fires again only after a close finds its
// condition false: the close pass reads every fired trigger and stamps
// `falseAtCloseAt` on each one it finds false (shouldFire).
//
// Chart kinds (DAV-247): vs-average, near-average, volume, new-high,
// from-52-week-high, strength-vs-S&P, gap, RSI and the 5D/20D move read the
// daily indicator snapshot (TickerIndicators, written 06:30 ET) next to the
// quote — loaded once per pass, only when a ladder in the batch needs it.
// volume and gap also read today's consolidated volume (one batched
// Alpaca call, to the minute).
//
// The close pass: ticks from 16:20 to 16:34 ET on a trading day evaluate
// only rungs carrying a `basis: "close"` price level, with the day's close
// as the price. The 5-minute passes never fire those — "closes above the
// pivot" is not an intraday poke. A trigger fires on the timing it saved:
// a Stop watching line saved "only on the close" ends a watch on a close
// below it, never an intraday dip (DAV-337). A trigger fired on the first
// close tick is still true on the next two, so they don't fire it again. A
// card a fire made is not read here: it waits the owner's days (lib/proposals/card-life.ts).
//
// Each intraday pass first brings every held position's high since the buy
// up to date from its quote (lib/trading/water-mark), so the trails read it;
// the close pass does it from the finished day's bar, so a last-minute high counts.
//
// The account's own triggers, on the market ("Run the Portfolio Manager if the
// S&P is down 2% on the day"), are checked on the same passes, after the
// stocks (lib/agent/triggers/market.ts). No stock inherits them.
//
// - The fire state (`lastFiredAt`, `falseAtCloseAt`) lives on the trigger in Thesis.triggers JSONB.
//   No schema change in PR 2. A separate TriggerFiring table is a
//   follow-up if hot-write contention shows up.

import { randomUUID } from "node:crypto";
import { pausedAnalystTriggers } from "@/lib/agent/triggers/paused";
import { inngest } from "@/lib/inngest/client";
import { prisma } from "@/lib/prisma";
import { getLiveQuotes, type LiveQuoteResult } from "@/lib/market-data/live-quote";
import { quoteAgeMs, staleForTrading } from "@/lib/market-data/quote-age";
import { conditionHolds, evaluateTrigger, shouldFire } from "@/lib/agent/triggers/evaluate";
import { SHAPE_CHECKER } from "@/lib/agent/triggers/condition/read";
import { isSpentDay, takeOffSpentDays } from "@/lib/agent/triggers/spent-days";
import { conditionsOf, firedSinceFalseClose, readsSource, readsThePosition, sentenceOf, shapeOf, waitsForClose, type Source } from "@/lib/agent/triggers/condition";
import { collapseFires, type CoFired } from "@/lib/agent/triggers/co-fire";
import type { EvaluationContext, GroupFundRead } from "@/lib/agent/triggers/evaluate";
import {
  describeEarningsReport,
  describeUpcomingReport,
  fetchEarningsWindow,
  reconcileUpcomingReport,
  rememberReport,
  EARNINGS_LOOKAHEAD_DAYS,
  TRIGGER_EARNINGS_LOOKBACK_DAYS,
} from "@/lib/agent/triggers/earnings";
import type { EarningsWindow } from "@/lib/agent/triggers/earnings";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";
import type { Trigger } from "@/lib/agent/triggers/types";
import { doItTrade, waitsForMorning } from "@/lib/agent/triggers/fire-mode";
import { stopWatching } from "@/lib/agent/triggers/stop-watching";
import { splitFiresByLevel } from "@/lib/agent/triggers/levels";
import {
  loadLevelSources,
  parseTriggerState,
  resolveThesisLadder,
} from "@/lib/agent/triggers/load-levels";
import { ruleOnTheLine, writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { isMarketOpen, isTradingDay } from "@/lib/market-hours";
import { getTodaySessionBars } from "@/lib/alpaca";
import { raiseMarksFromDayBars, raiseWaterMarks } from "@/lib/trading/water-mark";
import { firedLineOf } from "@/lib/agent/triggers/distance";
import type { FiredLine } from "@/lib/proposals/staged";
import { ensureIndicatorSnapshots } from "@/lib/market-data/ensure-snapshots";
import { loadGroupFunds } from "@/lib/market-data/group-funds";
import { newestStreetRows } from "@/lib/market-data/street-consensus-store";
import { describeChartFire, describeStreetFire } from "@/lib/agent/triggers/condition/facts";
import { fetchBookFilings, type BookFilings } from "@/lib/market-data/sec-filings";
import {
  describeFiling,
  filingNeedsSameDayLook,
  filingsBehindFire,
  rememberFired,
} from "@/lib/market-data/sec-events";
import type { When } from "@/lib/agent/triggers/condition";
import { etStamp } from "@/lib/agent/stock-context";
import { checkMarketTriggers, MARKET_TRIGGER_FIRED } from "@/lib/agent/triggers/market";

// ── Helpers ──────────────────────────────────────────────────────────────

/**
 * Parse Thesis.triggers JSONB and validate against the Zod schema. On
 * invalid data, returns [] and logs — bad rows shouldn't crash the cron.
 */
function parseTriggers(raw: unknown, thesisId: string): Trigger[] {
  if (raw == null) return [];
  // Rung-by-rung — a single bad field must not discard a thesis's whole
  // ladder (that failure hid 22 live rungs across GD/ASML/ETN until
  // 2026-08-16). See parseTriggersResilient.
  const result = { success: true as const, data: parseTriggersResilient(raw).triggers };
  // The schema's `id` .default() auto-generates an id for any trigger whose
  // stored JSON lacked one, so post-parse every trigger should have an id.
  // This map is a belt-and-suspenders backstop: if one still doesn't, assign
  // an id and log LOUDLY rather than silently dropping it. The old code
  // here silently filtered out id-less triggers, which hid the 2026-06-02
  // bug (agent-supplied trigger arrays persisted id-less because the schema
  // promised auto-generation it never did) for weeks — 25 of 30 theses,
  // including live MRVL/TSM stops, never fired. Never fail silent here again.
  return result.data.map((t): Trigger => {
    if (typeof t.id === "string" && t.id.length > 0) return t as Trigger;
    const id = randomUUID();
    console.error(
      `[trigger-evaluator] thesis=${thesisId} trigger missing id after schema parse — assigned ${id}. A write path bypassed triggerSchema; investigate.`,
    );
    return { ...t, id } as Trigger;
  });
}

/**
 * Every condition a measure reads is evaluated on the cron path, the
 * earnings ones included (they read the published calendar off
 * `ctx.earnings`, fetched for the whole firm in one call; before 2026-09-02
 * they lived only on the signal path and never fired). Only a removed kind
 * is skipped.
 */
function isPriceSidePredicate(p: When): boolean {
  return shapeOf(p) != null;
}

/**
 * The condition, for the questions asked of the whole book before the check
 * (what to load, which pass). One that can't be read is left out here; the
 * check reports it, with its stock, when it reaches it.
 */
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

function shapeForLoading(p: When) {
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
const needsEarningsData = (p: When) => reads(p, "earnings");
/** Does this predicate ask about a report that hasn't happened yet? Drives the lookahead. */
const needsUpcomingEarnings = (p: When) => SHAPE_CHECKER.readsUpcomingReport(p);
/** Does this predicate read SEC filings? Drives the one EDGAR call. */
const needsFilings = (p: When) => reads(p, "filings");
/** Does this predicate watch the Market Reviewer's notes? Drives the one query, and selects the triggers of the pass a saved note starts. */
const needsNotes = (p: When) => reads(p, "notes");
/** How far back a note counts: a rule saved today doesn't fire on last week's note. */
const NOTE_LOOKBACK_MS = 24 * 60 * 60 * 1000;
/** Sent when the Market Reviewer saves a high note (lib/agent/market-reviewer/run.ts). */
export const NOTES_SAVED = "app/market-notes.saved";
/** Does this predicate read the daily indicator snapshot? Drives the load. */
const needsIndicators = (p: When) => reads(p, "snapshot");
/** Does this predicate read Wall Street's targets? Drives the Street row load. */
const needsStreet = (p: When) => reads(p, "street");
/** Does this predicate read the stock's group fund (expert review 1.15)? Drives the fund's load. */
const needsFund = (p: When) => reads(p, "fund");
/** Does this predicate read today's session volume? Drives the Alpaca call. */
const needsTodayVolume = (p: When) => reads(p, "volume");

/** Does this predicate wait for the close? Selects the rungs of the close pass. */
function hasCloseBasis(p: When): boolean {
  const w = shapeForLoading(p);
  return w != null && waitsForClose(w);
}

/** 16:20–16:34 ET on a trading day: the pass that reads the day's close. */
function isClosePassTick(now: Date): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const h = Number(parts.find((x) => x.type === "hour")?.value);
  const m = Number(parts.find((x) => x.type === "minute")?.value);
  const minutes = h * 60 + m;
  return isTradingDay(now) && minutes >= 16 * 60 + 20 && minutes < 16 * 60 + 35;
}

/**
 * P1-14 — resolve the paired open Position's `openedAt` per ACTIVE thesis.
 *
 * A HELD thesis must measure elapsed time from when the position opened,
 * not when the (possibly much older) thesis row was created. We key the
 * position by (analystId, symbol, status=OPEN) — the same linkage every
 * close path uses, since there's no direct Thesis↔Position FK.
 *
 * Only ACTIVE theses are looked up; WATCHING rows keep their createdAt
 * clock and aren't queried. Returns a Map from thesisId → openedAt. A miss
 * (no open position found) simply leaves the thesis off the map, and the
 * evaluator falls back to createdAt — fail-soft, never throws.
 */
interface PositionInfo {
  id: string;
  openedAt: Date;
  /** For move-from-entry — entry economics of the open position. */
  avgCost: number | null;
  /** For trail — the high since we bought, brought up to date by this pass. */
  peakPrice: number | null;
}

async function buildPositionOpenedAtMap(
  theses: Array<{
    id: string;
    ticker: string;
    status: string;
    researchRun: { agentConfigId: string | null };
  }>,
  marks: { quotes: Record<string, LiveQuoteResult>; now: Date } | null,
): Promise<Map<string, PositionInfo>> {
  const out = new Map<string, PositionInfo>();
  const active = theses.filter(
    (t) =>
      (t.status === "HOLDING") &&
      t.researchRun.agentConfigId != null,
  );
  if (active.length === 0) return out;

  // One findMany over the union of (analystId, symbol) pairs, then match
  // back per thesis. Over-fetches slightly (any OPEN position for these
  // analysts on these tickers) but keeps it to a single round-trip.
  const analystIds = Array.from(
    new Set(active.map((t) => t.researchRun.agentConfigId as string)),
  );
  const tickers = Array.from(new Set(active.map((t) => t.ticker)));
  const found = await prisma.position.findMany({
    where: {
      analystId: { in: analystIds },
      symbol: { in: tickers },
      status: "OPEN",
    },
    select: {
      id: true,
      analystId: true,
      symbol: true,
      direction: true,
      openedAt: true,
      avgCost: true,
      peakPrice: true,
      peakAt: true,
      troughPrice: true,
      troughAt: true,
    },
    orderBy: { openedAt: "desc" },
  });
  // The high since we bought, raised from this pass's quote before any trail reads it.
  const positions = marks ? await raiseWaterMarks(found, marks.quotes, marks.now) : found;

  // Newest OPEN position per (analystId, symbol) wins — orderBy desc + first
  // write into the map.
  const byKey = new Map<string, PositionInfo>();
  for (const p of positions) {
    const key = `${p.analystId}::${p.symbol}`;
    if (!byKey.has(key)) {
      byKey.set(key, {
        id: p.id,
        openedAt: p.openedAt,
        avgCost: p.avgCost,
        peakPrice: p.peakPrice,
      });
    }
  }
  for (const t of active) {
    const key = `${t.researchRun.agentConfigId}::${t.ticker}`;
    const info = byKey.get(key);
    if (info) out.set(t.id, info);
  }
  return out;
}

interface FiringEvent {
  thesisId: string;
  triggerId: string;
  analystId: string;
  ticker: string;
  action: Trigger["action"];
  /**
   * The other fires on the same thesis in this same pass, folded into ONE
   * run: the run decides once with all of them in view (NVDA 2026-11-18: two
   * report triggers, two runs, two answers). See triggers/co-fire.
   */
  coFired?: CoFired[];
  /** On fire Auto: its trade is made with no agent deciding, before the run on the stock. */
  auto?: boolean;
  /** The fire in words — what a co-fired trigger says on the run it folds into. */
  sentence: string;
  /**
   * The quote that fired the predicate. Consumed by tactical-run to stamp
   * priceAtTime on the TRIGGER_FIRED audit row — without it those rows
   * have no price in the Activity tab.
   */
  firedPrice?: number | null;
  /** The trigger's line, priced from the chart when it fired: the card it leads to keeps it (lib/proposals/staged.ts). */
  firedLine?: FiredLine | null;
  /**
   * One sentence of the facts that fired it, when the predicate had any
   * beyond the price — today that means the reported earnings figures.
   * Threaded into the tactical run's kickoff message so the agent starts
   * knowing the numbers rather than spending a tool call re-fetching them.
   */
  firedContext?: string | null;
}

/**
 * For one thesis × triggers[] × context, return all triggers that fire +
 * the updated triggers array with lastFiredAt stamped on the firing ones.
 * Pure read of `now`/`ctx` — no side effects.
 *
 * A trigger that can't be checked (an error reading it or its numbers) is
 * logged with its id and stock and skipped for this pass; every other
 * trigger, on this stock and the rest, is still checked.
 */
function evaluateThesisTriggers<T extends Trigger>(args: {
  thesisId: string;
  ticker: string;
  triggers: T[];
  ctx: EvaluationContext;
  predicateFilter?: (p: When) => boolean;
}): { fires: T[]; updatedTriggers: T[] } {
  const fires: T[] = [];
  const updatedTriggers = args.triggers.map((t) => {
    let result: ReturnType<typeof shouldFire>;
    try {
      if (args.predicateFilter && !args.predicateFilter(t.predicate)) return t;
      result = shouldFire(t, args.ctx);
    } catch (e) {
      console.error(
        `[trigger-evaluator] CHECK FAILED on ${args.ticker}: trigger ${t.id} (thesis ${args.thesisId}) was not checked this pass; the rest of the pass goes on. ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`,
      );
      return t;
    }
    if (!result.fires) return t;
    fires.push(t);
    return {
      ...t,
      lastFiredAt: args.ctx.now.toISOString(),
    };
  });
  return { fires, updatedTriggers };
}

/**
 * The close found these fired triggers false: each is ready to fire again
 * (`falseAtCloseAt`). Inline on the stock's own; in `triggerState` for a rule
 * inherited from the analyst or the account, as their fire time is.
 */
async function stampFalseAtClose(args: { thesisId: string; firedTriggerIds: string[]; firedInheritedTriggerIds: string[]; now: Date }): Promise<void> {
  const at = args.now.toISOString();
  // The row is locked before it is read: a fill's take-off writes the same list.
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Thesis" WHERE id = ${args.thesisId} FOR UPDATE`;
    const row = await tx.thesis.findUnique({ where: { id: args.thesisId }, select: { triggers: true, triggerState: true } });
    if (!row) return;
    const own = new Set(args.firedTriggerIds);
    const next = parseTriggers(row.triggers, args.thesisId).map((t) => (own.has(t.id) ? { ...t, falseAtCloseAt: at } : t));
    const state = parseTriggerState(row.triggerState);
    for (const id of args.firedInheritedTriggerIds) state[id] = { ...state[id], falseAtCloseAt: at };
    await tx.thesis.update({ where: { id: args.thesisId }, data: { triggers: next as unknown as object[], triggerState: state as unknown as object } });
  });
}

/**
 * Persist fire bookkeeping for a thesis in a single transaction.
 * Re-reads the row inside the tx so concurrent stamps don't trample each
 * other on non-overlapping triggers (e.g. an intraday tick and the close
 * pass firing on the same thesis).
 *
 * Two destinations, keyed off where the rung LIVES:
 *   - THESIS-level rungs are stored on this row, so `lastFiredAt` is
 *     stamped inline on the rung, as it always has been.
 *   - INHERITED rungs (analyst / account) are shared —
 *     one analyst rung serves every thesis under that analyst — so their
 *     fire time goes in this thesis's `triggerState` map instead.
 *     Stamping the shared row would put every sibling
 *     thesis into a fired state on a trigger that never fired for them.
 */
async function stampLastFiredAt(args: {
  thesisId: string;
  /** Rungs stored on this thesis — stamped inline. */
  firedTriggerIds: string[];
  /** Rungs inherited from a level above — stamped into `triggerState`. */
  firedInheritedTriggerIds: string[];
  /** filing fires: trigger id → the filing IDs it just fired on. */
  firedFilings?: Map<string, string[]>;
  /** Heads-up fires: trigger id → the report date it just fired for. */
  firedReports?: Map<string, string>;
  now: Date;
}): Promise<void> {
  if (
    args.firedTriggerIds.length === 0 &&
    args.firedInheritedTriggerIds.length === 0
  ) {
    return;
  }
  const stampedAt = args.now.toISOString();
  await prisma.$transaction(async (tx) => {
    const row = await tx.thesis.findUnique({
      where: { id: args.thesisId },
      select: { triggers: true, triggerState: true },
    });
    if (!row) return;

    const current = parseTriggers(row.triggers, args.thesisId);
    const stampSet = new Set(args.firedTriggerIds);
    const next = current.map((t) => {
      if (!stampSet.has(t.id)) return t;
      const filings = args.firedFilings?.get(t.id);
      const report = args.firedReports?.get(t.id);
      return {
        ...t,
        lastFiredAt: stampedAt,
        ...(filings?.length ? { firedFilings: rememberFired(t.firedFilings, filings) } : {}),
        ...(report ? { firedReports: rememberReport(t.firedReports, report) } : {}),
      };
    });

    const state = parseTriggerState(row.triggerState);
    for (const id of args.firedInheritedTriggerIds) {
      const filings = args.firedFilings?.get(id);
      const report = args.firedReports?.get(id);
      state[id] = {
        ...state[id],
        firedAt: stampedAt,
        ...(filings?.length ? { firedFilings: rememberFired(state[id]?.firedFilings, filings) } : {}),
        ...(report ? { firedReports: rememberReport(state[id]?.firedReports, report) } : {}),
      };
    }

    await tx.thesis.update({
      where: { id: args.thesisId },
      data: {
        triggers: next as unknown as object[],
        triggerState: state as unknown as object,
      },
    });
  });
}

// ── Inngest function ────────────────────────────────────────────────────

export const triggerEvaluator = inngest.createFunction(
  {
    id: "trigger-evaluator",
    name: "Trigger Evaluator",
    concurrency: { limit: 2 },
    retries: 1,
  },
  [
    // Bumped from */15 to */5 on 2026-05-07 to support DAY analysts.
    // Day-traders set absolute price-level entry triggers on
    // intraday levels — at 15 min cadence the breakout has often failed
    // or run away by the time tactical-run spawns. 5 min is the floor for
    // "real-time enough to act on a breakout." Swing analysts unaffected
    // because a trigger fires once until a close finds it false, whether the
    // cron checks every 5 or every 15 min. Cost: one Alpaca call per hundred
    // tickers per pass.
    { cron: "TZ=America/New_York */5 9-16 * * 1-5" },
    // The Market Reviewer saved a high note (9:00 AM, before the session): the triggers that watch its notes are checked now.
    { event: NOTES_SAVED },
  ],
  async ({ event, step }) => {
    const now = new Date();
    const notesPass = event?.name === NOTES_SAVED;

    // ── Cron path (intraday price reactivity) ──────────────────────────
    // Only evaluate price predicates during the regular session. The cron
    // schedule (*/5 9-16) also covers the 9:00–9:25 pre-open ticks, the
    // post-4:00 ticks, and holidays — and pre/after-hours quotes are thin and
    // erratic, so a "down X% on the day" trigger can fire on a pre-market print
    // (observed: a 1% movement trigger fired at 9:00 AM). Gate on isMarketOpen()
    // (9:30–16:00 ET, holiday-aware).
    const session: "INTRADAY" | "CLOSE" | "NOTES" | null = await step.run("check-market-hours", async () =>
      notesPass ? "NOTES" : isMarketOpen() ? "INTRADAY" : isClosePassTick(new Date()) ? "CLOSE" : null,
    );
    if (!session) {
      return { path: "cron", skipped: "market-closed" };
    }
    if (session === "CLOSE") await step.run("close-pass-water-marks", () => raiseMarksFromDayBars(now));

    const cronFires = await step.run("evaluate-cron", async () => {
      // ACTIVE + WATCHING. ACTIVE theses have positions at risk (stop /
      // target / trail). WATCHING theses carry promotion triggers — for
      // day-traders especially, the morning playbook mints WATCHING
      // theses with price-level entry triggers; without
      // cron-path evaluation those triggers would never fire intraday.
      // The 200-ticker cap below still bounds the loop.
      const theses = await prisma.thesis.findMany({
        where: {
          // A paused analyst's stocks are skipped (an agent woken daily after
          // its pause was the EV Catalyst cost leak), except one it still
          // holds: its sales stay checked (pausedAnalystTriggers).
          OR: [{ researchRun: { agentConfig: { enabled: true } } }, { status: "HOLDING" }],
          status: { in: ["HOLDING", "WATCHING"] },
          // No `triggers: { not: [] }` filter. A thesis with an
          // empty own-array can still carry analyst /
          // account / default rungs, and those are exactly the standing
          // protection minimums we must never skip. The empty-ladder
          // filter now happens after resolution, below.
        },
        select: {
          id: true,
          userId: true,
          ticker: true,
          status: true,
          direction: true,
          triggers: true,
          triggerState: true,
          createdAt: true,
          lastReviewedAt: true,
          catalystDate: true,
          researchRun: { select: { agentConfigId: true, agentConfig: { select: { enabled: true } } } },
        },
      });
      if (theses.length === 0) return [] as FiringEvent[];

      // ACCOUNT + ANALYST levels for the batch, one query.
      const levelSources = await loadLevelSources(
        theses.map((t) => t.researchRun.agentConfigId).filter((id): id is string => !!id),
      );

      // Resolve BEFORE picking tickers to quote. Dropping the
      // `triggers: { not: [] }` DB filter widened the candidate set, and
      // a thesis whose resolved ladder is empty would consume one of the
      // 200 ticker slots that a thesis with a live stop needs.
      const candidates = theses
        .map((thesis) => ({
          thesis,
          analystId: thesis.researchRun.agentConfigId,
          ladder: resolveThesisLadder(
            thesis,
            levelSources.get(thesis.researchRun.agentConfigId ?? ""),
            `thesis=${thesis.id}`,
          ),
        }))
        // A paused analyst's stock keeps only a held stock's sales.
        .map((c) =>
          c.thesis.researchRun.agentConfig?.enabled === false
            ? { ...c, ladder: pausedAnalystTriggers(c.ladder, c.thesis.status) }
            : c,
        )
        // The close pass fires only rungs that wait for the close, and reads
        // every trigger that fired and hasn't been found false at a close since.
        .map((c) =>
          session === "CLOSE"
            ? { ...c, ladder: c.ladder.filter((t) => hasCloseBasis(t.predicate)), fired: c.ladder.filter(firedSinceFalseClose) }
            : // The pass a saved note starts fires only the triggers that watch notes: it runs before the session, and nothing else is read then.
              { ...c, ladder: session === "NOTES" ? c.ladder.filter((t) => needsNotes(t.predicate)) : c.ladder, fired: [] as typeof c.ladder },
        )
        // No analyst owner ⇒ tactical-run can't dispatch; no rungs and no fired
        // trigger to read on the close ⇒ nothing to evaluate.
        .filter((c) => c.analystId && (c.ladder.length > 0 || c.fired.length > 0));
      // What a stock's checks read: on the close pass, its fired triggers too.
      const checked = (c: (typeof candidates)[number]) => [...c.ladder, ...c.fired];
      if (candidates.length === 0) return [] as FiringEvent[];

      // Cap unique tickers per tick. Theses past the cap defer to the next
      // tick.
      const uniqueTickers = Array.from(
        new Set(candidates.map((c) => c.thesis.ticker)),
      ).slice(0, 200);
      // The whole book in one call, and never the caller that yields when a
      // vendor's minute runs low (lib/market-data/quote-budget).
      const liveQuotes = await getLiveQuotes(uniqueTickers, { caller: "trigger-check", now });
      // Anchor held-row time questions to the paired position's openedAt for
      // ACTIVE (held) theses. WATCHING rows stay on createdAt. The intraday
      // pass raises each position's high from these quotes first.
      const openedAtByThesisId = await buildPositionOpenedAtMap(
        candidates.map((c) => c.thesis),
        session === "INTRADAY" ? { quotes: liveQuotes, now } : null,
      );
      const quoteResults = uniqueTickers.map((ticker) => {
        const { quote: q, error } = liveQuotes[ticker.toUpperCase()] ?? { quote: null };
        if (!q) {
          console.error(`[trigger-evaluator] NO PRICE ${ticker} — its price triggers are not checked this pass: ${error ?? "no quote"}`);
          return [ticker, null] as const;
        }
        // A stale quote still scores sells and reviews — skipping a stop is
        // the worse failure — but a buy never fires on it (shouldFire reads
        // `stale`; DAV-261). See lib/market-data/quote-age.
        const stale = staleForTrading(q, new Date());
        if (stale) {
          const age = quoteAgeMs(q);
          console.warn(
            `[trigger-evaluator] STALE QUOTE ${ticker}: ${age != null ? Math.round(age / 60_000) + "min old" : "no timestamp"} (price ${q.c}, ${q.source}) — sells evaluate, buys wait`,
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
            console.error("[trigger-evaluator] indicator snapshots unavailable — chart kinds read false:", err);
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
            console.error("[trigger-evaluator] group funds unavailable — group's-fund rungs read false:", err);
            return new Map<string, { symbol: string; snapshot: GroupFundRead["snapshot"] }>();
          })
        : new Map<string, { symbol: string; snapshot: GroupFundRead["snapshot"] }>();
      const fundSymbols = Array.from(new Set([...funds.values()].map((f) => f.symbol)));
      const fundPrices = new Map<string, number>();
      if (fundSymbols.length) {
        if (session === "CLOSE") {
          const bars = await getTodaySessionBars(fundSymbols, undefined, now, "trigger-check").catch(() => ({}) as Record<string, { close: number }>);
          for (const f of fundSymbols) if (bars[f]) fundPrices.set(f, bars[f].close);
        } else {
          const q = await getLiveQuotes(fundSymbols, { caller: "trigger-check", now }).catch(() => ({}) as Record<string, LiveQuoteResult>);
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
            console.error("[trigger-evaluator] Street rows unavailable — Street variables read false:", err);
            return new Map();
          })
        : new Map();

      // Today's consolidated bar: volume for the volume and gap triggers, and on
      // the close pass the day's close itself.
      const wantsTodayBar =
        session === "CLOSE" ||
        candidates.some((c) => checked(c).some((t) => needsTodayVolume(t.predicate)));
      const todayBars = wantsTodayBar ? await getTodaySessionBars(uniqueTickers, undefined, now, "trigger-check") : {};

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
          `[trigger-evaluator] SEC filings unavailable — filing triggers not evaluated this pass: ${filingsRead.error}`,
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

      const events: FiringEvent[] = [];
      for (const { thesis, analystId, ladder: triggers, fired } of candidates) {
        // Non-null by the filter above; narrowed for the FiringEvent below.
        if (!analystId) continue;
        const quote = quoteByTicker.get(thesis.ticker) ?? undefined;
        const todayBar = todayBars[thesis.ticker];
        // On the close pass the price IS the day's close (the consolidated
        // bar); with no bar for the name there is no close to read, so its
        // close rungs wait for tomorrow rather than fire on a guess.
        if (session === "CLOSE" && !todayBar) continue;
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

        const posInfo = openedAtByThesisId.get(thesis.id);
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
          session: session === "CLOSE" ? "CLOSE" : "INTRADAY",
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
        };

        // On the close a trigger is read only with everything it reads in hand: an input that didn't load is not a false.
        const read = (t: Trigger) =>
          (!needsIndicators(t.predicate) || indicators.has(thesis.ticker)) &&
          (!needsStreet(t.predicate) || street.has(thesis.ticker)) &&
          (!needsFund(t.predicate) || ctx.fund != null) &&
          (!(needsEarningsData(t.predicate) || needsUpcomingEarnings(t.predicate)) || !earnings.error) &&
          (!needsFilings(t.predicate) || !filingsRead.error) &&
          (!readsPosition(t.predicate) || posInfo != null) &&
          // The day's move needs yesterday's close: with no quote and no snapshot close it reads 0, not false.
          (!readsTheDaysMove(t.predicate) || prevForClose != null);

        // A trigger's waiting card is not read here: once fired it waits the owner's days, whatever its trigger does (card-life.ts).

        // A fired trigger is ready again once a close finds its condition false, read
        // with everything it reads in hand.
        if (session === "CLOSE" && fired.length > 0) {
          const falseNow = fired.filter((t) => {
            try {
              return read(t) && !conditionHolds(t, ctx);
            } catch (e) {
              console.error(`[trigger-evaluator] CLOSE CHECK FAILED on ${thesis.ticker}: trigger ${t.id} was not read on this close.`, e);
              return false;
            }
          });
          if (falseNow.length > 0) await stampFalseAtClose({ thesisId: thesis.id, ...splitFiresByLevel(falseNow), now });
          // A named day that fired can't fire again: it comes off, like a filled order (spent-days.ts).
          if (fired.some(isSpentDay)) {
            await takeOffSpentDays({ thesisId: thesis.id, priceAtTime: latestQuote?.price ?? null }).catch((e) =>
              console.error(`[trigger-evaluator] ${thesis.ticker}: a spent named day wasn't taken off; it stays fired, and the next close tries again.`, e),
            );
          }
        }

        const { fires: matched } = evaluateThesisTriggers({
          thesisId: thesis.id,
          ticker: thesis.ticker,
          triggers,
          ctx,
          predicateFilter: isPriceSidePredicate,
        });

        if (matched.length === 0) continue;
        // The filings behind each filing fire, read before the stamp
        // remembers them.
        const tickerFilings = filingsRead.byTicker.get(thesis.ticker);
        const filingsByTrigger = new Map(
          matched
            .map((t) => [t.id, filingsBehindFire(t, tickerFilings)] as const)
            .filter(([, f]) => f.length > 0),
        );
        // A red filing on a stock we own is looked at today (2026-09-15).
        const sameDayLook = (t: Trigger) => {
          const f = filingsByTrigger.get(t.id);
          return f != null && filingNeedsSameDayLook(f, thesis.status);
        };
        // Every fire goes its own way, whether or not a trade waits for the owner (one card per stock, 2026-12-01).
        const fires = matched;
        if (fires.length === 0) continue;
        await stampLastFiredAt({
          thesisId: thesis.id,
          ...splitFiresByLevel(fires),
          firedFilings: new Map(
            Array.from(filingsByTrigger, ([id, f]) => [id, f.map((x) => x.accession)] as const),
          ),
          // A heads-up remembers the report it fired for, not just when.
          firedReports: new Map(
            fires
              .filter((t) => needsUpcomingEarnings(t.predicate) && upcomingRead.report != null)
              .map((t) => [t.id, upcomingRead.report!.reportDate] as const),
          ),
          now,
        });
        // A Stop watching line ends the watch: retired, one Activity line, no
        // run and no approval (no money moves).
        // A watch whose buy filled first, or whose working buy the broker could not confirm cancelled, stays: its fire
        // is written down below with why.
        const stop = thesis.status === "WATCHING" ? fires.find((t) => t.action === "STOP_WATCHING") : undefined;
        const stopped = stop ? await stopWatching({ thesisId: thesis.id, trigger: stop, priceAtTime: latestQuote?.price ?? null }) : null;
        if (stopped?.retired) continue;
        for (const t of fires) {
          const action = t.action;
          // The facts behind an earnings fire, when that's what fired. Null
          // for a price/time trigger — the price is already stamped. A
          // heads-up carries the upcoming date + estimate; a beat/miss
          // carries the reported figures.
          const upcoming = upcomingRead.report;
          const report = earnings.reported.get(thesis.ticker);
          // A filing fire names each filing, in words, with its link; an
          // insider cluster names its buyers (DAV-252), with the chart facts.
          const firedFilingList = filingsByTrigger.get(t.id);
          // A note fire names the note that woke it: the newest one this trigger hadn't fired on.
          const firedNote = needsNotes(t.predicate) ? notes[0] : undefined;
          const firedContext = firedFilingList
            ? firedFilingList.map(describeFiling).join(" ")
            : firedNote
              ? `The Market Reviewer's high note on ${thesis.ticker}, ${etStamp(firedNote.createdAt)}: "${firedNote.body.replace(/\s+/g, " ").trim()}"`
            : needsUpcomingEarnings(t.predicate)
                ? upcoming
                  ? describeUpcomingReport(upcoming, now, upcomingRead.calendarDate)
                  : null
                : report && needsEarningsData(t.predicate)
                  ? describeEarningsReport(report)
                  : needsStreet(t.predicate)
                    ? describeStreetFire(t.predicate, street.get(thesis.ticker), latestQuote?.price)
                  : needsIndicators(t.predicate)
                    ? describeChartFire(t.predicate, indicators.get(thesis.ticker), latestQuote?.price, {
                        open: quote?.open ?? null,
                        volume: todayBar?.volume ?? null,
                        prevClose: quote?.prevClose ?? null,
                        now,
                        fund: fundOf(thesis.ticker),
                      })
                    : null;

          // A Stop watching line on a row it can't retire (a promoted one, or a
          // watch whose buy filled first or would not confirm cancelled)
          // starts no run: the fire is written down for the morning run, with why.
          if (action === "STOP_WATCHING") {
            await writeThesisUpdate({
              thesisId: thesis.id,
              type: "TRIGGER_FIRED",
              summary: sentenceOf(t),
              ...(t.id === stop?.id && stopped?.kept ? { rationale: stopped.kept } : {}),
              triggerId: t.id,
              ...ruleOnTheLine(t),
              signalIds: [],
              runId: null,
              priceAtTime: latestQuote?.price ?? null,
            });
            continue;
          }

          // On fire "Flag for Review": write the TRIGGER_FIRED row (with the price that fired it) and
          // start no run; the morning run answers it.
          // A watch with no view never waits for a morning run: its fire goes to the Writer (tactical-run.ts).
          if (waitsForMorning(t, sameDayLook(t)) && !(thesis.status === "WATCHING" && thesis.direction == null)) {
            await writeThesisUpdate({
              thesisId: thesis.id,
              type: "TRIGGER_FIRED",
              summary: sentenceOf(t),
              // The figures ride along on an earnings fire. Tomorrow's run
              // reads this row to decide what to do; "Earnings miss" alone
              // makes it go and re-fetch what the row could have told it.
              rationale: firedContext ?? undefined,
              triggerId: t.id,
              ...ruleOnTheLine(t),
              signalIds: [],
              runId: null,
              priceAtTime: latestQuote?.price ?? null,
            });
            continue;
          }
          events.push({
            thesisId: thesis.id,
            triggerId: t.id,
            analystId,
            ticker: thesis.ticker,
            action,
            firedPrice: latestQuote?.price ?? null,
            firedLine: firedLineOf(t, ctx),
            firedContext,
            sentence: sentenceOf(t),
            auto: doItTrade(t, posInfo != null) != null,
          });
        }
      }
      // The fires on one stock in one pass → one run, after its Auto trades (triggers/co-fire).
      return collapseFires(events);
    });

    for (const f of cronFires) {
      await step.sendEvent(`fired-${f.thesisId}-${f.triggerId}`, {
        name: "app/thesis.trigger.fired",
        data: f,
      });
    }

    // The account's own triggers, on the market: a fire starts one Portfolio Manager run for the account (lib/agent/triggers/market.ts).
    if (session !== "NOTES") {
      const marketFires = await step.run("check-market-triggers", () => checkMarketTriggers(session, now));
      for (const f of marketFires) await step.sendEvent(`market-fired-${f.accountId}-${f.triggerId}`, { name: MARKET_TRIGGER_FIRED, data: f });
    }

    return {
      path: "cron",
      session,
      firings: cronFires.length,
    };
  },
);

// Re-exports for tests that want to exercise the predicate filters
// directly without standing up Inngest.
export const __test__ = {
  isPriceSidePredicate,
  needsIndicators,
  needsStreet,
  needsTodayVolume,
  hasCloseBasis,
  isClosePassTick,
  needsEarningsData,
  needsUpcomingEarnings,
  needsFilings,
  stampLastFiredAt,
  parseTriggers,
  evaluateThesisTriggers,
  evaluateTrigger,
  splitFiresByLevel,
};
