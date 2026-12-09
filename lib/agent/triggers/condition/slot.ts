/**
 * The cascade slot: which triggers say the same thing at different values.
 *
 * A stock's own rules in a slot beat its analyst's, which beat the account's.
 * The slot is the measure, its button, its variable and the
 * settings its entry marks as identity (the RSI's length), never the typed
 * value, so "$248" and "$256" are the same floor. It gives the same classes
 * the kinds' bucket did. The text is a comparison key: nothing stores it or
 * shows it, so only the classes are held fixed. docs/plans/TRIGGER_TYPES.md §6.
 *
 * `triggerSlot` is the one name for it: the merge within a level
 * (`mergeTriggers`), the cascade across levels (`resolveLadder`), and every
 * "is that rule already here?" check read it.
 *
 * Pure and client-safe.
 */

import type { TriggerAction } from "../types";
import { measureOf, settingDefs, settingOf } from "./catalog";
import type { Condition, When } from "./types";
import { isGroup } from "./types";
import { shapeOf } from "./valid";
import { variableDef } from "./variables";

export function conditionSlot(c: Condition): string {
  const variable = c.variable ? (variableDef(c.variable).slot ?? c.variable) : undefined;
  // An identity setting at its default adds nothing: a setting added later leaves every stored rule's slot as it was.
  const identity = settingDefs(c)
    .filter((s) => s.identity && settingOf(c, s.key) !== s.default)
    .map((s) => `${s.key}=${String(settingOf(c, s.key))}`);
  return [c.watch, c.is, variable, ...identity].filter((x) => x != null).join(":");
}

export function whenSlot(w: When): string {
  return isGroup(w) ? `all:${w.conditions.map(conditionSlot).sort().join("|")}` : conditionSlot(w);
}

/** The structural minimum a slot reads: a stored trigger (`playbook`) or a playbook's template (`writtenOn`). */
type Slotted = { predicate: unknown; action: TriggerAction; playbook?: string | null; writtenOn?: string; source?: string };

/** Which playbook lines a trigger came from: a holding's (PROPOSAL, FILL), a watch's, or none. */
const stampOf = (t: Slotted): string | null | undefined => t.playbook ?? t.writtenOn;
const forAHolding = (t: Slotted) => stampOf(t) === "PROPOSAL" || stampOf(t) === "FILL";

/**
 * The sale on the close (expert review F2-6): a sale at a typed price on the day's close, whoever wrote it (a
 * playbook, an agent, the owner). It sits beside the floor: the floor is the price the stock must never trade
 * under, the sale on the close the level a failed setup closes back under (a breakout's pivot, a flag's high).
 * The same "Sell if below $340 · only on the close" is the same line from any hand (Dave, Dec 9). Pure.
 */
export function isCloseSaleLine(t: Slotted): boolean {
  if (t.action !== "EXIT") return false;
  const w = shapeOf(t.predicate);
  return !!w && !isGroup(w) && !!measureOf(w).level?.(w) && w.settings?.close === true;
}

/**
 * A playbook's line for a holding at a price on the close, as the stock carries it, whatever its action: the line
 * it watches. CSCO's "Review if below $105.42 · only on the close", written when the breakout's pivot
 * line was a review, is that line on the stock, so the sale is not written again beside it. Null for a trigger no
 * holding's playbook line wrote, and for one the owner set (his look at $70.20 is his, not the breakout's line on
 * the stock: the third read of #1320). Pure.
 */
export function playbookLineKey(t: Slotted): string | null {
  if (!forAHolding(t) || t.source === "PRINCIPAL") return null;
  const w = shapeOf(t.predicate);
  if (!w || isGroup(w) || !measureOf(w).level?.(w) || w.settings?.close !== true) return null;
  return `${whenSlot(w)}:close`;
}

/**
 * `(slot, action)` for a trigger: the kind of rule it is. A stock's own rules
 * of a kind override its analyst's and the account's of that kind. A stock may carry several of one kind
 * (two trims at two prices, a buy under the price and one over it): they
 * stack. The sale on the close (`isCloseSaleLine`) is a kind of its own beside
 * the floor. A removed condition is its own slot.
 * Takes the structural minimum so a loosely typed client-side rule can use it.
 */
export function triggerSlot(t: Slotted): string {
  const w = shapeOf(t.predicate);
  if (!w) return `retired:${JSON.stringify(t.predicate)}::${t.action}`;
  if (isCloseSaleLine(t)) return `${whenSlot(w)}:close::EXIT`;
  return `${whenSlot(w)}::${t.action}`;
}
