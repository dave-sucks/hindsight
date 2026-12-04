/**
 * Protective-level ratchet — the one-way rule for safety lines on held
 * stocks, as code instead of prose.
 *
 * The 2026-08-16 standing ruling (docs/plans/FIX_ROADMAP.md → "Standing
 * ruling"): an analyst may RAISE/tighten a protective level; it may never
 * lower, widen, or delete one, and never slow one down: an Auto-sell
 * may not become one that asks the analyst, and one that asks now may not
 * wait for the next morning. Lowering a line is the principal's manual act
 * — thesis sheet or reject dialog.
 *
 * Why this exists as a hard gate and not an instruction: on 2026-08-18 an
 * analyst that had raised MU's sell-if-below floor to $948 at 8:02 AM
 * lowered the same floor to $814 at 10:55 — below what we paid for the
 * stock — while two MU sell proposals from the $948 breach sat awaiting
 * approval. The analyst had been told the rule and broke it anyway
 * (DAV-185, run review 2026-08-18). Rules about what an agent may write
 * belong in the tool layer, not the prompt layer.
 *
 * What counts as protective here: an EXIT rung whose close reason resolves
 * to STOP (`protectiveExitCloseReason` in ./types) — the hard floors, the
 * trailing give-back rungs, the gain locks, the adverse daily-move exits.
 * Profit targets (TARGET-classified exits) and REVIEW rungs are not gated;
 * neither are judgment rungs (earnings, signals, composites).
 *
 * The comparison runs on the EFFECTIVE ladder — thesis rungs resolved over
 * the inherited analyst/account/default rungs — on both sides, so it catches
 * the sneaky version of lowering: removing a thesis override so a weaker
 * inherited value shows through.
 *
 * A stop that fired and whose sale the owner declined or let expire no longer
 * guards (expert review 1.11-7, Dec 3 2026): the owner chose to keep the
 * holding, and a line the price is already under protects nothing. An agent
 * may replace it with a stop under today's price (`declinedStops` names them;
 * the save reads the sales). A working stop still only moves up, and nothing
 * moves while a sale on the stock waits for the owner.
 *
 * Pure module — no DB, no context. Run per trigger op by
 * lib/agent/triggers/ops.ts for agent edits only; the principal's edits
 * (the trigger popover, lib/actions/level-triggers.ts) deliberately do NOT
 * run this gate.
 */

import { triggerSlot } from "./condition/slot";
import { conditionsOf, loosens, sentenceOf, shapeOf } from "./condition";
import { protectiveExitCloseReason } from "./types";
import { FIRE_MODE_SPEED, fireModeLabel, fireModeOf } from "./fire-mode";
import { distanceWords } from "./distance";
import { typedPriceOf } from "./price-levels";
import type { Trigger } from "./types";
import type { When } from "@/lib/agent/triggers/condition";

export type RatchetViolation = {
  bucket: string;
  reason: "REMOVED" | "LOWERED" | "FIREMODE_DEMOTED";
  /** The stop fired and its sale was declined or let expire: it may be replaced with one under today's price. */
  declined?: boolean;
  /** The protective rung that was in force before the update. */
  before: Trigger;
  /** The rung now occupying the bucket, when one survives. */
  after?: Trigger;
};

/**
 * The `before` side reads Thesis.triggers RAW from the DB (the tool casts,
 * it doesn't re-validate), and legacy rows can be malformed — that's why
 * parseTriggersResilient exists. A rung this gate can't classify must not
 * crash the gate (which would block every update on that thesis); it just
 * isn't protected by it.
 */
function isWellFormed(t: Trigger | null | undefined): t is Trigger {
  return (
    !!t &&
    typeof t === "object" &&
    typeof t.action === "string" &&
    shapeOf(t.predicate) != null
  );
}

/**
 * First-claim-wins bucket resolution, thesis rungs over inherited — the
 * same precedence resolveLadder applies, without the presentation fields.
 */
function effectiveByBucket(
  thesis: Trigger[],
  inherited: Trigger[],
): Map<string, Trigger> {
  const out = new Map<string, Trigger>();
  for (const t of [...thesis, ...inherited]) {
    if (!isWellFormed(t)) continue;
    const bucket = triggerSlot(t);
    if (!out.has(bucket)) out.set(bucket, t);
  }
  return out;
}

function isProtectiveStop(t: Trigger, direction: string | null): boolean {
  return (
    t.action === "EXIT" &&
    protectiveExitCloseReason(t.predicate, direction) === "STOP"
  );
}

/**
 * Does `next` protect LESS than `prev`? Same bucket ⇒ the same rule at a new
 * value (triggerSlot only merges different rules for a buy, which is never a
 * STOP). A floor moved away from the price, a wider give-back or drawdown,
 * waiting for the close, arming later or a wider range multiple each protect
 * less; the catalog says which (./condition/rules `loosens`).
 */
function weakens(prev: When, next: When): boolean {
  const a = shapeOf(prev);
  const b = shapeOf(next);
  return a != null && b != null && loosens(a, b);
}

/**
 * Every way the proposed trigger list weakens the protection that is
 * currently in force on a held stock. Empty array = the edit is legal.
 *
 * `before`/`after` are the THESIS-stored rungs before and after one op;
 * `inherited` is the resolved analyst/account/default ladder, identical on
 * both sides.
 */
export function protectiveRatchetViolations(args: {
  direction: string | null;
  before: Trigger[];
  after: Trigger[];
  inherited: Trigger[];
  /** The stock's own stops that no longer guard (`declinedStops`): each may be lowered to a stop under `price`. */
  declined?: ReadonlySet<string>;
  /** Today's price, which a replacing stop must sit under. */
  price?: number | null;
}): RatchetViolation[] {
  const beforeEff = effectiveByBucket(args.before, args.inherited);
  const afterEff = effectiveByBucket(args.after, args.inherited);
  const out: RatchetViolation[] = [];

  for (const [bucket, prev] of beforeEff) {
    if (!isProtectiveStop(prev, args.direction)) continue;
    const next = afterEff.get(bucket);
    const declined = args.declined?.has(prev.id) ? { declined: true } : {};
    if (!next) {
      out.push({ bucket, reason: "REMOVED", before: prev, ...declined });
      continue;
    }
    if (weakens(prev.predicate, next.predicate) && !(declined.declined && underPrice(next, args.price))) {
      out.push({ bucket, reason: "LOWERED", before: prev, after: next, ...declined });
      continue;
    }
    if (FIRE_MODE_SPEED[fireModeOf(next)] < FIRE_MODE_SPEED[fireModeOf(prev)]) {
      out.push({ bucket, reason: "FIREMODE_DEMOTED", before: prev, after: next });
    }
  }
  return out;
}

/** A replacing stop sits under today's price: a line at or above it would fire at once. A line with no typed price (an average) says its own distance. */
function underPrice(t: Trigger, price: number | null | undefined): boolean {
  const line = typedPriceOf(t);
  return line == null || price == null || !(price > 0) || line < price;
}

/** A sale on the stock, as the save reads it for `declinedStops`. */
export interface StockSale {
  status: string;
  /** The triggers a fire's proposal answers; empty on a sale an agent proposed on its own. */
  triggerIds: readonly string[];
  createdAt: Date | string;
}

/** A proposal made in the minute before its trigger's fire was stamped still answers that fire. */
const FIRE_SLACK_MS = 60_000;

/**
 * The stock's own stops that no longer guard (expert review 1.11-7): each fired, no close has found it false
 * since (so it is not working again), and a sale proposed since its fire, its own or one an agent proposed, was
 * declined (REJECTED) or let expire (EXPIRED). None while a sale on the stock waits for the owner. Pure.
 */
export function declinedStops(stored: Trigger[], sales: readonly StockSale[], direction: string | null): Set<string> {
  const out = new Set<string>();
  if (sales.some((s) => s.status === "AWAITING_APPROVAL")) return out;
  for (const t of stored) {
    if (!isWellFormed(t) || !isProtectiveStop(t, direction) || !t.lastFiredAt) continue;
    const fired = Date.parse(t.lastFiredAt);
    if (!Number.isFinite(fired)) continue;
    if (t.falseAtCloseAt && Date.parse(t.falseAtCloseAt) > fired) continue;
    const answered = sales.some(
      (s) =>
        (s.status === "REJECTED" || s.status === "EXPIRED") &&
        new Date(s.createdAt).getTime() >= fired - FIRE_SLACK_MS &&
        (s.triggerIds.length === 0 || s.triggerIds.includes(t.id)),
    );
    if (answered) out.add(t.id);
  }
  return out;
}

/** Plain-language name for a protective rung, for refusal messages: "Sell if below $65". */
export function describeProtectiveRung(t: Trigger): string {
  return sentenceOf(t);
}

/** "Mon DD", Eastern: the day a trigger fired. */
const firedDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

/**
 * Where the floor stands, in numbers: " It is 50.6% above the price and fired Nov 13." Empty with no price to
 * read it against, or a floor that isn't at a typed price (an average, a trail): its sentence says it.
 */
function floorNumbers(t: Trigger, price: number | null | undefined): string {
  const line = typedPriceOf(t);
  if (line == null || price == null || price <= 0) return "";
  return ` It is ${distanceWords(line, price)}${t.lastFiredAt ? ` and fired ${firedDay(t.lastFiredAt)}` : ""}.`;
}

/** What the agent may do instead, in every refusal: the owner's rule stays, the agent's view goes in its note or a sale. */
const NEXT_MOVE = "If you'd set it elsewhere, keep it and give the price you'd suggest in your note; if it's time to sell, propose the sale.";

/**
 * One refusal line per violation: the rule (only the owner lowers a floor on a stock we own), where the floor
 * stands against the price, and the next move. NVDA, IOT, MU and PLTR in Nov 2026: seven tries to lower a floor
 * the price had already passed were told only that the edit "weakens the protection".
 */
export function describeRatchetViolation(v: RatchetViolation, at: { price?: number | null } = {}): string {
  const rung = describeProtectiveRung(v.before);
  const numbers = floorNumbers(v.before, at.price);
  const today = at.price != null && at.price > 0 ? ` ($${at.price.toFixed(2)})` : "";
  if (v.declined && v.reason === "REMOVED") {
    return `"${rung}" fired and the owner declined or let expire its sale, so it no longer guards, but a holding keeps a stop: move this one to a price under today's${today}, with your reason.${numbers}`;
  }
  if (v.declined && v.reason === "LOWERED") {
    const to = v.after ? describeProtectiveRung(v.after) : "the new stop";
    return `"${to}" is not under today's price${today}: a stop there sells at the next check. "${rung}" fired and its sale was declined or let expire, so put its replacement under today's price.${numbers}`;
  }
  switch (v.reason) {
    case "REMOVED":
      return `"${rung}" stays: only the owner removes a floor on a stock we own.${numbers} ${NEXT_MOVE}`;
    case "LOWERED": {
      const to = v.after ? describeProtectiveRung(v.after) : "a weaker level";
      return `"${rung}" stays, not "${to}": only the owner lowers a floor on a stock we own.${numbers} ${NEXT_MOVE}`;
    }
    case "FIREMODE_DEMOTED":
      return `"${rung}" stays ${fireModeLabel(fireModeOf(v.before), "EXIT")}, not ${fireModeLabel(fireModeOf(v.after ?? v.before), "EXIT")}: only the owner makes a floor on a stock we own act later when it fires.${numbers} ${NEXT_MOVE}`;
  }
}

/**
 * A watch's Stop watching lines, the same one-way rule (the owner, 2026-11-25):
 * an agent may tighten one, never remove or loosen it. On Nov 19 the watch
 * rewrite's Writer runs took the line off ETN, BWXT, CORT, ESTC and NVDA,
 * loosened WST's and TRV's, and a Writer lowered CGEM's from $12.77 to $8.47 in
 * its own run, so watches that had broken their own lines stayed on. Only the
 * owner removes or lowers one; an agent that wants a watch gone stops watching
 * it. A line moved to another measure counts as removed (the two can't be
 * weighed against each other). A line may come off in a call that leaves the
 * stock no buy: the Writer takes the buy and the line off together when there
 * is no price worth waiting for (writer.md). Each line is followed by its id,
 * so a second line of a kind on an old row is guarded too. Thesis-stored
 * lines only: a watch inherits none.
 */
export function watchLineViolations(args: { before: Trigger[]; after: Trigger[]; buyStays: boolean }): RatchetViolation[] {
  const out: RatchetViolation[] = [];
  for (const prev of args.before) {
    if (!isWellFormed(prev) || prev.action !== "STOP_WATCHING") continue;
    const bucket = triggerSlot(prev);
    const next = args.after.find((t) => t.id === prev.id);
    const change = next && isWellFormed(next) && next.action === "STOP_WATCHING" ? lineChange(prev.predicate, next.predicate) : "REMOVED";
    if (change === "REMOVED" && args.buyStays) out.push({ bucket, reason: "REMOVED", before: prev });
    if (change === "LOWERED") out.push({ bucket, reason: "LOWERED", before: prev, after: next });
  }
  return out;
}

/** A Stop watching line's new condition against its old one, each condition of a two-condition line on its own. */
function lineChange(prev: When, next: When): "REMOVED" | "LOWERED" | null {
  const a = shapeOf(prev);
  const b = shapeOf(next);
  if (!a || !b) return "REMOVED";
  const was = conditionsOf(a);
  const now = conditionsOf(b);
  const same = was.length === now.length && was.every((c, i) => c.watch === now[i].watch && c.is === now[i].is && c.variable === now[i].variable);
  if (!same) return "REMOVED";
  return was.some((c, i) => loosens(c, now[i])) ? "LOWERED" : null;
}

/** The refusal for a Stop watching line an agent tried to remove or loosen. */
export function describeWatchLineViolation(v: RatchetViolation): string {
  const line = sentenceOf(v.before);
  const what = v.reason === "LOWERED" && v.after ? `"${line}" → "${sentenceOf(v.after)}" loosens it` : `"${line}": your edit takes it off while the stock keeps a buy`;
  return `${what}. A Stop watching line only tightens, and comes off only with the stock's buy; the owner changes it on the stock's sheet. Leave it or tighten it, or stop watching the stock if the case is over.`;
}
