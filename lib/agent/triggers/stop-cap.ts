/**
 * The widest stop (expert review 1.12-2): how far under what we paid a stop on
 * a stock we hold may sit. Each analyst's widest stop is its "Stop when
 * buying" percent (lib/trading/auto-stop.ts), which can't be saved above 10%.
 * An agent's stop stays inside it; the owner alone may set one up to 12% on
 * one stock, from its page. Run by applyTriggerOps on every add and edit an
 * agent or the owner makes; a buy fill (SYSTEM) writes what the buy approved.
 *
 * Pure: no DB, no clock.
 */

import { conditionsOf, levelOf, sentenceOf, shapeOf, type Condition } from "./condition";
import { levelSlotOf } from "./price-levels";
import type { Trigger } from "./types";

/** The owner's ceiling: an analyst's widest stop is never more than this % under the buy. */
export const WIDEST_STOP_MAX_PCT = 10;
/** The widest stop the owner may set on one stock, from its page. */
export const OWNER_STOP_MAX_PCT = 12;
/** A new analyst's widest stop (expert review 1.12-9). */
export const NEW_ANALYST_STOP_PCT = 8;

/** What a stop on one holding is measured against. */
export interface StopCap {
  /** What we paid: the position's average cost. */
  buy: number;
  /** The analyst's widest stop, % under the buy. */
  pct: number;
}

/**
 * Why a stop sits too far under the stock, or null. A long's "Sell if below
 * $X" is measured from the lower of what we paid and today's price, so a stop
 * set after a declined sale, under a price that already fell, is measured from
 * where the stock is; "Sell if down N% from our buy" from the buy. Anything
 * else is no stop and passes.
 */
export function stopCapProblem(t: Trigger, cap: StopCap, who: { owner: boolean; price?: number | null }): string | null {
  if (t.action !== "EXIT" || !(cap.buy > 0) || !(cap.pct > 0)) return null;
  const shape = shapeOf(t.predicate) as Condition | null;
  if (!shape) return null;
  const pct = who.owner ? Math.max(OWNER_STOP_MAX_PCT, cap.pct) : cap.pct;
  const rule = who.owner
    ? `a stop goes at most ${pct}% under it, the owner's limit on one stock`
    : `this analyst's widest stop is ${pct}% under it (the owner's setting)`;
  const instead = who.owner ? "" : " A trade that needs more room is a smaller trade or a sale, not a wider stop.";
  const fromBuy = conditionsOf(shape).find((c) => c.watch === "move" && c.variable === "entry" && c.is === "below");
  if (fromBuy && typeof fromBuy.value === "number" && fromBuy.value > pct) {
    return `"${sentenceOf(t)}" is ${fromBuy.value}% under our buy, and ${rule}.${instead}`;
  }
  if (levelSlotOf(t, "LONG") !== "FLOOR") return null;
  const price = levelOf(shape)?.value;
  if (price == null) return null;
  const fallen = who.price != null && who.price > 0 && who.price < cap.buy;
  const from = fallen ? (who.price as number) : cap.buy;
  const lowest = Math.round(from * (1 - pct / 100) * 100) / 100;
  if (price >= lowest) return null;
  const off = (((from - price) / from) * 100).toFixed(1);
  const what = fallen ? `today's $${from.toFixed(2)}, under our $${cap.buy.toFixed(2)} buy` : `our $${from.toFixed(2)} buy`;
  return `"${sentenceOf(t)}" is ${off}% under ${what}, and ${rule}: no lower than $${lowest.toFixed(2)}.${instead}`;
}
