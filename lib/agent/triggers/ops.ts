/**
 * Trigger operations — the ONE way a thesis's trigger list changes once the
 * thesis exists (DAV-242).
 *
 * A trigger list is edited one trigger at a time: add a trigger, edit a
 * trigger by id, remove a trigger by id. The agent's `update_thesis`, the
 * principal's trigger popover and a buy fill all send ops through
 * `applyTriggerOps`; nothing hands a thesis a whole new list any more. Two consequences the old replace-all contract could never give:
 *
 *   - an edited trigger keeps its id (no reconciliation, no id re-adoption,
 *     no handoff); a changed condition or action clears when it fired, so it
 *     fires when it is true;
 *   - every op is its own line in the Activity feed — "Entry $183 → $190",
 *     "Removed: sell below $110" — because the ops ARE the change, not a
 *     diff of two lists guessed at afterwards.
 *
 * Rules run per op on the resulting list, and a refused op does not sink
 * the call: the caller gets every result back by id and the rest lands.
 *   - what a call deletes (a removal) applies before what it writes, so a
 *     removal and its replacement in one call is a
 *     replace; an edit of a trigger the same call deletes comes back by id,
 *     neither applied — say which;
 *   - triggers stack: a stock carries as many buys, adds, trims and Reviews
 *     as a trader would, two of a kind at two prices included. One per price
 *     slot (one floor, one sale on the close, one upside sale: of two, the
 *     nearer fires first, so the other can't matter): an add into an occupied
 *     one replaces it and says so. An add that says exactly what a trigger
 *     already says (same condition, same action) edits that one: two
 *     identical lines can't be told apart;
 *   - an agent's level / pct / days edit carries a rationale, so the
 *     sentence can never disagree with the number again;
 *   - a sale ("Sell if", EXIT) is for a stock we hold and "Stop watching
 *     if" (STOP_WATCHING) for one we don't: the other is refused with the
 *     fix, never converted (./condition/actions);
 *   - on a stock we own, an agent may only tighten a protective sell level
 *     (the ratchet, DAV-185), and on a watch only tighten a Stop watching
 *     line, while the owner's "Agents can only tighten a stop or a Stop
 *     watching line" is on (`agentsOnlyRaiseStops`) — the principal is exempt,
 *     and so is an agent's call he says yes to in his chat (`ownersYes`);
 *   - a trigger the owner set is his, the same for every trigger he set: an
 *     agent may only tighten his stop on a stock we hold (move its price, while
 *     his "Agents can only tighten a stop" is on), and the stop stays his, its
 *     note in his words with the number moved and the agent's raise said after
 *     them; any other change (its words, its mode, a replace, a removal, an
 *     add that lands on it) is refused with "say it in your note", unless the
 *     agent acts on his word in his chat;
 *   - an agent's stop on a stock we own sits inside the analyst's widest
 *     stop, measured from the buy; a raise always passes (./stop-cap);
 *   - after all ops the list is checked once (`checkLadder`): ordering
 *     everywhere. That one check replaces the argument-path gate and the
 *     derived-tuple gate. (The 2:1 floor it also ran went 2026-11-04.)
 *
 * Pure — no DB, no clock. Callers load, apply, persist, and write the
 * audit row.
 */

import { namedDayOf } from "./condition/measures/schedule";
import { isReviewClock, type ResolvedTrigger } from "./levels";
import type { Trigger, TriggerAction } from "./types";
import { defaultFireMode, fireModeOf, fireModeProblem, fireModeWords, onFireMeans, trimPctOf, type FireMode } from "./fire-mode";
import { triggerSlot } from "./condition/slot";
import { samePredicate } from "./condition/stored";
import {
  actionProblem,
  actionLabel,
  conditionSentence,
  conditionsOf,
  isGroup,
  isLevel,
  isWindowIn,
  levelOf,
  loosens,
  measureOf,
  settingDefs,
  waitsForClose,
  POSITION_ON_A_WATCH,
  readsThePosition,
  refusalOf,
  sentenceOf,
  shapeOf,
  type Condition,
} from "./condition";
import { valueRange } from "./condition/range";
import { idsStartedBy, resolveTriggerId, shortIds } from "./short-id";
import { applyTriggerDefaults } from "./defaults";
import { defaultNote } from "./note";
import { validateEnterTriggerRequired } from "./enter-guard";
import {
  isSaleSlot,
  levelSlotOf,
  typedLevel,
  typedPriceOf,
  moveNumberInText,
  predicateFor,
  rationaleFor,
  withBasisOf,
  type LevelSlot,
  type SettableSlot,
} from "./price-levels";
import {
  describeRatchetViolation,
  describeWatchLineViolation,
  watchLineViolations,
  protectiveRatchetViolations,
} from "./ratchet";
import { stopCapProblem, type StopCap } from "./stop-cap";
import type { When } from "@/lib/agent/triggers/condition";

export type TriggerOp =
  | { op: "add"; trigger: Trigger }
  | {
      op: "edit";
      id: string;
      /** The new number, whatever the measure: a price, a %, a count of days. */
      value?: number;
      /** The old field the caller named (`level`, `pct`, `days`): the number must be that kind of number. */
      unit?: "level" | "pct" | "days";
      /** On a trigger of several conditions: which condition's number, 0-based. Unnamed, the one with a number that isn't a window. */
      part?: number;
      /** A new condition, replacing the old one whole (g-edit-condition): the same id, a fresh fire, every refusal. */
      predicate?: When;
      action?: TriggerAction;
      fireMode?: FireMode;
      /** An Auto-trim: the % it sells. */
      trimPct?: number;
      rationale?: string;
      /** A price level fires only on the 16:20 close pass; false = intraday. Absent = as it was. */
      close?: boolean;
    }
  | { op: "remove"; id: string }
  /**
   * Swap a trigger's condition, action and fire mode in one step (the trigger
   * dialog's Save). Kept in the same slot, it keeps its id and history (a
   * changed condition starts its fire state fresh); moved to another slot, it
   * is a new trigger with a new id.
   */
  | { op: "replace"; id: string; trigger: Trigger }
  /**
   * The buy fill's stop and upside level (the approved order's numbers, which
   * the Trade ticket and Edit & Approve can change): an edit of the slot's
   * trigger, or a new one. No agent tool sends it; agents edit triggers by id.
   */
  | {
      op: "level";
      slot: SettableSlot;
      price: number;
      /** Becomes the trigger's sentence. */
      rationale?: string;
      /** "close" = fires only on the day's close (a buy that wants the close to confirm). */
      basis?: "intraday" | "close";
    };

export interface TriggerOpResult {
  op: "add" | "edit" | "remove";
  id: string;
  ok: boolean;
  /** Plain-language line for the Activity feed and the tool result. */
  text: string;
  /** Why the op was refused. */
  reason?: string;
  /** The op asked for what the trigger already says: an agent's save drops it, a person is told. */
  unchanged?: true;
  /** The number a refused op asked for, so the save's record names what did not land. */
  to?: number;
  /**
   * Landed on the owner's yes in his chat (`ownersYes`): his setting (the ratchet) keeps this move for him, and he
   * approved it. Its Activity line says so (`acceptedOps`).
   */
  ownersYes?: true;
  /**
   * An add or edit that landed: the trigger as saved, its sentence beside its
   * reason, so whoever sent it reads what it now says. PANW 2026-11-19 was told
   * "Added: Add if below $406.88" and never saw it beside its "back through its old high".
   */
  saved?: string;
}

export interface ApplyTriggerOpsInput {
  /** Thesis-stored triggers. */
  stored: Trigger[];
  /** The resolved analyst / account triggers above this thesis. */
  inherited?: ResolvedTrigger[];
  ops: TriggerOp[];
  direction: string | null;
  status: string | null;
  /**
   * Who is editing. The ratchet and the rationale rule apply to agents
   * only. SYSTEM is a buy fill: no gate, and a template
   * trigger keeps its DEFAULT stamp.
   */
  actor: "AGENT" | "PRINCIPAL" | "SYSTEM";
  /** An agent acting on the owner's word (the owner's chat): it may set Auto on a buy, add or trim. */
  ownersWord?: boolean;
  /** Live quote: a refusal states its distances against it. It never picks a trigger's side. */
  currentPrice?: number | null;
  /** A holding's widest stop (./stop-cap): an agent's stop goes no further under what we paid. */
  stopCap?: StopCap | null;
  /**
   * The owner's "Agents can only tighten a stop or a Stop watching line" (`Account.agentsOnlyRaiseStops`,
   * Settings → Triggers): on, an agent may move a stop on a stock we hold up, never down or off, and a watch's
   * Stop watching line only tighter, never looser or off while the watch keeps a buy (./ratchet). Absent means on.
   */
  agentsOnlyRaiseStops?: boolean;
  /**
   * The owner said yes to this call in his chat (the AI SDK's tool approval, lib/agent/owners-yes.ts): the moves his
   * "Agents can only tighten a stop or a Stop watching line" keeps for him land, each marked `ownersYes`. Nothing else
   * his yes changes: every other rule runs as it does for an agent.
   */
  ownersYes?: boolean;
  /**
   * An outside app is asking (`ToolContext.fromApp`): a trigger set to Auto trades with no analyst deciding, so it is
   * the owner's, a sale and a rule the stock inherits included. No op makes, changes, overrides or removes one.
   */
  autoIsTheOwners?: boolean;
  /** Why the stock's Stop watching lines stay as they are now, in words: an outside app is asking and a buy waits or works on the stock (whyAnAppWaitsOn, lib/proposals/watch-ends.ts), which such a line would end. */
  stopLinesWait?: string | null;
  mintId: () => string;
}

export interface ApplyTriggerOpsOutput {
  triggers: Trigger[];
  results: TriggerOpResult[];
}

const SLOT_LABEL: Record<LevelSlot, string> = {
  FLOOR: "Stop",
  CLOSE_SALE: "Sale on the close",
  TARGET: "Upside",
};

const money = (n: number) => `$${n % 1 === 0 ? n : n.toFixed(2)}`;

/** What an edit's line calls a trigger: Buy, Stop, Upside (a sale over the price), its action at a price (Review, Trim, Add), Review cadence, or its sentence. */
export function nameOf(t: Trigger, direction: string | null): string {
  const slot = levelSlotOf(t, direction);
  if (t.action === "STOP_WATCHING") return "Stop watching";
  if (slot) return SLOT_LABEL[slot];
  // A trigger at a price with no slot of its own is named by its action, like the slots: its price is on the line.
  if (typedLevel(t, direction)) return actionLabel(t.action).replace(/ if$/, "");
  // Only the review clock (`isReviewClock`) is "Review cadence"; any other repeat says its action, "Sell every 30 days".
  if (isReviewClock(t)) return "Review cadence";
  return sentenceOf(t);
}

/** The trigger in words, as every surface says it: "Buy if above $183". */
export function describeTrigger(t: Trigger): string {
  return sentenceOf(t);
}

/** A note for a trigger the owner set without one: the trigger in words (note.ts). */
export function addedTriggerRationale(action: TriggerAction, predicate: When): string {
  return defaultNote(action, predicate);
}

/** How a condition's number reads and moves in a sentence: a price, a %, or days (the measure's own unit). */
/** What a condition watches and which way, without its numbers or timing: "price below", not "$350.52 on the close". */
function readsAs(w: When): string {
  return JSON.stringify(conditionsOf(w).map((c) => [c.watch, c.is ?? null, c.variable ?? null]));
}

function fieldOf(c: Condition): "level" | "pct" | "days" {
  const v = measureOf(c).value;
  return v.prefix === "$" ? "level" : v.suffix === "days" ? "days" : "pct";
}

/** A single condition's number, with how it reads; null for a group or a condition with none. */
function numberOf(p: unknown): { field: "level" | "pct" | "days"; value: number } | null {
  const w = shapeOf(p);
  return w && !isGroup(w) && w.value != null ? { field: fieldOf(w), value: w.value } : null;
}

function fmtValue(field: "level" | "pct" | "days", v: number): string {
  return field === "level" ? money(v) : field === "pct" ? `${v}%` : `${v} days`;
}

/** The trigger an add lands on: the one in its price slot, else one that says exactly the same (condition and action). Anything else stacks. */
export function collision(
  stored: Trigger[],
  t: Trigger,
  direction: string | null,
): Trigger | undefined {
  const slot = levelSlotOf(t, direction);
  if (slot) return stored.find((s) => levelSlotOf(s, direction) === slot);
  return stored.find((s) => s.action === t.action && samePredicate(s.predicate, t.predicate));
}

const MAX_TRIGGERS = 20;

/** A trigger as new to fire: when it fired and when a close last found it false are cleared (firedFilings and firedReports stay: once per filing, once per report). */
function freshFire(t: Trigger): Trigger {
  const { lastFiredAt: _f, falseAtCloseAt: _c, ...rest } = t;
  void _f;
  void _c;
  return rest;
}

const RAISED = / An agent raised it from (\$[\d,]+(?:\.\d+)?)(?:: [\s\S]*)?$/;

/**
 * The note on the owner's stop after an agent tightens it: his words with the number moved, then the raise as the
 * agent's, from his own number ("Sell if below $720. You set this. An agent raised it from $710: under the Dec 4 low.").
 * A later raise keeps his number and says the newest reason.
 */
export function raisedNote(his: string, from: number, to: number, reason: string | undefined, plain: string): string {
  const was = his.match(RAISED);
  const words = his.replace(RAISED, "");
  const moved = moveNumberInText(words, "level", from, to) ?? plain;
  const why = reason?.trim().replace(/\s+/g, " ");
  return `${moved} An agent raised it from ${was?.[1] ?? money(from)}${why ? `: ${why}` : "."}`;
}

/**
 * The ONE write path. An op names its trigger by the full id or the short one an agent is shown (./short-id):
 * each is resolved here against the stock's triggers and the rules it inherits, so the tools and the owner's
 * screen read a reference the same way.
 */
export function applyTriggerOps(input: ApplyTriggerOpsInput): ApplyTriggerOpsOutput {
  // Over the stock's triggers and the rules it inherits together: a prefix that starts one of each is refused with both named.
  const known = [...input.stored, ...(input.inherited ?? [])].map((t) => t.id);
  const ops = input.ops.map((o) => (o.op === "edit" || o.op === "remove" || o.op === "replace" ? { ...o, id: resolveTriggerId(o.id, known) } : o));
  return applyResolvedOps({ ...input, ops });
}

function applyResolvedOps(input: ApplyTriggerOpsInput): ApplyTriggerOpsOutput {
  const { direction, status, actor, inherited = [], currentPrice, mintId } = input;
  // Only the mode an op sets is held to the owner's rule: an agent may move the level of an owner's Auto trigger.
  const setsMode = (action: string, mode: FireMode | undefined) => fireModeProblem(action, mode, { agent: actor === "AGENT" && !input.ownersWord });
  const held = status === "HOLDING";
  // A watch carries watch triggers: one that reads our position waits for the buy.
  const onAWatch = (p: unknown) => {
    const w = shapeOf(p);
    return !held && w != null && readsThePosition(w) ? POSITION_ON_A_WATCH : null;
  };
  const stamp = (t: Trigger): Trigger["source"] =>
    actor === "AGENT" ? "AGENT" : actor === "PRINCIPAL" ? "PRINCIPAL" : (t.source ?? "DEFAULT");
  let stored = input.stored;
  const results: TriggerOpResult[] = [];

  const inheritedByBucket = new Map(inherited.map((t) => [triggerSlot(t), t]));

  // What a call deletes applies before what it writes (VST 2026-09-28). A
  // call that removes a trigger and adds its replacement means "replace".
  // Applied in the order sent, the add landed on the trigger it replaces —
  // one per bucket made it an edit of that trigger — and the removal then
  // deleted both. Eight saves lost a trigger that way from 09-15 to 09-28,
  // HPE's and EME's new buys among them.
  const deletes = (o: TriggerOp) => o.op === "remove";
  const deleted = new Set(input.ops.flatMap((o) => (o.op === "remove" ? [o.id] : [])));
  // The one real contradiction: an edit, by id, of a trigger the same call
  // deletes. Neither is applied; it comes back by id.
  const contradicted = new Set(
    input.ops.flatMap((o) => ((o.op === "edit" || o.op === "replace") && deleted.has(o.id) ? [o.id] : [])),
  );

  const refuse = (op: TriggerOpResult["op"], id: string, text: string, reason: string, extra: Pick<TriggerOpResult, "unchanged" | "to"> = {}) =>
    results.push({ op, id, ok: false, text, reason, ...extra });

  // Whether the stock keeps a buy once this call lands: a watch's Stop watching line comes off only with its buy.
  const buyStays =
    input.stored.some((t) => t.action === "ENTER" && !deleted.has(t.id)) ||
    input.ops.some((o) => ((o.op === "add" || o.op === "replace") && o.trigger.action === "ENTER") || (o.op === "edit" && o.action === "ENTER"));

  /** The one gate an agent's edit runs: a stock we own keeps its protective sell lines, a watch its Stop watching lines. */
  const ratchetReason = (next: Trigger[]): string | null => {
    if (actor !== "AGENT") return null;
    // The owner's "Agents can only tighten a stop or a Stop watching line", the same for both; absent is on.
    if (input.agentsOnlyRaiseStops === false) return null;
    if (!held) {
      const w = watchLineViolations({ before: stored, after: next, buyStays });
      return w.length ? w.map(describeWatchLineViolation).join(" ") : null;
    }
    const v = protectiveRatchetViolations({ direction, before: stored, after: next, inherited });
    return v.length ? v.map((x) => describeRatchetViolation(x, { price: currentPrice })).join(" ") : null;
  };

  // The ops the owner's yes let through, by the id each lands on.
  const byHisYes = new Set<string>();
  /** The triggers in force that are Auto: the stock's own, and each rule it inherits that none of its own of that kind beats. */
  const autoOf = (own: Trigger[]) => [...own, ...inherited.filter((t) => !own.some((o) => triggerSlot(o) === triggerSlot(t)))].filter((t) => fireModeOf(t) === "DO_IT");

  /** What an outside app may not do to a trade nobody has decided: the list as it was against the list as it would be, whatever the op. */
  const appReason = (next: Trigger[]): string | null => {
    if (input.autoIsTheOwners) {
      const [was, now] = [autoOf(stored), autoOf(next)];
      const same = (a: Trigger, b: Trigger) => JSON.stringify(a) === JSON.stringify(b);
      const lost = was.find((t) => !now.some((n) => same(n, t)));
      if (lost) return `"${describeTrigger(lost)}" is set to Auto, so it trades with no analyst deciding: only the owner changes, overrides or removes it, in Hindsight.`;
      if (now.some((t) => !was.some((w) => same(w, t)))) return "Auto trades with no analyst deciding, so only the owner sets it, in Hindsight. Send this trigger again as Send to Agent: the stock's analyst looks when it fires.";
    }
    // One taken off is refused with the rest: a move to another playbook takes the old line off and writes its own.
    const stops = (list: Trigger[]) => JSON.stringify(list.filter((t) => t.action === "STOP_WATCHING").map((t) => t.predicate));
    if (input.stopLinesWait && stops(next) !== stops(stored)) return input.stopLinesWait;
    return null;
  };

  /** Why the op landing on `id` can't: what an outside app may not do, else the ratchet, unless the owner said yes to this call: then it lands as his yes. */
  const ratchetHolds = (next: Trigger[], id: string): string | null => {
    const app = appReason(next);
    if (app) return app;
    const reason = ratchetReason(next);
    if (reason && input.ownersYes) {
      byHisYes.add(id);
      return null;
    }
    return reason;
  };

  /**
   * A stop at or above the stock's stop it replaces (same id, else the same kind): it protects more, so the
   * widest stop never refuses it. NVDA bought at $218.23, the owner's stop $148: an agent may move it to $150.
   */
  const raisesStop = (t: Trigger, replacedId: string): boolean => {
    const floor = levelSlotOf(t, direction) === "FLOOR";
    const was =
      stored.find((s) => s.id === replacedId && s.action === "EXIT") ??
      stored.find((s) => s.action === "EXIT" && (floor ? levelSlotOf(s, direction) === "FLOOR" : triggerSlot(s) === triggerSlot(t)));
    if (!was) return false;
    const [a, b] = [typedPriceOf(was), typedPriceOf(t)];
    if (floor && a != null && b != null) return b >= a;
    const [p, n] = [shapeOf(was.predicate), shapeOf(t.predicate)];
    return triggerSlot(was) === triggerSlot(t) && p != null && n != null && !loosens(p, n);
  };

  /** An agent's stop on a stock we hold sits inside the analyst's widest stop, the owner's setting; the owner's own stop passes. A fill writes what the buy approved. */
  const capReason = (next: Trigger[], id: string, replacedId: string = id): string | null => {
    if (actor === "SYSTEM" || !held || !input.stopCap || direction === "SHORT") return null;
    const t = next.find((x) => x.id === id);
    if (!t || raisesStop(t, replacedId)) return null;
    return stopCapProblem(t, input.stopCap, { owner: actor === "PRINCIPAL", price: currentPrice });
  };

  /** The owner's stop: a sale at a price on a stock we hold, the kind an agent may tighten. */
  const isHisStop = (t: Trigger): boolean => held && t.action === "EXIT" && isSaleSlot(levelSlotOf(t, direction));

  /**
   * A trigger the owner set is his setting, the same for every agent and every trigger he set: an agent may only
   * tighten his stop on a stock we hold, while his "Agents can only tighten a stop" is on (the owner's Dec 4 call,
   * #1219), and the stop stays his. Every other change is his to make, unless the agent acts on his word in his chat.
   * MU, Dec 4: a refresh reworded the owner's "Sell if below $710" and the trigger became the agent's (source AGENT).
   */
  const ownersReason = (t: Trigger): string | null => {
    if (actor !== "AGENT" || input.ownersWord || t.source !== "PRINCIPAL") return null;
    const said = `"${describeTrigger(t)}" is a trigger the owner set`;
    const note = "If you think it should change, say so in your note on the stock, with what you'd change it to and why; the owner decides.";
    if (!isHisStop(t)) return `${said}: only the owner changes or removes it. ${note}`;
    if (input.agentsOnlyRaiseStops === false) return `${said}, and his "Agents can only tighten a stop" is off: only the owner moves it. ${note}`;
    const way = direction === "SHORT" ? "lower" : "higher";
    return `${said}: an agent may only tighten it, by moving its price ${way} with your reason, and it stays his. Its words, its mode, replacing it or removing it are the owner's. ${note}`;
  };

  const commit = (next: Trigger[], landed: TriggerOpResult) => {
    stored = next;
    const result: TriggerOpResult = byHisYes.has(landed.id) ? { ...landed, ownersYes: true } : landed;
    const t = result.op === "remove" ? undefined : next.find((x) => x.id === result.id);
    results.push(t ? { ...result, saved: `${describeTrigger(t)} · when it fires: ${onFireMeans(t)} — ${t.rationale}` } : result);
  };

  // An id as an agent is shown it (./short-id), among every trigger this call has seen.
  const short = (id: string): string =>
    shortIds([...input.stored, ...stored, ...inherited].map((t) => t.id)).get(id) ?? id;

  // An id that isn't the stock's: an inherited rule is the owner's to change (the stock's own trigger of that
  // kind beats it); any other lists the stock's ids, so the next call names a real one.
  const notStored = (id: string): string => {
    // A short id that now starts two triggers (a look-alike arrived since it was shown): both named, and the longer id asked for.
    const alike = [...stored, ...inherited.filter((t) => !stored.some((s) => s.id === t.id))].filter((t) => idsStartedBy(id, [t.id]).length);
    if (alike.length > 1) {
      const named = alike.map((t) => `${short(t.id)} ("${describeTrigger(t)}"${stored.includes(t) ? "" : ", inherited"})`);
      return `${id} starts ${alike.length} of this stock's triggers: ${named.join(" and ")}. Send the longer id of the one you mean.`;
    }
    const above = inherited.find((t) => t.id === id);
    if (above) {
      const whose = above.level === "ANALYST" ? "the analyst's" : "the account's";
      return `Trigger ${short(id)} is ${whose} rule ("${describeTrigger(above)}"), not this stock's: only the owner changes it. To change it for this stock, add the stock's own trigger of that kind; it overrides the rule here.`;
    }
    const ids = stored.map((t) => `${short(t.id)} ("${describeTrigger(t)}")`);
    return `Trigger ${id} is not on this stock. ${ids.length ? `Its triggers are ${ids.join("; ")}.` : "It has no triggers of its own."}`;
  };

  /**
   * `meta.slotForText`: the slot a fill's level op names, for its line.
   * `meta.above`: the side the caller wrote on an added price trigger that
   * lands on this one. `meta.close`: the caller says whether it waits for
   * the close. `meta.replaces`: an add that landed on the trigger in its
   * price slot (one floor, one upside sale): its line says it replaced it.
   */
  const doEdit = (
    op: Extract<TriggerOp, { op: "edit" }>,
    meta: {
      slotForText?: LevelSlot;
      above?: boolean;
      close?: boolean;
      replaces?: boolean;
    } = {},
  ) => {
    const { slotForText } = meta;
    const target = stored.find((t) => t.id === op.id);
    if (!target) return refuse("edit", op.id, `Edit trigger ${short(op.id)}`, notStored(op.id));
    // A two-condition trigger's number lives on one of its conditions.
    const tw = shapeOf(target.predicate);
    if (!tw) return refuse("edit", op.id, `Edit trigger ${short(op.id)}`, "This trigger's condition was removed; delete it and add a new one.");
    const group = isGroup(tw) ? tw : null;
    // Unnamed, it is the one condition with a number that isn't a window: "within 70 days before the event" bounds the price beside it.
    const own = group ? group.conditions.flatMap((c, i) => (!isGroup(c) && c.value != null && !isWindowIn(group, c) ? [i] : [])) : [];
    const part = op.part ?? (own.length === 1 ? own[0] : undefined);
    const child = group && part != null ? group.conditions[part] : undefined;
    if (op.part != null && (!child || isGroup(child))) {
      return refuse("edit", op.id, `Edit trigger ${short(op.id)}`, `This trigger has no condition ${op.part + 1}.`);
    }
    const subject = (child ?? (group ? null : tw)) as Condition | null;
    const current = subject?.value != null ? { field: fieldOf(subject), value: subject.value } : null;
    const wanted = op.value !== undefined && subject ? { field: fieldOf(subject), value: op.value } : op.value !== undefined ? { field: "pct" as const, value: op.value } : null;
    const name = slotForText ? SLOT_LABEL[slotForText] : nameOf(target, direction);

    const moves = !!(wanted && current && wanted.value !== current.value);
    const swaps = op.predicate !== undefined;
    // The owner's stop, tightened by an agent and nothing else changed: his still (ownersReason says the rest).
    const close = op.close ?? meta.close;
    const onlyHisPriceMoves =
      actor === "AGENT" &&
      !input.ownersWord &&
      target.source === "PRINCIPAL" &&
      isHisStop(target) &&
      input.agentsOnlyRaiseStops !== false &&
      !group &&
      !swaps &&
      moves &&
      (op.action === undefined || op.action === target.action) &&
      (op.fireMode === undefined || op.fireMode === fireModeOf(target)) &&
      op.trimPct === undefined &&
      (close === undefined || close === waitsForClose(tw));
    const hisRaise = onlyHisPriceMoves && (direction === "SHORT" ? wanted!.value < current!.value : wanted!.value > current!.value);
    // A lower price on his stop, his switch on, is the ratchet's to refuse: its reply says where the stop stands against the price and when it fired.
    const owners = onlyHisPriceMoves ? null : ownersReason(target);
    if (owners) return refuse("edit", op.id, `Edit ${nameOf(target, direction)}`, owners, moves ? { to: wanted!.value } : {});
    if (swaps && (op.value !== undefined || op.part != null)) {
      return refuse("edit", op.id, `Edit ${name}`, "Send the number inside the new condition, not beside it.");
    }
    if (swaps && actor === "AGENT" && !op.rationale?.trim() && !samePredicate(tw, op.predicate!)) {
      return refuse("edit", op.id, `${sentenceOf(target)} → ${sentenceOf({ ...target, predicate: op.predicate! })}`, "A new condition needs its reason. Resend this edit with `reason`.");
    }
    if (op.value !== undefined && group && !subject && own.length > 1) {
      return refuse("edit", op.id, `Edit ${name}`, `This trigger has ${own.length} numbers and an edit can't tell which one moves — it is ${conditionSentence(tw)}. Remove it and add the trigger you mean.`);
    }
    if (wanted) {
      if (subject && namedDayOf(subject)) {
        return refuse("edit", op.id, `Edit ${name}`, `A named day has no number to change. To move the day, send a new \`condition\` with the new date: { watch: "from_date", is: "on", settings: { date: "YYYY-MM-DD" } }.`);
      }
      if (!current || (op.unit && op.unit !== current.field)) {
        if (op.unit) {
          const said = { level: "a price", pct: "a %", days: "a count of days" }[op.unit];
          return refuse("edit", op.id, `Edit ${name}`, `This trigger's number isn't ${said}: it is ${conditionSentence(child ?? target.predicate)}. Send its new number in \`value\`, in its own unit.`);
        }
        return refuse("edit", op.id, `Edit ${name}`, `This trigger has no number to change — it is ${conditionSentence(child ?? target.predicate)}.`);
      }
      if (!(wanted.value > 0) || !Number.isFinite(wanted.value)) {
        return refuse("edit", op.id, `Edit ${name}`, "The number must be positive.");
      }
      // The catalog's range holds on an edit as on an add (AXGN 2026-11-23: a $51.22 price sent into a 2% "within").
      const outOfRange = moves ? refusalOf({ ...subject!, value: wanted.value }) : null;
      if (outOfRange) {
        const fix = subject!.variable && valueRange(subject!)?.unit === "%" ? " This number is a %, not a price, and the line it reads moves by itself. To act at a price, remove this trigger and add one on the price." : "";
        return refuse("edit", op.id, `${name} ${fmtValue(wanted.field, current.value)} → ${fmtValue(wanted.field, wanted.value)}`, `${outOfRange}${fix}`, { to: wanted.value });
      }
      if (actor === "AGENT" && !op.rationale?.trim() && wanted.value !== current.value) {
        return refuse(
          "edit",
          op.id,
          `${name} ${fmtValue(wanted.field, current.value)} → ${fmtValue(wanted.field, wanted.value)}`,
          "A level change needs its reason: the sentence moves with the number. Resend this edit with `reason`.",
          { to: wanted.value },
        );
      }
    }
    const wrongAction = op.action ? actionProblem(op.action, { held }) : null;
    if (wrongAction) return refuse("edit", op.id, `Edit ${name}`, wrongAction);
    // A new action with no mode named takes that action's default, as the dialog does.
    const fireMode = op.fireMode ?? (op.action && op.action !== target.action ? defaultFireMode(op.action) : undefined);
    const modeProblem = fireModeProblem(op.action ?? target.action, fireMode ?? target.fireMode) ?? setsMode(op.action ?? target.action, fireMode);
    if (modeProblem) return refuse("edit", op.id, `Edit ${name}`, modeProblem);

    let predicate: When = op.predicate ?? tw;
    if (!swaps && subject && wanted) {
      let next: Condition = {
        ...subject,
        value: wanted.value,
      };
      const slot = !group ? levelSlotOf(target, direction) : null;
      if (wanted && slot && isLevel(subject)) {
        // Moving the number keeps the side: the one the caller wrote on an add that lands here, else the one it had.
        if (meta.above !== undefined) next = { ...next, is: meta.above ? "above" : "below" };
        // Moving the number never changes when it fires (DAV-247 review).
        next = withBasisOf(subject, next);
      }
      predicate = group ? { ...group, conditions: group.conditions.map((c, i) => (i === part ? next : c)) } : next;
    }
    // ...unless the caller says when it fires: the edit's own `close`, or
    // the fill level's basis (`close`, above). It applies to a typed price, an average or a % move only.
    // The close setting goes where the save takes it: a typed price, an average or a % move (the measure's own rule).
    const closeFits = (c: Condition) => settingDefs(c).some((d) => d.key === "close") && measureOf(c).fits({ ...c, settings: { ...c.settings, close: true } });
    const closeNotApplied = close !== undefined && (isGroup(predicate) || !closeFits(predicate as Condition));
    if (close !== undefined && !closeNotApplied) {
      const { settings, ...plain } = predicate as Condition;
      const { close: _old, ...rest } = settings ?? {};
      void _old;
      const kept = close ? { ...rest, close: true } : rest;
      predicate = Object.keys(kept).length ? { ...plain, settings: kept } : plain;
    }
    const action = op.action ?? target.action;
    const watchProblem = onAWatch(predicate);
    if (watchProblem) return refuse("edit", op.id, `Edit ${name}`, watchProblem);
    let rationale = op.rationale?.trim() || target.rationale;
    const slot = levelSlotOf({ ...target, predicate, action }, direction);
    const level = levelOf(predicate);
    if (!op.rationale?.trim() && wanted && current && wanted.value !== current.value) {
      rationale =
        moveNumberInText(target.rationale, wanted.field, current.value, wanted.value) ??
        (slot && level ? rationaleFor(slot, wanted.value, direction, held, level.above) : target.rationale);
    } else if (actor === "SYSTEM" && slot && level && target.source === "DEFAULT") {
      // A buy fill re-reads a template level for a stock we now own.
      rationale = rationaleFor(slot, level.value, direction, held, level.above);
    }
    if (hisRaise) rationale = raisedNote(target.rationale, current!.value, wanted!.value, op.rationale, addedTriggerRationale(action, predicate));
    const edited: Trigger = {
      ...target,
      predicate,
      action,
      rationale,
      ...(fireMode !== undefined ? { fireMode } : {}),
      ...(op.trimPct !== undefined ? { trimPct: op.trimPct } : {}),
      source: hisRaise ? "PRINCIPAL" : stamp(target),
    };
    // A changed condition or action is a new trigger to fire: it fires when it is true.
    const changed = !samePredicate(target.predicate, predicate) || action !== target.action;
    const next = stored.map((t) => (t.id === op.id ? (changed ? freshFire(edited) : edited) : t));

    const parts: string[] = [];
    // A condition that now reads another way (another side, measure or line) is said in full, before and after:
    // PANW's buy went from above to below at the same $350.52 on Nov 30, and its line said "wording updated".
    const reread = readsAs(tw) !== readsAs(predicate) || (swaps && !samePredicate(tw, predicate));
    if (reread) parts.push(`${sentenceOf(target)} → ${sentenceOf(edited)}`);
    if (!reread && wanted && current && wanted.value !== current.value) {
      let line = `${name} ${fmtValue(wanted.field, current.value)} → ${fmtValue(wanted.field, wanted.value)}`;
      if (held && target.action === "EXIT" && isSaleSlot(levelSlotOf(target, direction))) {
        const long = direction !== "SHORT";
        line += (long ? wanted.value > current.value : wanted.value < current.value)
          ? " (tightened)"
          : " (loosened)";
      }
      parts.push(line);
    }
    const onClose = (p: When) => waitsForClose(p);
    if (!reread && onClose(predicate) !== onClose(tw)) parts.push(`${name}: ${onClose(predicate) ? "fires on the close" : "fires intraday"}`);
    if (!reread && op.action && op.action !== target.action)
      parts.push(`${name}: ${target.action.toLowerCase()} → ${op.action.toLowerCase()}`);
    if (fireMode && fireMode !== fireModeOf(target)) parts.push(`${name}: ${fireModeWords({ action, fireMode })}`);
    if (op.trimPct !== undefined && op.trimPct !== trimPctOf(target)) parts.push(`${name}: size ${trimPctOf(target)}% → ${op.trimPct}%`);
    if (parts.length === 0 && rationale !== target.rationale)
      parts.push(`${name}: wording updated`);
    // Said, not dropped: "on the close" means nothing to a trigger that isn't
    // a price level. Alone, it comes back by id with the reason (a no-op the
    // save would drop unseen); with other changes, it rides on their line.
    const notOnClose = `${name}: on the close is for a typed price, an average or a % move, so its timing is as it was`;
    if (parts.length === 0) {
      if (closeNotApplied) return refuse("edit", op.id, `${name}: timing as it was`, `${notOnClose}.`);
      return refuse("edit", op.id, `${name}: no change`, "Nothing to change — the trigger already has these values.", { unchanged: true });
    }
    if (closeNotApplied) parts.push(notOnClose);
    // A second one in a price slot replaces the first, said in words: "Replaced "Sell if below $110" with "Sell if below $105"".
    const text = meta.replaces
      ? [`Replaced "${describeTrigger(target)}" with "${describeTrigger(edited)}"`, ...(closeNotApplied ? [notOnClose] : [])].join("; ")
      : parts.join("; ");
    // An edit that moves it to another kind (a new condition, a new action, the close setting) lands on the trigger
    // an add would: a price slot that is taken (the sale on the close set to sell during the day, beside the floor:
    // the second read of #1320), or a trigger that already says the same.
    const movesKind = swaps || triggerSlot(edited) !== triggerSlot(target) || levelSlotOf(edited, direction) !== levelSlotOf(target, direction);
    const clash = movesKind ? collision(stored.filter((t) => t.id !== op.id), edited, direction) : undefined;
    if (clash) return refuse("edit", op.id, text, `This stock already has "${describeTrigger(clash)}" (${short(clash.id)}). Edit that one instead, or remove it first.`);

    const blocked = ratchetHolds(next, op.id) ?? (changed ? capReason(next, op.id) : null);
    if (blocked) return refuse("edit", op.id, text, blocked, moves ? { to: wanted!.value } : {});
    commit(next, { op: "edit", id: op.id, ok: true, text });
  };

  const doRemove = (id: string) => {
    const target = stored.find((t) => t.id === id);
    if (!target) return refuse("remove", id, `Remove trigger ${short(id)}`, notStored(id));
    const text = `Removed: ${describeTrigger(target)}`;
    const owners = ownersReason(target);
    if (owners) return refuse("remove", id, text, owners);
    const next = stored.filter((t) => t.id !== id);
    const blocked = ratchetHolds(next, id);
    if (blocked) return refuse("remove", id, text, blocked);
    commit(next, { op: "remove", id, ok: true, text });
  };

  const doAdd = (trigger: Trigger) => {
    const wrongAction = actionProblem(trigger.action, { held }) ?? onAWatch(trigger.predicate);
    if (wrongAction) return refuse("add", trigger.id || mintId(), `Added: ${describeTrigger(trigger)}`, wrongAction);
    const existing = collision(stored, trigger, direction);
    if (existing) {
      // A price slot that is taken, or the same trigger already there: the add
      // becomes an edit of that one, which keeps its id and its fired state.
      const n = numberOf(trigger.predicate);
      const typed = shapeOf(trigger.predicate);
      // The add's "only on the close" comes with it: dropped here, an on-close
      // buy sent onto the buy already there stayed intraday (VST 09-28).
      const close = typed && !isGroup(typed) && typed.settings?.close !== undefined ? typed.settings.close === true : undefined;
      return doEdit(
        {
          op: "edit",
          id: existing.id,
          ...(n ? { value: n.value } : {}),
          action: trigger.action,
          rationale: trigger.rationale,
          ...(trigger.fireMode !== undefined ? { fireMode: trigger.fireMode } : {}),
          ...(trigger.trimPct !== undefined ? { trimPct: trigger.trimPct } : {}),
          ...(close !== undefined ? { close } : {}),
        },
        { above: typed ? levelOf(typed)?.above : undefined, replaces: levelSlotOf(trigger, direction) != null },
      );
    }
    const id = trigger.id || mintId();
    const text = `Added: ${describeTrigger(trigger)}`;
    const modeProblem = setsMode(trigger.action, trigger.fireMode);
    if (modeProblem) return refuse("add", id, text, modeProblem);
    const above = inheritedByBucket.get(triggerSlot(trigger));
    if (above && samePredicate(above.predicate, trigger.predicate) && fireModeOf(above) === fireModeOf(trigger)) {
      return refuse(
        "add",
        id,
        text,
        `Already in force from the ${above.level.toLowerCase()} rule — add a different value to override it on this stock.`,
      );
    }
    if (stored.length >= MAX_TRIGGERS) {
      return refuse("add", id, text, `A thesis carries at most ${MAX_TRIGGERS} triggers.`);
    }
    const next = [...stored, { ...trigger, id, source: stamp(trigger) }];
    const blocked = ratchetHolds(next, id) ?? capReason(next, id);
    if (blocked) return refuse("add", id, text, blocked);
    commit(next, { op: "add", id, ok: true, text });
  };

  const doReplace = (id: string, trigger: Trigger) => {
    const target = stored.find((t) => t.id === id);
    if (!target) return refuse("edit", id, `Change trigger ${short(id)}`, notStored(id));
    const owners = ownersReason(target);
    if (owners) return refuse("edit", id, `Change: ${describeTrigger(target)}`, owners);
    const sameSlot = triggerSlot(target) === triggerSlot(trigger);
    const clash = collision(stored.filter((s) => s.id !== id), trigger, direction);
    const text = `Changed: ${describeTrigger(target)} → ${describeTrigger(trigger)}`;
    const wrongAction = actionProblem(trigger.action, { held }) ?? onAWatch(trigger.predicate);
    if (wrongAction) return refuse("edit", id, text, wrongAction);
    const modeProblem = setsMode(trigger.action, trigger.fireMode);
    if (modeProblem) return refuse("edit", id, text, modeProblem);
    if (clash) {
      return refuse("edit", id, text, `This stock already has "${describeTrigger(clash)}". Edit that one instead.`);
    }
    if (
      sameSlot &&
      samePredicate(target.predicate, trigger.predicate) &&
      target.action === trigger.action &&
      fireModeOf(target) === fireModeOf(trigger) &&
      trimPctOf(target) === trimPctOf(trigger)
    ) {
      return refuse("edit", id, text, "Nothing to change — the trigger already says this.", { unchanged: true });
    }
    // The history belongs to the condition. Same slot: a new value for the
    // same rule keeps its id (a changed condition starts its fire state
    // fresh, below). Another slot: a different rule, so a new id and a clean
    // history (inherited rules keep theirs per stock under the id).
    let replaced: Trigger;
    if (sameSlot) {
      const was = numberOf(target.predicate);
      const now = numberOf(trigger.predicate);
      const moved =
        was && now && was.field === now.field && was.value !== now.value
          ? moveNumberInText(target.rationale, was.field, was.value, now.value)
          : null;
      // A new number takes the reason sent with it (MU 10-13: the $1,005 reason stayed on a $1,060 floor).
      // None sent: the owner's reads as the trigger in words; an agent's keeps the number moved in the old one.
      const numbers = (p: When) => conditionsOf(p).map((c) => c.value).join();
      const renumbered = numbers(target.predicate) !== numbers(trigger.predicate);
      const sent = trigger.rationale?.trim() || (actor === "PRINCIPAL" ? addedTriggerRationale(trigger.action, trigger.predicate) : "");
      replaced = {
        ...target,
        predicate: trigger.predicate,
        action: trigger.action,
        fireMode: trigger.fireMode,
        trimPct: trigger.trimPct,
        rationale: (renumbered && sent) || (moved ?? target.rationale),
        source: stamp(trigger),
      };
      // A changed condition or action is a new trigger to fire: it fires when it is true.
      if (!samePredicate(target.predicate, trigger.predicate) || target.action !== trigger.action) replaced = freshFire(replaced);
    } else {
      const { lastFiredAt: _f, firedFilings: _ff, firedReports: _fr, ...fresh } = trigger;
      void _f;
      void _ff;
      void _fr;
      // A playbook's trigger edited into another kind is still the playbook's: a playbook move takes it off with the rest.
      replaced = { ...fresh, id: mintId(), source: stamp(trigger), ...(target.playbook ? { playbook: target.playbook } : {}) };
    }
    const next = stored.map((t) => (t.id === id ? replaced : t));
    const blocked = ratchetHolds(next, replaced.id) ?? (samePredicate(target.predicate, replaced.predicate) && target.action === replaced.action ? null : capReason(next, replaced.id, id));
    if (blocked) return refuse("edit", id, text, blocked);
    commit(next, { op: "edit", id: replaced.id, ok: true, text });
  };

  const doLevel = (
    slot: SettableSlot,
    price: number,
    extra: { rationale?: string; basis?: "intraday" | "close" } = {},
  ) => {
    const occupants = stored.filter((t) => levelSlotOf(t, direction) === slot);
    if (!(price > 0) || !Number.isFinite(price)) {
      return refuse("edit", "", SLOT_LABEL[slot], `${SLOT_LABEL[slot].toLowerCase()} must be a positive number.`);
    }
    if (occupants.length > 0) {
      // The canonical one — the floor you hit first, the furthest target.
      const long = direction !== "SHORT";
      const keep = occupants.reduce((best, t) => {
        const a = numberOf(t.predicate)?.value ?? 0;
        const b = numberOf(best.predicate)?.value ?? 0;
        return (long ? a > b : a < b) ? t : best;
      });
      return doEdit(
        { op: "edit", id: keep.id, value: price, ...(extra.rationale?.trim() ? { rationale: extra.rationale.trim() } : {}) },
        { slotForText: slot, close: extra.basis === undefined ? undefined : extra.basis === "close" },
      );
    }
    const sided = predicateFor(slot, price, direction);
    const predicate: Condition = extra.basis === "close" ? { ...sided, settings: { close: true } } : sided;
    const action: TriggerAction = isSaleSlot(slot) ? "EXIT" : "REVIEW";
    const id = mintId();
    const text = `${SLOT_LABEL[slot]} set: ${money(price)}`;
    const fresh: Trigger = {
      id,
      predicate,
      action,
      rationale: extra.rationale?.trim() || rationaleFor(slot, price, direction, held, predicate.is === "above"),
    };
    const next = [...stored, { ...fresh, source: stamp(fresh) }];
    const blocked = ratchetHolds(next, id) ?? capReason(next, id);
    if (blocked) return refuse("add", id, text, blocked);
    commit(next, { op: "add", id, ok: true, text });
  };

  for (const id of contradicted) {
    const t = input.stored.find((s) => s.id === id);
    refuse(
      "edit",
      id,
      `Edit and remove: ${t ? describeTrigger(t) : `trigger ${short(id)}`}`,
      "Edited and removed in the same call — say which: send the edit or the removal, not both.",
    );
  }

  for (const op of [...input.ops.filter(deletes), ...input.ops.filter((o) => !deletes(o))]) {
    switch (op.op) {
      case "add":
        doAdd(op.trigger);
        break;
      case "edit":
        if (!contradicted.has(op.id)) doEdit(op);
        break;
      case "remove":
        if (!contradicted.has(op.id)) doRemove(op.id);
        break;
      case "replace":
        if (!contradicted.has(op.id)) doReplace(op.id, op.trigger);
        break;
      case "level":
        doLevel(op.slot, op.price, { rationale: op.rationale, basis: op.basis });
        break;
    }
  }

  const changed = results.some((r) => r.ok);
  return { triggers: changed ? applyTriggerDefaults(stored) : stored, results };
}

// ── The one check after all ops ─────────────────────────────────────────

export type LadderCheck =
  | { ok: true; note?: string }
  | { ok: false; error: "missing_enter_trigger"; message: string };

/**
 * The one check after all ops: the buy-trigger / sell-trigger rules of
 * `validateEnterTriggerRequired`. No order of a buy, floor and upside line
 * (gone 2026-11-16) and no reward/risk (gone 2026-11-04): a stock has
 * triggers and nothing else, and place_trade refuses a sale past the price.
 * A holding with no sale is the owner's setting (`holdingMustCarrySale`):
 * off, the check passes with a `note` the caller says in its reply.
 */
export function checkLadder(input: {
  triggers: Trigger[];
  inherited?: ResolvedTrigger[];
  direction: string | null;
  status: string | null;
  actor: ApplyTriggerOpsInput["actor"];
  /** The owner's "A holding must carry a sale" (`Account.holdingMustCarrySale`). Absent means on. */
  holdingMustCarrySale?: boolean;
}): LadderCheck {
  const { triggers, inherited = [], direction, status } = input;
  const guard = validateEnterTriggerRequired({
    direction: direction as "LONG" | "SHORT" | "PASS" | null,
    status: (status ?? "WATCHING") as "WATCHING" | "HOLDING" | "PROMOTED" | "PASSED" | "RETIRED",
    triggers: [...triggers, ...inherited],
    holdingMustCarrySale: input.holdingMustCarrySale,
  });
  if (!guard.ok) return { ok: false, error: "missing_enter_trigger", message: guard.note };
  return guard.note ? { ok: true, note: guard.note } : { ok: true };
}

/** The accepted ops, as stored on the audit row — text and identity only. */
export function acceptedOps(results: TriggerOpResult[]): Array<{ op: string; id: string; text: string }> {
  // One the owner approved in his chat says so: it is the agent's edit, landed on his word.
  return results.filter((r) => r.ok).map(({ op, id, text, ownersYes }) => ({ op, id, text: ownersYes ? `${text}, with your yes in the chat` : text }));
}
