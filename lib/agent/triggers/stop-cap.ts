/**
 * The widest stop (expert review 1.12-2): how far under what we paid an
 * agent's stop on a stock we hold may sit. Each analyst's widest stop is its
 * "Stop when buying" percent, the owner's setting (lib/trading/auto-stop.ts).
 * It binds every agent's stop the same way; the owner's own stops are his and
 * pass (no number in code limits the owner, Dec 4). Run by applyTriggerOps on
 * every add and edit; a buy fill (SYSTEM) writes what the buy approved.
 *
 * Pure: no DB, no clock.
 */

import { conditionsOf, levelOf, sentenceOf, shapeOf, type Condition } from "./condition";
import { isSaleSlot, levelSlotOf } from "./price-levels";
import type { Trigger } from "./types";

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
 * Why a stop sits too far under what we paid, or null. A long's "Sell if below
 * $X" and "Sell if down N% from our buy" are both measured from the buy, never
 * from a price that has fallen since. Anything else is no stop and passes. A
 * stop an agent raises never reaches here (ops.ts: a raise protects more).
 * When even the lowest stop allowed sits at or above today's price, the
 * refusal says no stop under today's price fits, in numbers.
 */
export function stopCapProblem(t: Trigger, cap: StopCap, who: { owner: boolean; price?: number | null }): string | null {
  // The owner's own stop is his: his setting binds the agents, never him.
  if (who.owner || t.action !== "EXIT" || !(cap.buy > 0) || !(cap.pct > 0)) return null;
  const shape = shapeOf(t.predicate) as Condition | null;
  if (!shape) return null;
  const pct = cap.pct;
  const rule = `this analyst's widest stop is ${pct}% under it (the owner's "Stop when buying" setting)`;
  const instead = " A trade that needs more room is a smaller trade or a sale, or the owner widens the setting.";
  const fromBuy = conditionsOf(shape).find((c) => c.watch === "move" && c.variable === "entry" && c.is === "below");
  if (fromBuy && typeof fromBuy.value === "number" && fromBuy.value > pct) {
    return `"${sentenceOf(t)}" is ${fromBuy.value}% under our buy, and ${rule}.${instead}`;
  }
  if (!isSaleSlot(levelSlotOf(t, "LONG"))) return null;
  const price = levelOf(shape)?.value;
  if (price == null) return null;
  const buy = cap.buy;
  const lowest = Math.round(buy * (1 - pct / 100) * 100) / 100;
  if (price >= lowest) return null;
  const off = (((buy - price) / buy) * 100).toFixed(1);
  const said = `"${sentenceOf(t)}" is ${off}% under our $${buy.toFixed(2)} buy`;
  if (who.price != null && who.price > 0 && lowest >= who.price) {
    return `${said}, wider than this analyst's widest stop (the owner's "Stop when buying" setting). No stop under today's $${who.price.toFixed(2)} fits: ${pct}% under our $${buy.toFixed(2)} buy is $${lowest.toFixed(2)}. Propose the sale, or the owner sets the stop.`;
  }
  return `${said}, and ${rule}: no lower than $${lowest.toFixed(2)}.${instead}`;
}
