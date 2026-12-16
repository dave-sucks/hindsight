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
import { conditionHolds, evaluateTrigger, shouldFire } from "@/lib/agent/triggers/evaluate";
import { isSpentDay, takeOffSpentDays } from "@/lib/agent/triggers/spent-days";
import { firedSinceFalseClose, sentenceOf, shapeOf, waitsForClose } from "@/lib/agent/triggers/condition";
import { collapseFires, type CoFired } from "@/lib/agent/triggers/co-fire";
import type { EvaluationContext } from "@/lib/agent/triggers/evaluate";
import { describeEarningsReport, describeUpcomingReport, rememberReport } from "@/lib/agent/triggers/earnings";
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
import { raiseMarksFromDayBars } from "@/lib/trading/water-mark";
import { firedLineOf } from "@/lib/agent/triggers/distance";
import type { FiredLine } from "@/lib/proposals/staged";
import { describeChartFire, describeStreetFire } from "@/lib/agent/triggers/condition/facts";
import {
  describeFiling,
  filingNeedsSameDayLook,
  filingsBehindFire,
  rememberFired,
} from "@/lib/market-data/sec-events";
import type { When } from "@/lib/agent/triggers/condition";
import { etStamp } from "@/lib/agent/stock-context";
import { checkMarketTriggers, MARKET_TRIGGER_FIRED } from "@/lib/agent/triggers/market";
import { reportFiredFor } from "@/lib/agent/triggers/condition/read";
import {
  needsEarningsData,
  needsFilings,
  needsIndicators,
  needsNotes,
  needsStreet,
  needsTodayVolume,
  needsUpcomingEarnings,
  readStocks,
  shapeForLoading,
} from "@/lib/agent/triggers/check-read";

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

/** Sent when the Market Reviewer saves a high note (lib/agent/market-reviewer/run.ts). */
export const NOTES_SAVED = "app/market-notes.saved";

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
  /** Report fires (a heads-up, or after a report): trigger id → the report date it just fired for. */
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

      // Each stock read for its triggers: the one read every place that says whether a trigger is true now reads.
      const stockReads = await readStocks(
        candidates.map((c) => ({ thesis: c.thesis, triggers: checked(c) })),
        { now, session, caller: "trigger-check" },
      );
      const events: FiringEvent[] = [];
      for (const { thesis, analystId, ladder: triggers, fired } of candidates) {
        // Non-null by the filter above; narrowed for the FiringEvent below.
        if (!analystId) continue;
        const { ctx, quote, todayBar, calendarDate, inHand: read } = stockReads.get(thesis.id)!;
        // On the close pass the price IS the day's close (the consolidated
        // bar); with no bar for the name there is no close to read, so its
        // close rungs wait for tomorrow rather than fire on a guess.
        if (session === "CLOSE" && !todayBar) continue;
        const latestQuote = ctx.latestQuote;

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
          if (falseNow.length > 0) {
            // What the close read, so a trigger made ready again can be checked against it.
            const report = ctx.earnings ? `, its last report ${ctx.earnings.reportDate} (EPS ${ctx.earnings.epsActual ?? "none"})` : ", no report in the calendar read";
            console.log(`[trigger-evaluator] close: ${thesis.ticker} found false: ${falseNow.map((t) => `${t.id.slice(0, 8)} "${sentenceOf(t)}"`).join("; ")}${report}`);
            await stampFalseAtClose({ thesisId: thesis.id, ...splitFiresByLevel(falseNow), now });
          }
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
        const tickerFilings = ctx.filings;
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
          // A report fire, before or after it, remembers the report it fired for, not just when.
          firedReports: new Map(
            fires.flatMap((t) => {
              const report = reportFiredFor(t.predicate, ctx);
              return report ? [[t.id, report] as const] : [];
            }),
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
          const upcoming = ctx.upcomingEarnings;
          const report = ctx.earnings;
          // A filing fire names each filing, in words, with its link; an
          // insider cluster names its buyers (DAV-252), with the chart facts.
          const firedFilingList = filingsByTrigger.get(t.id);
          // A note fire names the note that woke it: the newest one this trigger hadn't fired on.
          const firedNote = needsNotes(t.predicate) ? ctx.notes?.[0] : undefined;
          const firedContext = firedFilingList
            ? firedFilingList.map(describeFiling).join(" ")
            : firedNote
              ? `The Market Reviewer's high note on ${thesis.ticker}, ${etStamp(firedNote.createdAt)}: "${firedNote.body.replace(/\s+/g, " ").trim()}"`
            : needsUpcomingEarnings(t.predicate)
                ? upcoming
                  ? describeUpcomingReport(upcoming, now, calendarDate)
                  : null
                : report && needsEarningsData(t.predicate)
                  ? describeEarningsReport(report)
                  : needsStreet(t.predicate)
                    ? describeStreetFire(t.predicate, ctx.street, latestQuote?.price)
                  : needsIndicators(t.predicate)
                    ? describeChartFire(t.predicate, ctx.indicators, latestQuote?.price, {
                        open: quote?.open ?? null,
                        volume: todayBar?.volume ?? null,
                        prevClose: quote?.prevClose ?? null,
                        now,
                        fund: ctx.fund,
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
            auto: doItTrade(t, ctx.position != null) != null,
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
