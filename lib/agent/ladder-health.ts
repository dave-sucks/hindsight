/**
 * ladder-health.ts — pure "does this holding's trigger ladder still reflect
 * its gain?" math (Game Plan PR-B — docs/plans/THESIS_GAME_PLAN.md §6 row B).
 *
 * The motivating failure is the IONS autopsy (§1 of the plan): bought $73.83
 * with a $65 floor set on day one, ran +17% over a month, got three
 * consecutive "Reviewed — no changes" daily reviews, then crashed −24% in one
 * day and fired the day-one floor at $64.80 — a LOSS on a trade that was up
 * 17%. Every pipeline piece worked; what failed is that no level was ever
 * re-earned. This module computes, per HOLDING thesis, the compact
 * ladder-health block the agent consumes without deriving:
 *
 *   - gain % from entry (position avgCost vs current price, direction-aware)
 *   - what the floor locks in — the tightest protective EXIT rung expressed
 *     as a % vs entry ("floor locks +5.2%" / "floor is −12% BELOW entry")
 *   - whether a trail EXIT exists
 *   - the nearest forward rung + its distance from the current price
 *   - days since the ladder was last edited (caller supplies the timestamp)
 *   - the floor still able to sell (a fired floor the price is still past is spent)
 *   - the UNPROTECTED_GAIN flag: up by the playbook's floor width, and the
 *     working floor would give back more than that width
 *
 * Shared by needs-action.ts (the UNPROTECTED_GAIN attention flag) and
 * resolved-thesis.ts (surfacing the block on every HOLDING row in
 * get_theses). No I/O — pure + unit-tested.
 *
 * What counts as PROTECTION (a floor):
 *   An EXIT-action rung that deterministically fires on the losing side of
 *   the current price:
 *     - price below a level (LONG) / above a level (SHORT)
 *     - trail % — floor = peak × (1 ∓ pct/100), where peak is
 *       the water-mark-corrected Position.peakPrice (see below)
 *     - move-from-entry % — floor = avgCost × (1 ∓ pct/100); the plan
 *       names only the first two, but a drawdown-from-entry EXIT locks a
 *       floor by the same semantics, so it counts
 *   TRIM / REVIEW rungs do NOT count — a partial trim or a
 *   proposal-to-move-the-stop doesn't lock the gain. Predicates nested in an
 *   OR count (any branch fires alone); predicates inside an AND don't (the
 *   level alone doesn't guarantee the exit).
 *
 * Trail floor peak source: Position.peakPrice is raised by the five-minute
 * trigger check, so it can lag the live quote. The trail's enforceable floor
 * only ever ratchets toward the live price, so we use the water-mark-corrected
 * value — LONG: max(peakPrice, currentPrice); SHORT: min(peakPrice,
 * currentPrice) — falling back to currentPrice when peakPrice is null.
 *
 * SHORT positions are fully handled: gain math inverts (avgCost vs price),
 * the protective side flips (price-above), and the trail uses the low-water
 * mark — mirroring lib/agent/triggers/evaluate.ts.
 */

import { trailFireLevel } from "@/lib/agent/triggers/trail";
import type { Trigger } from "@/lib/agent/triggers/types";
import { isCloseSaleLine } from "@/lib/agent/triggers/condition/slot";
import { conditionSentence, firedSinceFalseClose, isGroup, levelOf, shapeOf, type When } from "@/lib/agent/triggers/condition";

// ─── Tunable constants ───────────────────────────────────────────────────────

/**
 * The floor width a winner is held to when its playbook names none: a short
 * trade's 8%. A winner is flagged once it is up by its playbook's floor width
 * and its floor would give back more than that width (expert review 3.5-6): a
 * compounder's 15% room is not flagged at up 10%, and a trade's 8% is. A
 * missing floor is treated as −infinity, so any gain at the width with no
 * working floor always flags.
 */
export const DEFAULT_FLOOR_WIDTH_PCT = 8;

// ─── Public types ─────────────────────────────────────────────────────────────

export interface LadderFloor {
  triggerId: string;
  /** Price at which the protective EXIT fires. */
  price: number;
  /**
   * % gain vs avgCost locked in if the floor fires. Negative = the floor
   * sits BELOW entry (firing it turns the winner into a loss — the IONS
   * shape).
   */
  flooredGainPct: number;
  /** True when this floor is a give-back off the high (a trail). */
  isTrail: boolean;
  /** The floor in words, e.g. "below $65" or "below 8% from the high of $86.24 → $79.34". */
  label: string;
}

/** A floor that fired and the price is still past: it sells nothing more until a close back above it. */
export interface SpentFloor {
  triggerId: string;
  price: number;
  label: string;
  /** When it fired, ISO. */
  firedAt: string;
}

export interface LadderRung {
  triggerId: string;
  action: string;
  /** Price at which the rung fires. */
  price: number;
  /**
   * Signed % move from the current price to the rung's fire price
   * (positive = above current, negative = below).
   */
  distancePct: number;
  /** The rung in words, e.g. "above $455". */
  label: string;
}

export interface LadderHealth {
  /** Unrealized gain % from entry, direction-aware (positive = winning). */
  gainPct: number;
  /**
   * The tightest protective EXIT rung, spent or not (the declined-sale read
   * asks whether the price is still past it). Null = NO floor at all.
   */
  floor: LadderFloor | null;
  /**
   * The tightest protective EXIT rung still able to sell: not one that fired
   * with the price still past it. Null = no working floor (expert review 3.5-1).
   */
  workingFloor: LadderFloor | null;
  /** The floors that fired and the price is still past, tightest first. */
  spentFloors: SpentFloor[];
  /** floor?.flooredGainPct surfaced flat for the agent. Null = no floor. */
  flooredGainPct: number | null;
  /** True when a trail (a give-back off the high) sells (mechanical ratchet on). */
  hasTrail: boolean;
  /** The nearest not-yet-matching price rung (any action), by |distance|. */
  nearestRung: LadderRung | null;
  /**
   * Whole days since the trigger ladder was last edited (CREATED or a
   * ladder-touching UPDATED audit row — see isLadderEditUpdate). Null when
   * the caller couldn't cheaply resolve it.
   */
  daysSinceLadderEdit: number | null;
  /** gainPct − the working floor's locked gain. Null when there is no working floor (gap is unbounded). */
  unprotectedGapPct: number | null;
  /**
   * THE IONS DETECTOR: gain ≥ the playbook's floor width AND the working
   * floor gives back more than that width (no working floor = −infinity →
   * always flags once the gain reaches the width).
   */
  isUnprotectedGain: boolean;
  /** One-line agent-readable rollup of everything above. */
  summary: string;
}

// ─── Rung extraction ──────────────────────────────────────────────────────────

interface ExtractedRung {
  /** Direction of price travel that makes the predicate fire. */
  firesWhen: "RISES" | "FALLS";
  price: number;
  isTrail: boolean;
  label: string;
}

const fmtUsd = (x: number) => `$${x.toFixed(2)}`;
const fmtPct = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(1)}%`;

/**
 * The fixed price levels a condition fires at: a typed price, a % from our
 * entry, a give-back off the high. Skips two conditions (a level inside one
 * doesn't fire by itself, so it neither protects nor counts as a rung).
 * Anything with no one price (an average, a day's move, a date) yields nothing.
 */
function extractPriceRungs(w: When, ctx: { isLong: boolean; avgCost: number; peak: number }): ExtractedRung[] {
  if (isGroup(w)) return [];
  const level = levelOf(w);
  if (level) {
    return [{ firesWhen: level.above ? "RISES" : "FALLS", price: level.value, isTrail: false, label: conditionSentence(w) }];
  }
  if (w.value == null || (w.is !== "above" && w.is !== "below")) return [];
  if (w.variable === "entry") {
    // Up fires when the position GAINS the % (a LONG's price rises, a SHORT's
    // falls); down when it loses it. Either way the level is avg×(1+%) when
    // firing needs a higher price, and avg×(1−%) when it needs a lower one.
    const priceRises = ctx.isLong === (w.is === "above");
    const price = priceRises ? ctx.avgCost * (1 + w.value / 100) : ctx.avgCost * (1 - w.value / 100);
    return [{ firesWhen: priceRises ? "RISES" : "FALLS", price, isTrail: false, label: `${conditionSentence(w)} → ${fmtUsd(price)}` }];
  }
  if (w.variable === "peak") {
    // LONG: the give-back below the high; SHORT: above the low.
    const price = trailFireLevel(w.value, ctx);
    if (price == null) return [];
    return [{ firesWhen: ctx.isLong ? "FALLS" : "RISES", price, isTrail: true, label: `below ${w.value}% from the high of ${fmtUsd(ctx.peak)} → ${fmtUsd(price)}` }];
  }
  return [];
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Compute the ladder-health block for a held position. Returns null when the
 * inputs can't support the math (no valid avgCost or current price) — the
 * caller treats null as "no block to surface, no UNPROTECTED_GAIN flag"
 * (graceful degradation, same contract as computeWinnerSignal).
 */
export function computeLadderHealth(opts: {
  direction: string | null | undefined;
  avgCost: number | null | undefined;
  currentPrice: number | null | undefined;
  /** Position.peakPrice (high-water LONG / low-water SHORT); null → falls back to currentPrice. */
  peakPrice?: number | null;
  triggers: Trigger[];
  /** When the ladder was last edited; null → daysSinceLadderEdit omitted. */
  lastLadderEditAt?: Date | null;
  /** The analyst's widest stop, %; null or omitted → DEFAULT_FLOOR_WIDTH_PCT. */
  floorWidthPct?: number | null;
  now: Date;
}): LadderHealth | null {
  const { direction, avgCost, currentPrice, peakPrice, triggers, lastLadderEditAt, now } =
    opts;
  const widthPct = opts.floorWidthPct != null && opts.floorWidthPct > 0 ? opts.floorWidthPct : DEFAULT_FLOOR_WIDTH_PCT;
  if (avgCost == null || avgCost <= 0) return null;
  if (currentPrice == null || currentPrice <= 0) return null;

  const isLong = direction !== "SHORT";
  const gainPct = isLong
    ? ((currentPrice - avgCost) / avgCost) * 100
    : ((avgCost - currentPrice) / avgCost) * 100;

  // Water-mark-corrected peak (see header): the stored peak is hourly and can
  // lag; the enforceable trail floor only ratchets toward the live price.
  const rawPeak =
    peakPrice != null && peakPrice > 0 ? peakPrice : currentPrice;
  const peak = isLong
    ? Math.max(rawPeak, currentPrice)
    : Math.min(rawPeak, currentPrice);

  const ctx = { isLong, avgCost, peak };
  const protectiveSide: ExtractedRung["firesWhen"] = isLong ? "FALLS" : "RISES";

  // ── Floors: EXIT rungs on the protective side, tightest (max locked gain) wins.
  // One that fired with the price still past it is spent: it sells nothing
  // more until a close back on the other side (the trigger check's rule), so
  // it is no working floor (NVDA, Dec 1: its $148 floor 28% under cost had
  // fired, and the stock read as protected).
  let floor: LadderFloor | null = null;
  let workingFloor: LadderFloor | null = null;
  const spentFloors: SpentFloor[] = [];
  let hasTrail = false;
  for (const trigger of triggers) {
    if (trigger.action !== "EXIT") continue;
    // The sale on the close (a breakout's pivot, the playbook's failure line) is no floor: it waits for the close,
    // the agent decides it, and the floor under it is what a loss is measured to (the second read of #1320).
    if (isCloseSaleLine(trigger)) continue;
    const w = shapeOf(trigger.predicate);
    for (const rung of w ? extractPriceRungs(w, ctx) : []) {
      if (rung.firesWhen !== protectiveSide) continue; // take-profit side, not a floor
      if (rung.isTrail) hasTrail = true;
      const flooredGainPct = isLong
        ? ((rung.price - avgCost) / avgCost) * 100
        : ((avgCost - rung.price) / avgCost) * 100;
      const candidate = { triggerId: trigger.id, price: rung.price, flooredGainPct, isTrail: rung.isTrail, label: rung.label };
      if (floor == null || flooredGainPct > floor.flooredGainPct) floor = candidate;
      const passed = isLong ? currentPrice <= rung.price : currentPrice >= rung.price;
      if (passed && firedSinceFalseClose(trigger)) {
        spentFloors.push({ triggerId: trigger.id, price: rung.price, label: rung.label, firedAt: trigger.lastFiredAt! });
        continue;
      }
      if (workingFloor == null || flooredGainPct > workingFloor.flooredGainPct) workingFloor = candidate;
    }
  }
  spentFloors.sort((a, b) => (isLong ? b.price - a.price : a.price - b.price));

  // ── Nearest forward rung: any action, any side, not currently matching
  let nearestRung: LadderRung | null = null;
  for (const trigger of triggers) {
    const w = shapeOf(trigger.predicate);
    for (const rung of w ? extractPriceRungs(w, ctx) : []) {
      const forward =
        rung.firesWhen === "RISES"
          ? rung.price > currentPrice
          : rung.price < currentPrice;
      if (!forward) continue; // already matching (or exactly at) → not forward
      const distancePct = ((rung.price - currentPrice) / currentPrice) * 100;
      if (
        nearestRung == null ||
        Math.abs(distancePct) < Math.abs(nearestRung.distancePct)
      ) {
        nearestRung = {
          triggerId: trigger.id,
          action: trigger.action,
          price: rung.price,
          distancePct,
          label: rung.label,
        };
      }
    }
  }

  // ── Days since last ladder edit
  const daysSinceLadderEdit =
    lastLadderEditAt != null
      ? Math.max(
          0,
          Math.floor((now.getTime() - lastLadderEditAt.getTime()) / 86_400_000),
        )
      : null;

  // ── The IONS detector, against the working floor and the playbook's width
  const flooredGainPct = floor?.flooredGainPct ?? null;
  const workingGainPct = workingFloor?.flooredGainPct ?? null;
  const unprotectedGapPct =
    workingGainPct != null ? gainPct - workingGainPct : null;
  const isUnprotectedGain =
    gainPct >= widthPct &&
    // No working floor = −infinity: always unprotected once the gain qualifies.
    (unprotectedGapPct == null || unprotectedGapPct > widthPct);

  // ── One-line rollup
  const parts: string[] = [
    `${fmtPct(gainPct)} from entry (${fmtUsd(avgCost)} → ${fmtUsd(currentPrice)})`,
    floor
      ? `floor locks ${fmtPct(floor.flooredGainPct)}${floor.flooredGainPct < 0 ? " (BELOW entry)" : ""} — ${floor.label}`
      : "NO FLOOR — no protective EXIT rung",
    ...(floor && !workingFloor ? ["NO WORKING FLOOR — every floor fired and the price is still past it"] : []),
    hasTrail ? "trail on" : "no trail",
    nearestRung
      ? `next rung ${nearestRung.action} ${nearestRung.label} @ ${fmtUsd(nearestRung.price)} (${fmtPct(nearestRung.distancePct)} away)`
      : "no forward rungs",
  ];
  if (daysSinceLadderEdit != null) {
    parts.push(`ladder last edited ${daysSinceLadderEdit}d ago`);
  }
  if (isUnprotectedGain) {
    parts.push(
      `UNPROTECTED GAIN — up ${fmtPct(gainPct)} but the floor locks ${
        workingGainPct != null ? fmtPct(workingGainPct) : "NOTHING"
      }; raise the floor (or attest why not)`,
    );
  }

  return {
    gainPct,
    floor,
    workingFloor,
    spentFloors,
    flooredGainPct,
    hasTrail,
    nearestRung,
    daysSinceLadderEdit,
    unprotectedGapPct,
    isUnprotectedGain,
    summary: parts.join("; "),
  };
}

// ─── Ladder-edit detection (for the "days since last edit" scan) ─────────────

/**
 * fieldChanges keys that mark a ThesisUpdate row as a LADDER edit:
 *   - "triggerOps" — the trigger ops the caller sent (agent or principal)
 *   - "triggers"   — legacy rows, from before ops (a full-array diff)
 *   - "fireMode"   — legacy principal fire-mode rows
 *   - "stopLoss"   — legacy rows: stop moves synced from a level edit, from
 *                    before the level columns went (2026-11-16)
 * Deliberately EXCLUDES legacy "targetPrice" rows (a target move was a plan change, not
 * protection work) and "source" (stamped on every principal edit, ladder or
 * not). Principal UI edits that touch only a non-stop rung value write none
 * of these keys — the metric then errs toward "stale," which fails safe
 * (extra attention, never missed attention).
 */
const LADDER_EDIT_FIELD_KEYS = ["triggerOps", "triggers", "fireMode", "stopLoss"] as const;

/**
 * Is this ThesisUpdate row a ladder edit? CREATED rows count (the ladder is
 * born with the thesis); UPDATED rows count when fieldChanges touches a
 * ladder key. TRIGGER_FIRED / REVIEWED / proposal rows never count — a fire
 * or a rubber-stamp review is exactly what this metric must NOT reset on.
 */
export function isLadderEditUpdate(type: string, fieldChanges: unknown): boolean {
  if (type === "CREATED") return true;
  if (type !== "UPDATED") return false;
  if (fieldChanges == null || typeof fieldChanges !== "object") return false;
  const fc = fieldChanges as Record<string, unknown>;
  return LADDER_EDIT_FIELD_KEYS.some((k) => fc[k] != null);
}
