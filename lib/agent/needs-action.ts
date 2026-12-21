/**
 * `needsAction`: the per-thesis annotation get_stocks puts on every row so the daily-run agent doesn't have to
 * cross-reference several prompt blocks to find what needs attention today.
 *
 * Kinds: three trigger-driven (TRIGGER_FIRED, TRIGGER_MATCHING_NOW, REVIEW_DUE), PROMOTED_AWAITING_RESOLUTION
 * (status-driven), SALE_DECLINED, FLOOR_TOO_FAR and UNPROTECTED_GAIN (position-driven).
 *
 *   PROMOTED_AWAITING_RESOLUTION: thesis.status === "PROMOTED". The user graduated this analyst to live money and the
 *                         paper position was force-closed at promotion. The daily run must decide today: re-enter
 *                         (place_trade), defer (update_thesis change_status: WATCHING) or kill (when tool gates allow).
 *                         Fires regardless of other trigger state.
 *   TRIGGER_FIRED       : a trigger fired after the newest line an AGENT wrote on this thesis (stock-context.ts
 *                         `openFires`). The principal's edits, proposal decisions and the app's bookkeeping do not
 *                         answer a fire; only a run's own line does. When several fired, the lead is the one that
 *                         moves money (not a REVIEW) and the rest ride along in `alsoFired`.
 *   TRIGGER_MATCHING_NOW: server-side `shouldFire` evaluation against the fresh quote says one of the thesis's
 *                         price/time-side predicates is currently true. Catches matches the cron may not have
 *                         delivered yet.
 *   UNPROTECTED_GAIN    : a HOLDING up by its playbook's floor width (8% for a trade or a playbook with none, 15% for
 *                         the compounder) whose working floor would give back more than that width, a missing floor
 *                         counting as -infinity. A +17% position with a day-one floor at -12% is flagged every
 *                         morning until the floor is raised. See ladder-health.ts.
 *   REVIEW_DUE          : the review cadence (counted from lastReviewedAt) elapses within the next 24h (due today
 *                         or already overdue). The look-ahead covers reviews due later in the same trading day:
 *                         without it a review due at 09:30 ET would be skipped by the morning run as "not yet due"
 *                         and then fire a trigger run 90 min later doing the same work. Weekend gaps are caught as
 *                         overdue on Monday's run.
 *
 * An agent's review answers all of them for the day (`reviewedToday`): what is new since it, a fire or a declined sale,
 * lists the stock again the same day, and what still holds is back the next day.
 *
 * When several are true, they rank as computeNeedsAction says. With none true it returns an empty list: yesterday's
 * thesis stands and the agent doesn't need to touch it.
 *
 * Pure function. Caller supplies all data; no DB, no clock, no fetches.
 */

import { conditionHolds, shouldFire, type EvaluationContext } from "@/lib/agent/triggers/evaluate";
import { isMarketOpen } from "@/lib/market-hours";
import { computeLadderHealth } from "@/lib/agent/ladder-health";
import { floorTooFar, isOwnersFloor, type FloorStructure } from "@/lib/agent/floor-risk";
import type { Trigger } from "@/lib/agent/triggers/types";
import { firedSinceFalseClose, readsTheTape, reviewClockDays, sentenceOf, shapeOf } from "@/lib/agent/triggers/condition";
import { isReviewClock } from "@/lib/agent/triggers/levels";
import type { DeclinedSaleWork } from "@/lib/agent/declined-sale";
import { fireStreak, type FireStreakUpdate } from "@/lib/agent/fire-streak";
import { openFires, type ActivityRow } from "@/lib/agent/stock-context";
import type { When } from "@/lib/agent/triggers/condition";
import { etDay } from "@/lib/agent/triggers/condition/read";

// ─── Public types ─────────────────────────────────────────────────────────────

export type NeedsActionVerb =
  | "ENTER"
  | "EXIT"
  | "REVIEW"
  | "ADD"
  | "TRIM";

export type NeedsAction =
  | {
      kind: "PROMOTED_AWAITING_RESOLUTION";
      /**
             * Conviction-context fields frozen on the thesis row at promotion time, so the agent has the doubled-conviction
             * signal where it decides re-enter vs defer vs kill. Nullable because older PROMOTED rows may lack them; the
             * agent still resolves the status but has no paper-tenure / P&L context.
             */
      paperTenureDays?: number | null;
      paperRealizedPnl?: number | null;
      paperReviewCount?: number | null;
      promotedAt?: string | null;
    }
  | {
      /**
             * The principal declined a protective sale or let it lapse, the price is still past the line, and no run has
             * answered it. The two are counted apart: a lapse is "ask me again", never a decline.
             *
             * Ranks above the trigger kinds on purpose. The floor is a standing order, so while the breach persists
             * TRIGGER_FIRED or TRIGGER_MATCHING_NOW is true every day and would win the precedence race. "This fired and you
             * said no" is the more specific, and more useful, statement of the same situation.
             */
      kind: "SALE_DECLINED";
      /** Declined (REJECTED). Zero when the sale only lapsed. */
      declineCount: number;
      /** Left to lapse (EXPIRED). */
      lapseCount?: number;
      /** When the newest of either was answered. */
      lastDeclinedAt: string;
      /** The principal's own words, verbatim. */
      rejectMessage: string | null;
      floorPrice: number | null;
      recentLow: number | null;
    }
  | {
      kind: "TRIGGER_FIRED";
      triggerId: string;
      action: NeedsActionVerb;
      summary: string;
      firedAt: string;
      /**
             * How many times this rung has fired since the plan last changed, and when that was. Absent on a first ask, and
             * absent when the caller passed no history. `repeatLine` is that sentence, ready to print. An input, not a bar.
             */
      repeatCount?: number;
      unchangedSince?: string | null;
      repeatLine?: string;
      /**
             * Every other trigger that fired since the last agent answer, so a run with several open fires is shown all of them.
             */
      alsoFired?: Array<{
        triggerId: string;
        action: NeedsActionVerb;
        summary: string;
        count: number;
        lastAt: string;
      }>;
    }
  | {
      kind: "TRIGGER_MATCHING_NOW";
      triggerId: string;
      action: NeedsActionVerb;
      predicateSummary: string;
      livePrice: number | null;
    }
  | {
      /**
             * A holding whose floor, set by an agent or the buy, sits further under what we paid than the analyst's widest
             * stop, or that has no working floor at all. Every field is on the line; the numbers ride along for the UI.
             * See ./floor-risk.
             */
      kind: "FLOOR_TOO_FAR";
      /** The working floor; null when there is none. */
      floorPrice: number | null;
      /** No floor on its triggers, or every one fired with the price still past it. */
      noWorkingFloor: boolean;
      avgCost: number;
      quantity: number;
      lossAtFloor: number;
      pctOfAccount: number;
      /** How far the floor sits under what we paid, %; null with no working floor. */
      underCostPct: number | null;
      /** The analyst's widest stop, %; null with no working floor. */
      widestStopPct: number | null;
      structureBelow: Array<{ label: string; price: number }>;
      line: string;
    }
  | {
      kind: "UNPROTECTED_GAIN";
      /** Unrealized gain %, direction-aware. */
      unrealizedGainPct: number;
      /**
       * % gain locked in by the tightest protective EXIT rung (negative =
       * floor is BELOW entry). Null = NO protective EXIT rung at all.
       */
      flooredGainPct: number | null;
      /** gainPct − flooredGainPct. Null when there is no floor (unbounded). */
      unprotectedGapPct: number | null;
      /** True when a trail EXIT rung exists. */
      hasTrail: boolean;
      /** Compact description of the tightest floor, e.g. "price < $65.00". */
      floorSummary: string | null;
    }
  | {
      kind: "REVIEW_DUE";
      daysOverdue: number;
    };

// ─── Predicate-side filters ──────────────────────────────────────────────────
// Mirror of trigger-evaluator's isPriceSidePredicate. A price-side predicate evaluates against a quote alone; a
// signal-side predicate needs a signal payload we don't have in this context, so it can't be evaluated inline at
// run-start. (Signal-side fires already arrive via the TRIGGER_FIRED audit row path.)

// The review clock is deliberately not here (it is a schedule): it has its own needsAction kind (REVIEW_DUE) with a
// 24h look-ahead the generic loop can't express, and routing it through TRIGGER_MATCHING_NOW would relabel every
// routine review as an urgent trigger fire.
function isPriceOrTimePredicate(p: When): boolean {
  const w = shapeOf(p);
  return w != null && readsTheTape(w);
}

// ─── Inputs ──────────────────────────────────────────────────────────────────

export interface NeedsActionInput {
  thesis: {
    id: string;
    /** Null on a watch with no view yet: it carries no flag (the Writer gets it). */
    direction?: string | null;
    /**
         * Status drives PROMOTED_AWAITING_RESOLUTION at top precedence: any PROMOTED-status thesis needs resolution this
         * run regardless of trigger state. The promotion was the explicit "deploy real money on this name" decision, so
         * the next daily run has to either execute it (place_trade) or defer it (update_thesis change_status: WATCHING).
         */
    status?: string;
    triggers: Trigger[];
    createdAt: Date;
    /** When an analyst last actually looked. Drives the review cadence. */
    lastReviewedAt?: Date | null;
    /**
         * Paired open Position's openedAt, for held rows only. Null when not held or the caller didn't resolve a position.
         */
    positionOpenedAt?: Date | null;
    /**
         * Paired open Position's blended avgCost, for HOLDING rows only. Feeds the UNPROTECTED_GAIN computation. Null when
         * not held or the caller didn't resolve a position.
         */
    avgCost?: number | null;
    /**
     * Paired open Position's water mark (high LONG / low SHORT), raised
     * by the five-minute trigger check. Feeds the trail floor math
     * in the UNPROTECTED_GAIN computation. Null when not held / not tracked
     * — ladder-health falls back to the current price.
     */
    peakPrice?: number | null;
    /** Paired open Position's share count: with avgCost, what the floor would lose. */
    quantity?: number | null;
    /** The chart numbers FLOOR_TOO_FAR names as places the floor could go. */
    structure?: FloorStructure | null;
    /** The analyst's widest stop, %: how far under what we paid an agent's floor may sit, and under a winner's gain (work-inputs.ts). */
    floorWidthPct?: number | null;
    /**
         * Conviction context, frozen at promotion time, surfaced into the PROMOTED_AWAITING_RESOLUTION needsAction so the
         * agent has the doubled-conviction signal next to the decision. Null on non-PROMOTED rows and older PROMOTED rows.
         */
    paperTenureDays?: number | null;
    paperRealizedPnl?: number | null;
    paperReviewCount?: number | null;
    promotedAt?: Date | null;
  };
  /**
   * This thesis's recent Activity lines, any order — at least back to the
   * newest line an agent wrote. The fires after that line are the open ones
   * (stock-context.ts `openFires`). Omit or pass [] and no fire is open.
   */
  activity?: ActivityRow[];
  /** Fresh quote — null when we couldn't fetch one for the ticker. */
  latestQuote?: { price: number; changePct: number } | null;
  /** Caller-supplied `now` keeps the function pure and testable. */
  now: Date;
  /**
     * A sale or trim of this holding waits for the principal's approval: that card is the sale asked again, so an
     * earlier declined sale is not raised beside it. A fire or a match is raised the same, card or not: the run sees
     * the card on the row and leaves it, withdraws it or replaces it.
     */
  hasPendingSaleProposal?: boolean;
  /**
     * An unanswered protective sale the principal declined. Computed by the caller with `declinedSaleWork` (the caller
     * is the only one that can read the orders and the floor) and passed in so the precedence decision stays here with
     * every other kind.
     */
  declinedSale?: DeclinedSaleWork | null;
  /**
     * A slice of this thesis's audit log, any order. Only a fired trigger reads it, to count how many times the same
     * rung has asked since the plan last changed. Omit and the count is simply absent; no other kind changes.
     */
  recentUpdates?: FireStreakUpdate[];
  /** The account's equity: FLOOR_TOO_FAR's no-working-floor line says its share. */
  equity?: number | null;
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * The 24h look-ahead is load-bearing: the morning run fires once a day, so a review coming due later today has to be
 * caught now or it waits a day.
 */
const REVIEW_DUE_LOOKAHEAD_MS = 24 * 60 * 60 * 1000;

/**
 * The review clock, due: which trigger is the clock and how many days overdue (0 = due within the day), or null with
 * no clock or none due yet. The cadence trigger on the resolved ladder is the authority, "review every N days"
 * counted from the last actual review; the first clock on the list decides. The clock is `isReviewClock` (levels.ts):
 * "Sell every 30 days" is a sale, not a review coming due. Read by the work list (REVIEW_DUE) and by the morning run's
 * save, which links a note to the clock when nothing fired.
 */
export function reviewDue(
  thesis: { triggers: Trigger[]; lastReviewedAt?: Date | null; createdAt: Date },
  now: Date,
): { triggerId: string; clockDays: number; daysOverdue: number } | null {
  for (const t of thesis.triggers) {
    if (!isReviewClock(t)) continue;
    const clockDays = reviewClockDays(shapeOf(t.predicate)!)!;
    const lastLooked = thesis.lastReviewedAt ?? thesis.createdAt;
    const dueAt = lastLooked.getTime() + clockDays * 86_400_000;
    if (dueAt > now.getTime() + REVIEW_DUE_LOOKAHEAD_MS) return null;
    // Clamp negative ("due later today") to 0 so the UI reads "due today" rather than "-1 days overdue".
    return { triggerId: t.id, clockDays, daysOverdue: Math.max(0, Math.floor((now.getTime() - dueAt) / 86_400_000)) };
  }
  return null;
}

/** Whether its analyst reviewed the stock today, New York time. */
export function reviewedToday(thesis: { lastReviewedAt?: Date | null }, now: Date): boolean {
  return thesis.lastReviewedAt != null && etDay(thesis.lastReviewedAt) === etDay(now);
}

/**
 * Every kind true on the stock, as a list. [0] is the lead: the one flag a screen and the work-list check show, by the
 * precedence below. The rest follow in a fixed rank (SALE_DECLINED, PROMOTED_AWAITING_RESOLUTION, TRIGGER_FIRED,
 * TRIGGER_MATCHING_NOW, FLOOR_TOO_FAR, UNPROTECTED_GAIN, REVIEW_DUE), one entry per kind, except one
 * TRIGGER_MATCHING_NOW per trigger true now, in ladder order. Fires beyond the lead fire ride inside it (`alsoFired`).
 * Empty when nothing is true.
 */
export function computeNeedsAction(
  input: NeedsActionInput,
): NeedsAction[] {
  const { thesis, latestQuote, now, hasPendingSaleProposal } = input;
  // A watch with no view has no case to review, so it is nobody's work: when
  // its clock or a trigger comes due, code sends it to the Writer
  // (sendNoViewWatch, lib/agent/thesis-writer-dispatch.ts).
  if (thesis.status === "WATCHING" && thesis.direction === null) return [];
  // A thesis passed on or retired is nobody's work: the trigger check reads only the ones we hold and watch
  // (live-evaluate.ts), so a trigger left on it never fires, and it is never true "now" either.
  if (thesis.status === "PASSED" || thesis.status === "RETIRED") return [];

  // 0) PROMOTED_AWAITING_RESOLUTION: highest precedence. Any PROMOTED thesis needs resolution this run regardless of
  //    trigger state. The user graduated this analyst to live money and the paper position was force-closed at
  //    promotion; the next daily run has to either re-enter (place_trade), defer (update_thesis change_status:
  //    WATCHING), or kill (where tool gates allow). Surfaces conviction context for the agent to weigh.
  const promoted: NeedsAction | null =
    thesis.status === "PROMOTED"
      ? {
          kind: "PROMOTED_AWAITING_RESOLUTION",
          paperTenureDays: thesis.paperTenureDays ?? null,
          paperRealizedPnl: thesis.paperRealizedPnl ?? null,
          paperReviewCount: thesis.paperReviewCount ?? null,
          promotedAt: thesis.promotedAt ? thesis.promotedAt.toISOString() : null,
        }
      : null;

  // 0.5) SALE_DECLINED: the principal said no to a protective sale and the price is still past the line. Ranks above
  //    the trigger kinds on purpose: the floor is a standing order, so while the breach lasts TRIGGER_FIRED /
  //    TRIGGER_MATCHING_NOW is true every day and would win the race, and the run would keep seeing "the floor is
  //    breached" and never "and you already told me not to sell there." The second sentence is the one that needs
  //    answering.
  // A new card waiting for the principal is that sale asked again: the earlier decline is not raised beside it.
  const d = hasPendingSaleProposal ? null : input.declinedSale;
  const declined: NeedsAction | null = d
    ? {
        kind: "SALE_DECLINED",
        declineCount: d.declineCount,
        lapseCount: d.lapseCount ?? 0,
        lastDeclinedAt: d.lastDeclinedAt,
        rejectMessage: d.rejectMessage,
        floorPrice: d.floorPrice,
        recentLow: d.recentLow,
      }
    : null;

  // The held row's ladder, read once: the floor both held-row flags use.
  const ladder =
    thesis.status === "HOLDING"
      ? computeLadderHealth({
          direction: thesis.direction,
          avgCost: thesis.avgCost,
          currentPrice: latestQuote?.price ?? null,
          peakPrice: thesis.peakPrice ?? null,
          triggers: thesis.triggers,
          lastLadderEditAt: null, // not needed for the flag; surfaced via get_stocks
          floorWidthPct: thesis.floorWidthPct ?? null,
          now,
        })
      : null;

  // FLOOR_TOO_FAR: a holding whose floor, not the owner's, sits further under what we paid than the analyst's widest
  // stop, or that has no working floor (every floor fired with the price still past it, or none at all). It outranks a
  // fired or matching REVIEW: a review that fires most days would otherwise always win, each run answering "hold,
  // business intact" while the floor stayed. A fired sale, trim, add or buy still comes first: that is money moving now.
  const floorRisk = ladder
    ? floorTooFar({
        direction: thesis.direction ?? null,
        avgCost: thesis.avgCost ?? null,
        quantity: thesis.quantity ?? null,
        floorPrice: ladder.workingFloor?.price ?? null,
        floorIsOwners: isOwnersFloor(thesis.triggers.find((t) => t.id === ladder.workingFloor?.triggerId)),
        spentFloors: ladder.spentFloors,
        equity: input.equity ?? null,
        currentPrice: latestQuote?.price ?? null,
        widestStopPct: thesis.floorWidthPct ?? null,
        structure: thesis.structure ?? null,
      })
    : null;
  const floorWork: NeedsAction | null = floorRisk
    ? {
        kind: "FLOOR_TOO_FAR",
        floorPrice: floorRisk.floorPrice,
        noWorkingFloor: floorRisk.noWorkingFloor,
        avgCost: floorRisk.avgCost,
        quantity: floorRisk.quantity,
        lossAtFloor: floorRisk.lossAtFloor,
        pctOfAccount: floorRisk.pctOfAccount,
        underCostPct: floorRisk.underCostPct,
        widestStopPct: floorRisk.widestStopPct,
        structureBelow: floorRisk.structureBelow,
        line: floorRisk.line,
      }
    : null;

  // 1) TRIGGER_FIRED: a trigger fired after the newest line an agent wrote. The tactical run writes its
  //    UPDATED/REVIEWED/CLOSED/INVALIDATED row at completion, so an open fire is still open work. Only an agent's own
  //    line answers a fire: a principal's unrelated cleanup edit must not close a review that no run has been handed.
  let firedEntry: NeedsAction | null = null;
  let leadFireIsReview = false;
  {
    const fired = openFires(input.activity ?? [])
      .map((f) => {
        const t = thesis.triggers.find((x) => x.id === f.triggerId);
        return {
          f,
          action: (t?.action as NeedsActionVerb) ?? "REVIEW",
          summary: t ? sentenceOf(t) : "(predicate removed)",
        };
      })

    // The fire that moves money leads; among equals, the newest.
    const lead = fired.find((x) => x.action !== "REVIEW") ?? fired[0];
    if (lead) {
      leadFireIsReview = lead.action === "REVIEW";
      // How long this same rung has been asking. Absent when the caller passed no history, or on a first ask.
      const streak = input.recentUpdates
        ? fireStreak(input.recentUpdates, lead.f.triggerId, now)
        : null;
      const others = fired.filter((x) => x !== lead);
      firedEntry = {
        kind: "TRIGGER_FIRED",
        triggerId: lead.f.triggerId,
        action: lead.action,
        summary: lead.summary,
        firedAt: lead.f.lastAt.toISOString(),
        ...(streak && streak.line
          ? {
              repeatCount: streak.fireCount,
              unchangedSince: streak.lastChangedAt
                ? streak.lastChangedAt.toISOString()
                : null,
              repeatLine: streak.line,
            }
          : {}),
        ...(others.length
          ? {
              alsoFired: others.map((x) => ({
                triggerId: x.f.triggerId,
                action: x.action,
                summary: x.summary,
                count: x.f.count,
                lastAt: x.f.lastAt.toISOString(),
              })),
            }
          : {}),
      };
    }
  }

  // Reviewed today: the review answered everything true when it was written, so only what came after it is left.
  // `openFires` already reads from the newest answer; a declined sale carries its date. What still holds is back tomorrow.
  if (reviewedToday(thesis, now)) {
    const declinedSince = d && new Date(d.lastDeclinedAt) > thesis.lastReviewedAt! ? declined : null;
    const since: Array<NeedsAction | null> = [promoted, declinedSince, firedEntry];
    return since.filter((x): x is NeedsAction => x != null);
  }

  // 2) TRIGGER_MATCHING_NOW: server-side eval against the fresh quote + time-based predicates. Same `shouldFire` the
  //    trigger evaluator runs every 5 minutes, so a trigger that fired and hasn't been found false at a close since
  //    isn't listed again. A sale or a trim is: one that fired stays on the list every morning until a close finds it
  //    false (the close pass read it with every input in hand; this read has no position or chart numbers, so it never
  //    re-reads a trail or an average), or its price is changed, so a declined sale doesn't go silent; one that hasn't
  //    fired is listed when it reads true now. Every trigger listed, in ladder order; the first can lead.
  const matches: NeedsAction[] = [];
  for (const trigger of thesis.triggers) {
    const sale = trigger.action === "EXIT" || trigger.action === "TRIM";
    if (!(sale && firedSinceFalseClose(trigger)) && !isPriceOrTimePredicate(trigger.predicate)) continue;
    const read = sale
      ? (t: typeof trigger, c: EvaluationContext) => ({ fires: firedSinceFalseClose(t) || conditionHolds(t, c) })
      : shouldFire;
    const result = read(trigger, {
      latestQuote: latestQuote ?? undefined,
      // During the session a "closes above $X" level is not true yet — it
      // waits for the close pass. Outside it, the last price IS a close.
      session: isMarketOpen(now) ? "INTRADAY" : undefined,
      thesis: {
        createdAt: thesis.createdAt,
        lastReviewedAt: thesis.lastReviewedAt ?? null,
      },
      now,
    });
    if (result.fires) {
      const action = (trigger.action as NeedsActionVerb) ?? "REVIEW";
      matches.push({
        kind: "TRIGGER_MATCHING_NOW",
        triggerId: trigger.id,
        action,
        predicateSummary: sentenceOf(trigger),
        livePrice: latestQuote?.price ?? null,
      });
    }
  }

  // 3) UNPROTECTED_GAIN: a held winner whose cumulative gain is meaningfully above what the tightest protective EXIT
  //    rung locks in, since a floor set at entry reflects entry-day information forever unless something forces an
  //    update. Slotted below the explicit trigger paths (a fired/matching trigger, often the floor itself firing, is
  //    the more specific work item). HOLDING only; needs avgCost + a live quote (graceful null degradation otherwise).
  const unprotected: NeedsAction | null =
    thesis.status === "HOLDING" && ladder?.isUnprotectedGain
      ? {
          kind: "UNPROTECTED_GAIN",
          unrealizedGainPct: ladder.gainPct,
          flooredGainPct: ladder.workingFloor?.flooredGainPct ?? null,
          unprotectedGapPct: ladder.unprotectedGapPct,
          hasTrail: ladder.hasTrail,
          floorSummary: ladder.workingFloor?.label ?? null,
        }
      : null;


  // 5) REVIEW_DUE: the review cadence elapsed or coming due within the next 24h. The look-ahead is load-bearing: the
  //    morning run fires once a day, but a review can come due at 09:30 ET the same day. Without it the morning agent
  //    skips that review as "future", then the trigger evaluator's cron fires later and spawns a redundant tactical run.
  // The cadence trigger on the resolved ladder is the authority: "review every N days", counted from the last actual
  // review. Only the review clock decides REVIEW_DUE (reviewDue). A day count from the buy or the event date is an
  // ordinary trigger: it fires through the evaluator and arrives as TRIGGER_FIRED.
  let due: NeedsAction | null = null;
  const clock = reviewDue(thesis, now);
  if (clock) {
    due = { kind: "REVIEW_DUE", daysOverdue: clock.daysOverdue };
  }

  // The lead, by the precedence above: a promoted stock; a declined sale; a
  // fire (a floor too far outranks a fired REVIEW); the first trigger true
  // now (a floor too far outranks it when it is a REVIEW); a floor too far;
  // an unprotected gain; a review due. With none, nothing to act on:
  // yesterday's thesis stands.
  const firstMatch = matches[0] ?? null;
  const lead =
    promoted ??
    declined ??
    (firedEntry ? (floorWork && leadFireIsReview ? floorWork : firedEntry) : null) ??
    (firstMatch ? (floorWork && firstMatch.kind === "TRIGGER_MATCHING_NOW" && firstMatch.action === "REVIEW" ? floorWork : firstMatch) : null) ??
    floorWork ??
    unprotected ??
    due;
  if (!lead) return [];
  const rest = [declined, promoted, firedEntry, ...matches, floorWork, unprotected, due].filter(
    (x): x is NeedsAction => x != null && x !== lead,
  );
  return [lead, ...rest];
}
