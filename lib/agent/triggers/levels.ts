/**
 * The trigger cascade — account → analyst → thesis, most-specific wins.
 *
 * > Canonical shape: docs/plans/TRIGGER_MODEL.md §5.5 (the cascade) and
 * > TRIGGER_LIFECYCLE.md §1 (the authority model). This module is the
 * > implementation of the analyst and account standing-rule layers.
 *
 * ## Level is WHERE a rung is stored, not a field on it
 *
 *   Thesis.triggers      → THESIS   (solid pill, editable)
 *   AgentConfig.triggers → ANALYST  (dotted pill, edit at the analyst)
 *   Account.triggers     → ACCOUNT  (dotted pill, edit in settings)
 *
 * The cascade bottoms out at ACCOUNT. The built-in rules are seeded onto
 * the account as ordinary editable rules (./seed-account), not a level.
 *
 * `Trigger.source` is a *different* axis (who authored the value) and is
 * deliberately not consulted here. Storing the level as a field would let
 * it drift from the record the rung actually lives on; deriving it cannot.
 *
 * ## Precedence
 *
 * By `triggerSlot` — `(slot, action)`, the kind of rule: the most specific
 * level with rungs of a kind owns that kind. "Exit if price below $60" from
 * the account and "$71" from the thesis are the same stop; the thesis wins
 * and the account rung is not shown twice. Within one level every rung
 * stays: a stock's two trims at two prices both fire (they stack, ./ops).
 *
 * The corollary the UI depends on: **deleting a thesis rung reveals the
 * inherited rung underneath it.** That is the (only) way to stop
 * overriding a level, and it needs no special "revert" affordance.
 *
 * ## Why this must serve the evaluator, not just the UI
 *
 * If `resolveLadder` only fed the thesis sheet, analyst and account rungs
 * would render beautifully and never fire — the 5-minute trigger-evaluator
 * reads the ladder to decide what fires. That is exactly the failure mode
 * the signal-side rungs are in today (docs/plans/TRIGGER_MODEL.md §4 grid
 * 1: "severed — P1-34", every news/earnings rung decorative). So the
 * evaluator resolves through this same function. A level that does not
 * reach the evaluator is a lie told in CSS.
 */

import { triggerSlot } from "./condition/slot";
import { fromPosition, readsThePosition, reviewClockDays, shapeOf, tightness } from "./condition";
import { protectiveExitCloseReason } from "./types";
import type { Trigger } from "./types";

/** Where a resolved rung is stored — most-specific first. */
export type TriggerLevel = "THESIS" | "ANALYST" | "ACCOUNT";

/**
 * Resolution order, most-specific → least. The array order IS the
 * precedence rule; `resolveLadder` walks it and first-claim-wins.
 */
export const LEVEL_PRECEDENCE: readonly TriggerLevel[] = [
  "THESIS",
  "ANALYST",
  "ACCOUNT",
];

/**
 * A rung plus the level it resolved from. `lastFiredAt` is already
 * overlaid from the per-thesis fire state for inherited rungs, so every
 * consumer (the evaluator's fire rule, popover "Fired …" line) reads the
 * same field regardless of level.
 */
export type ResolvedTrigger = Trigger & {
  level: TriggerLevel;
  /**
   * The rung is not stored at the level currently being VIEWED — it comes
   * from somewhere further down the cascade. Drives the dashed border and
   * the read-only popover.
   *
   * Relative to `viewLevel`, not to THESIS: on the analyst page an
   * ANALYST rung is the thing you own and an ACCOUNT rung is inherited,
   * while on a thesis both are inherited. Hardcoding THESIS here made the
   * account and analyst pages render their own rules dashed and
   * read-only — the exact opposite of their purpose.
   */
  inherited: boolean;
  /**
   * The rung this one displaced, if any — the next level down that had a
   * rung in the same bucket.
   *
   * Without this the cascade is only half legible: a dashed border tells
   * you about levels nothing has overridden, but an override looks
   * identical to a rule invented from scratch. On a thesis reviewing at
   * +20% from entry, nothing on screen says the account rule is +10% and
   * the analyst deliberately moved it. Surfaced in the popover.
   */
  overrides?: {
    level: TriggerLevel;
    predicate: Trigger["predicate"];
  };
};

export interface LadderLevels {
  /** `Thesis.triggers`. */
  thesis: Trigger[];
  /** `AgentConfig.triggers` — the analyst's standing rules. */
  analyst?: Trigger[];
  /** `Account.triggers` — account-wide standing rules. */
  account?: Trigger[];
  /**
   * `Thesis.triggerState` — per-thesis fire bookkeeping for rungs that
   * live on a SHARED record. An analyst rung fires per-thesis, but it is
   * stored once on the AgentConfig, so its `lastFiredAt` cannot be written
   * back onto the rung without stamping every thesis at once. This map
   * (triggerId → ISO timestamp) keeps that state where it belongs.
   *
   * THESIS-level rungs keep `lastFiredAt` inline as they always have —
   * they are not shared, and rewriting that history would be a migration
   * for no benefit.
   */
  triggerState?: Record<string, string | null | undefined>;
  /**
   * The same per-thesis bookkeeping for a filing trigger: the
   * filings an INHERITED rung has already fired on for this thesis.
   * Thesis-level rungs keep `firedFilings` inline.
   */
  firedFilingsState?: Record<string, string[] | undefined>;
  /** Same, for an inherited heads-up's report-date memory. */
  firedReportsState?: Record<string, string[] | undefined>;
  /** Same, for when a close last found an inherited rule false on this stock. */
  falseAtCloseState?: Record<string, string | undefined>;
  /**
   * Which level the caller is rendering FROM. Everything below it is
   * inherited; rungs at this level are owned and editable.
   *
   *   THESIS  (default) — the thesis sheet
   *   ANALYST — the analyst config's Triggers tab
   *   ACCOUNT — /settings/triggers
   *
   * Levels ABOVE the view are not passed in by those callers (there is no
   * thesis in scope on a settings page), so this only ever partitions
   * what was supplied.
   */
  viewLevel?: TriggerLevel;
  /**
   * The thesis's state, for gating position-scoped predicates.
   *
   * the move from our entry and the trail measure off an open
   * position's avgCost / peak, so on a WATCHING or PROMOTED thesis they
   * evaluate false forever. Those rungs live on the ACCOUNT (where there
   * is no per-thesis state), so the gate belongs here —
   * otherwise every watchlist thesis renders a trail rung that can never
   * fire. Omit ⇒ no gating (settings surfaces, which have no thesis).
   */
  state?: "HELD" | "WATCHING" | "PROMOTED";
  /**
   * "LONG" | "SHORT" | null. Only used to decide which of two triggers in
   * the same bucket is the tighter protection — see
   * `protectiveTightestFirst`. Absent behaves as LONG, the overwhelming
   * default, and on a thesis with no duplicate buckets it changes nothing.
   */
  direction?: string | null;
}

/**
 * The review clock, counted from the last review: a repeat whose action is Review. The one definition: the ladder,
 * `reviewDue`, the REVIEW_DUE situation and the review cadence (`resolvedCadenceDays`) all read it. "Sell every 30
 * days" is a sale, never the clock.
 */
export function isReviewClock(t: { action?: string | null; predicate: unknown } | null | undefined): boolean {
  if (t?.action !== "REVIEW") return false;
  const w = shapeOf(t.predicate);
  return w != null && reviewClockDays(w) != null;
}

/**
 * A condition measured from an open position (our entry, the high since we bought) is inert without one.
 * A rule above the stock reading our position in any way (days since the buy, or inside an "and") doesn't
 * apply to a stock we don't own either; the stock's own are read as stored.
 */
function measuresOffPosition(t: Trigger, level: TriggerLevel): boolean {
  const w = shapeOf(t.predicate);
  return w != null && (level === "THESIS" ? fromPosition(w) : readsThePosition(w));
}
// Actions that operate on a position. A rung with one of these on a thesis
// we don't hold is not a decision, it is a spawn: the account's ±7% scale-in
// rules are move-from-a-close, so the predicate gate above let them through
// onto WATCHING rows, and on 2026-09-03 five of eight tactical runs were
// "scale in" on names with no position (HPE, RARE, PLTR, NOW; two of them
// were then retired by an agent that had been asked to add). A sale (EXIT)
// too: there is nothing to sell. A watch ends on its own Stop watching line.
const POSITION_SCOPED_ACTIONS = new Set(["ADD", "TRIM", "EXIT"]);

/**
 * Order the triggers WITHIN one level so that, when two of them land in the
 * same bucket, the tightest protective one comes first: the one the ladder
 * lists first and the ratchet (./ratchet) weighs an agent's edit against.
 *
 * The hazard this closed: two floors on one thesis — "sell below $500" and a
 * stale "sell below $100" — once had exactly one survive resolution, and it
 * was whichever came first in the array. Both now stay (a stock's rungs of a
 * kind stack); the tightest is still read first.
 *
 * Only STOP-classified EXITs are reordered (`protectiveExitCloseReason` —
 * the same classifier the ratchet gate uses, so "protective" means one thing
 * in both places). Everything else keeps array order, because for a target
 * or a review there is no safe direction to prefer and reordering would
 * change behaviour for no reason.
 *
 * Stable: equal-priority triggers keep their relative order.
 */
export function protectiveTightestFirst(
  triggers: Trigger[],
  direction: string | null | undefined,
): Trigger[] {
  const isLong = direction !== "SHORT";
  const rank = (t: Trigger): number | null => {
    if (t.action !== "EXIT") return null;
    if (protectiveExitCloseReason(t.predicate, direction ?? null) !== "STOP") {
      return null;
    }
    // A higher floor on a long (lower ceiling on a short) is hit sooner; so is a smaller give-back.
    const w = shapeOf(t.predicate);
    return w == null ? null : tightness(w, isLong);
  };

  // Reorder WITHIN each bucket only, and leave the buckets themselves in
  // first-appearance order. A global sort would be wrong twice over: it
  // can't produce a valid comparator across ranked and unranked triggers,
  // and it would shuffle unrelated triggers for no reason.
  const groups = new Map<string, Trigger[]>();
  for (const t of triggers) {
    const bucket = triggerSlot(t);
    const g = groups.get(bucket);
    if (g) g.push(t);
    else groups.set(bucket, [t]);
  }
  const out: Trigger[] = [];
  for (const group of groups.values()) {
    if (group.length === 1) {
      out.push(group[0]);
      continue;
    }
    out.push(
      ...group
        .map((t, i) => ({ t, i, r: rank(t) }))
        .sort((a, b) =>
          a.r != null && b.r != null && a.r !== b.r ? a.r - b.r : a.i - b.i,
        )
        .map((x) => x.t),
    );
  }
  return out;
}

/**
 * Resolve the levels into the one ladder that is actually in force.
 *
 * Pure. Returns a fresh array, most-specific level first; consumers that
 * care about presentation order (the sheet groups by action) re-sort.
 */
export function resolveLadder(input: LadderLevels): ResolvedTrigger[] {
  const order = (ts: Trigger[]) => protectiveTightestFirst(ts, input.direction);
  const byLevel: Record<TriggerLevel, Trigger[]> = {
    THESIS: order(input.thesis ?? []),
    ANALYST: order(input.analyst ?? []),
    ACCOUNT: order(input.account ?? []),
  };

  // Bucket → the level that owns it: the first level with a rung of that kind.
  const claimed = new Map<string, TriggerLevel>();
  const out: ResolvedTrigger[] = [];
  // Bucket → the winning rung's index in `out`, so a later (lower) level
  // can record itself as the thing that rung overrode.
  const winnerIndexByBucket = new Map<string, number>();

  const dropPositionScoped = input.state != null && input.state !== "HELD";

  // W1 (DAV-216): review cadence is OPT-IN for watch items. A WATCHING
  // thesis is reviewed iff it carries its own cadence rung — it does not
  // inherit the analyst/account clock. This is what makes a "soft watch"
  // (wakes on events, costs no review attention) representable at all;
  // before this gate the account's 7d floor put every watch item on a
  // clock the moment it was minted (docs/plans/WATCHLIST_STATES.md §3).
  //
  // Scope, deliberately narrow:
  //   - WATCHING only. HELD always inherits — a position must never
  //     silently drop off the review clock. PROMOTED keeps inheriting
  //     too: it is awaiting a decide-today and going quiet would bury it.
  //   - Inherited levels only. A thesis-level cadence rung is the opt-in
  //     and always survives.
  //   - `state` is only passed by thesis-scoped callers, so the settings
  //     pages (no thesis in scope) still render account/analyst cadence
  //     rules normally.
  //
  // A thesis-level cadence added on a WATCHING row is therefore always a
  // real trigger, never "already in force from the account".
  const dropInheritedCadence = input.state === "WATCHING";

  for (const level of LEVEL_PRECEDENCE) {
    for (const t of byLevel[level]) {
      if (
        dropPositionScoped &&
        (measuresOffPosition(t, level) || POSITION_SCOPED_ACTIONS.has(t.action))
      ) {
        continue;
      }
      // A Stop watching line ends a watch; on a holding there is none to end.
      if (input.state === "HELD" && t.action === "STOP_WATCHING") continue;
      // Only the review CLOCK is opt-in on a watch. A day count from the
      // thesis's event date ("review 10 days before the FDA decision") is
      // an event wake, and a watched stock is exactly where it matters
      // (DAV-290: MIRM, 8 days from its date, never woke). A count from the
      // buy is false with no position, so it is harmless either way.
      if (
        dropInheritedCadence &&
        isReviewClock(t) &&
        level !== "THESIS"
      ) {
        continue;
      }
      const bucket = triggerSlot(t);
      // First level to claim a bucket owns it; its own rungs of that kind all stay (they stack).
      const owner = claimed.get(bucket);
      if (owner !== undefined && owner !== level) {
        // Losing rung: annotate the winner with what it displaced, but
        // only the FIRST one found — "overrides the analyst rule" is what
        // the reader needs, not the whole chain down to the account.
        const winnerIdx = winnerIndexByBucket.get(bucket);
        if (winnerIdx != null && out[winnerIdx].overrides === undefined) {
          out[winnerIdx].overrides = { level, predicate: t.predicate };
        }
        continue;
      }
      if (owner === undefined) {
        claimed.set(bucket, level);
        winnerIndexByBucket.set(bucket, out.length);
      }

      const inherited = level !== (input.viewLevel ?? "THESIS");
      // Inherited rungs read fire state from the per-thesis map; thesis
      // rungs keep theirs inline. `?? undefined` because the map stores
      // null for "never fired" and the Trigger type wants the field absent.
      const lastFiredAt = inherited
        ? (input.triggerState?.[t.id] ?? undefined)
        : t.lastFiredAt;

      const firedFilings = inherited ? input.firedFilingsState?.[t.id] : t.firedFilings;
      const firedReports = inherited ? input.firedReportsState?.[t.id] : t.firedReports;
      const falseAtCloseAt = inherited ? input.falseAtCloseState?.[t.id] : t.falseAtCloseAt;

      out.push({
        ...t,
        lastFiredAt: lastFiredAt ?? undefined,
        ...(firedFilings?.length ? { firedFilings } : {}),
        ...(firedReports?.length ? { firedReports } : {}),
        ...(falseAtCloseAt ? { falseAtCloseAt } : {}),
        level,
        inherited,
      });
    }
  }

  return out;
}

/**
 * Split fired rungs by where their fire bookkeeping lives: rungs
 * stored on the thesis stamp `lastFiredAt` inline, inherited rungs stamp
 * into the thesis's `triggerState` map.
 *
 * Pure, and here rather than in the evaluator so it can be tested without
 * standing up Inngest — getting this partition wrong silently mis-files a
 * fire, which shows up as a rung that re-fires or one that goes quiet.
 */
export function splitFiresByLevel(fires: ResolvedTrigger[]): {
  firedTriggerIds: string[];
  firedInheritedTriggerIds: string[];
} {
  return {
    firedTriggerIds: fires.filter((t) => !t.inherited).map((t) => t.id),
    firedInheritedTriggerIds: fires.filter((t) => t.inherited).map((t) => t.id),
  };
}
