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
 * After the owner says No to a stop's sale, the stop stays as it is (the
 * owner, Dec 4 2026): it fires again like any trigger, once a close finds it
 * false and the price crosses it again. Only the owner lowers it.
 *
 * The gate is the owner's setting "Agents can only tighten a stop or a Stop
 * watching line" (`Account.agentsOnlyRaiseStops`, Settings → Triggers, on by
 * default), the same for every stock and analyst, and for a watch's Stop
 * watching lines (watchLineViolations below). Off, ops.ts skips both; the
 * widest stop (./stop-cap) still binds a stock we hold.
 *
 * Pure module — no DB, no context. Run per trigger op by
 * lib/agent/triggers/ops.ts for agent edits only; the principal's edits
 * (the trigger popover, lib/actions/level-triggers.ts) deliberately do NOT
 * run this gate.
 */

import { isCloseSaleLine, triggerSlot } from "./condition/slot";
import { conditionsOf, isGroup, loosens, sentenceOf, shapeOf } from "./condition";
import { protectiveExitCloseReason } from "./types";
import { FIRE_MODE_SPEED, fireModeLabel, fireModeOf } from "./fire-mode";
import { distanceWords } from "./distance";
import { typedPriceOf } from "./price-levels";
import { protectiveTightestFirst } from "./levels";
import type { Trigger } from "./types";
import type { When } from "@/lib/agent/triggers/condition";

export type RatchetViolation = {
  bucket: string;
  reason: "REMOVED" | "LOWERED" | "FIREMODE_DEMOTED";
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
 * A stock's stops of one kind stack, so its tightest stands for the kind:
 * taking off the tighter of two is a loosening.
 */
function effectiveByBucket(
  thesis: Trigger[],
  inherited: Trigger[],
  direction: string | null,
): Map<string, Trigger> {
  const out = new Map<string, Trigger>();
  for (const t of [...protectiveTightestFirst(thesis.filter(isWellFormed), direction), ...inherited]) {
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
}): RatchetViolation[] {
  const beforeEff = effectiveByBucket(args.before, args.inherited, args.direction);
  const afterEff = effectiveByBucket(args.after, args.inherited, args.direction);
  const out: RatchetViolation[] = [];

  for (const [bucket, prev] of beforeEff) {
    if (!isProtectiveStop(prev, args.direction)) continue;
    // The same rule at a new value, else the same stop moved between intraday and the close (a slot of its own,
    // price-levels.ts, CLOSE_SALE): its id, and the same rule (measure, direction, line). Another rule under the
    // same id is a removal (the second read of #1320: the floor rewritten as "down 40% from the high").
    const next =
      afterEff.get(bucket) ??
      args.after.find((t) => isWellFormed(t) && t.id === prev.id && isProtectiveStop(t, args.direction) && sameRule(prev.predicate, t.predicate));
    if (!next) {
      out.push({ bucket, reason: "REMOVED", before: prev });
      continue;
    }
    if (weakens(prev.predicate, next.predicate)) {
      out.push({ bucket, reason: "LOWERED", before: prev, after: next });
      continue;
    }
    if (FIRE_MODE_SPEED[fireModeOf(next)] < FIRE_MODE_SPEED[fireModeOf(prev)]) {
      out.push({ bucket, reason: "FIREMODE_DEMOTED", before: prev, after: next });
    }
  }
  return out;
}

/** Two conditions on the same rule: one measure, one direction, one line, whatever the number or the close setting. */
function sameRule(a: unknown, b: unknown): boolean {
  const x = shapeOf(a);
  const y = shapeOf(b);
  if (!x || !y || isGroup(x) || isGroup(y)) return false;
  return x.watch === y.watch && x.is === y.is && (x.variable ?? null) === (y.variable ?? null);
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
  const kind = isCloseSaleLine(v.before) ? "a sale on the close" : "a floor";
  switch (v.reason) {
    case "REMOVED":
      return `"${rung}" stays: only the owner removes ${kind} on a stock we own.${numbers} ${NEXT_MOVE}`;
    case "LOWERED": {
      const to = v.after ? describeProtectiveRung(v.after) : "a weaker level";
      return `"${rung}" stays, not "${to}": only the owner lowers ${kind} on a stock we own.${numbers} ${NEXT_MOVE}`;
    }
    case "FIREMODE_DEMOTED":
      return `"${rung}" stays ${fireModeLabel(fireModeOf(v.before), "EXIT")}, not ${fireModeLabel(fireModeOf(v.after ?? v.before), "EXIT")}: only the owner makes ${kind} on a stock we own act later when it fires.${numbers} ${NEXT_MOVE}`;
  }
}

/**
 * A watch's Stop watching lines, the same one-way rule under the same switch
 * (the owner, 2026-11-25; one switch since 2026-12-04, g-audit-watch-line):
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
  return `${what}. A Stop watching line only tightens, and comes off only with the stock's buy (the owner's setting); the owner changes it on the stock's sheet. Leave it or tighten it, or stop watching the stock if the case is over.`;
}
