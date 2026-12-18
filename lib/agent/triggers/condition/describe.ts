/**
 * The words. A condition reads as its form's two halves: the direction (the
 * button's label, or the measure's one word) and the value (what the input
 * holds, what it is measured from, and any setting that isn't the default):
 *
 *   below · $868        below · 15% from the high        every · 30 days
 *
 * The pill, the popover and the dialog all say it this way. The pill says it
 * shortest, from each word's `pill` beside it ("50d avg", "from high", the
 * close an icon); the popover and every sentence an agent reads say it whole.
 * docs/plans/TRIGGER_TYPES.md §6.
 *
 * Pure and client-safe.
 */

import { measureOf, settingDefs } from "./catalog";
import type { PillPart } from "./measure";
import type { Condition, When } from "./types";
import { conditionsOf, isGroup } from "./types";
import { shapeOf } from "./valid";
import { isWindowIn, levelOf } from "./rules";
import { variableDef } from "./variables";
import { money } from "./words";
import { namedDayOf } from "./measures/schedule";

export { money } from "./words";

const ACTION_LABEL: Readonly<Record<string, string>> = { ENTER: "Buy if", ADD: "Add if", TRIM: "Trim if", EXIT: "Sell if", STOP_WATCHING: "Stop watching if", RUN_PORTFOLIO_MANAGER: "Run the Portfolio Manager if" };

/** "Sell if", "Stop watching if", "Review if": the action's own words, whatever the stock's state. */
export function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? "Review if";
}

/** The word before a row of pills: a trim's pill starts "N% if" itself, so its row says "Trim". */
export function rowLabel(action: string): string {
  return action === "TRIM" ? "Trim" : actionLabel(action);
}

/** The share of the position a trim sells when it names none: half. */
export const DEFAULT_TRIM_PCT = 50;

/** A trim's size, in every On fire mode. */
export function trimPctOf(t: { trimPct?: number | null }): number {
  return t.trimPct ?? DEFAULT_TRIM_PCT;
}

/**
 * Fired, and no market close has found its condition false since: it does
 * not fire again until one does (the 16:20 ET pass stamps `falseAtCloseAt`).
 * One that never fired, or whose condition or action changed since it fired
 * (the change clears `lastFiredAt`), is not.
 */
export function firedSinceFalseClose(t: { lastFiredAt?: string | null; falseAtCloseAt?: string | null }): boolean {
  if (t.lastFiredAt == null) return false;
  return t.falseAtCloseAt == null || new Date(t.falseAtCloseAt).getTime() <= new Date(t.lastFiredAt).getTime();
}

/** When a fired trigger can fire again, in words: "after a close back above $150". */
export function firesAgainWords(t: { predicate: unknown }): string {
  const w = shapeOf(t.predicate);
  // A named day stays true once it has come: it fires once, and comes off at the close after its fire is answered (spent-days.ts).
  if (w && !isGroup(w) && namedDayOf(w)) return "never (a named day fires once; it comes off at the close after its fire is answered)";
  const level = w ? levelOf(w) : null;
  return level ? `after a close back ${level.above ? "below" : "above"} ${money(level.value)}` : "after a close where it no longer holds";
}

/** The action as a trigger says it; a trim names its size: "Trim 30% if". */
export function triggerLabel(t: { action: string; trimPct?: number | null }): string {
  return t.action === "TRIM" ? `Trim ${trimPctOf(t)}% if` : actionLabel(t.action);
}

/**
 * The two halves: "below" and "$868". `short` is the pill's own: its shorter words, the measure's usual
 * variable left off, and the close an icon (`close`) instead of "· only on the close".
 */
export function conditionParts(c: Condition, short = false): PillPart {
  const m = measureOf(c);
  const button = m.buttons?.find((b) => b.is === c.is);
  // The button's label mid-sentence: its first letter down, a name inside it ("the S&P") kept. A pill word is written as shown.
  const said = button?.label ?? m.word ?? "";
  const label = (short ? (button?.pill ?? m.pillWord) : undefined) ?? said.charAt(0).toLowerCase() + said.slice(1);
  const value = valueText(c, "chip", short);
  if (!short) return { label, value };
  const part = m.pillSays?.(c, value) ?? { label, value };
  return c.settings?.close === true ? { ...part, close: true } : part;
}

/** The value half. `say` is "chip" in the popover and "words" in a sentence (the variable's own words); `short`, the pill's. */
function valueText(c: Condition, say: "chip" | "words" = "chip", short = false): string {
  const m = measureOf(c);
  const v = m.value;
  const pill = short ? v.pill : undefined;
  const vars = m.variables;
  const def = c.variable ? variableDef(c.variable) : undefined;
  const chip = def ? (short ? (def.pill ?? def.chip) : def[say]) : undefined;
  let text: string;
  if (vars?.mode === "replace" && chip) text = chip;
  else if (v.none) text = chip ?? pill?.placeholder ?? v.placeholder;
  // A named day has no number: its date setting says the day.
  else if (c.is != null && v.noneFor?.includes(c.is)) text = "";
  // A playbook template's chart level ("{pivot}") reads as written (lib/agent/knowledge/playbook-templates).
  else if (typeof (c.value as unknown) === "string") text = String(c.value);
  else if ((c.value ?? 0) === 0 && v.zero) text = v.zero;
  else {
    const n = c.value ?? 0;
    const prefix = pill?.prefix ?? v.prefix;
    const said = pill?.suffix ?? v.suffix;
    const number = prefix === "$" ? money(n) : `${prefix ? `${prefix} ` : ""}${n}`;
    const suffix = n === 1 && said === "days" ? "day" : said;
    text = number + (suffix ? (/^[%×+]/.test(suffix) ? suffix : ` ${suffix}`) : "");
  }
  if (vars?.mode === "from" && chip && !(short && c.variable === vars.usual)) text += ` ${vars.word ? vars.word(c) : "from"} ${chip}`;
  // A setting shows only when it isn't the default: "· only on the close", ", counting from the day after".
  const set = c.settings ?? {};
  for (const s of settingDefs(c)) {
    const value = set[s.key];
    if (value === undefined || value === s.default) continue;
    const option = s.options?.find((o) => o.value === value);
    const optionText = option ? (short && option.pill !== undefined ? option.pill : option.label.toLowerCase()) : null;
    if (optionText) text += ` · ${optionText}`;
    else if (!option && s.words) text += s.words(value, set);
  }
  return text;
}

/** A condition in a sentence: the measure's own phrase if it has one, else its two halves in words. */
export function conditionText(c: Condition): string {
  const m = measureOf(c);
  const words = valueText(c, "words");
  return m.says?.(c, words) ?? `${conditionParts(c).label} ${words}`.trim();
}

/** A condition on a flagged stock's tag: the measure's own `why` if it has one, else its sentence words. */
export function whyText(w: When): string {
  return joined(w, (c) => {
    const m = measureOf(c);
    return m.why ? m.why(c, valueText(c, "words")) : conditionText(c);
  });
}

/**
 * The conditions of one trigger as one sentence. A window inside an "and" is the days the others may hold in
 * ("within 70 days before the event date"); after a fact about the past, what holds today says "is now"
 * ("it has been up 10% from what we paid and is now below what we paid").
 */
function joined(w: When, say: (c: Condition) => string): string {
  let afterPast = false;
  return conditionsOf(w)
    .map((c) => {
      const m = measureOf(c);
      const past = m.past?.(c) === true;
      const text = `${isWindowIn(w, c) ? "within " : ""}${afterPast && !past && !m.timed ? "is now " : ""}${say(c)}`;
      afterPast ||= past;
      return text;
    })
    .join(" and ");
}

/** A stored condition for a tag, without the action: "down 12% from the high since we bought". */
export function conditionWhy(p: unknown): string {
  const w = shapeOf(p);
  return w ? whyText(w) : "a removed condition";
}

/**
 * "Only on the close" said once, at the end, when every part of an "and" waits for it: "within 2% of the
 * 50-day average and up 1% from yesterday's close · only on the close". When only some parts wait, each says its own.
 */
function closeSaidOnce(w: When): string | null {
  const parts = conditionsOf(w);
  if (!isGroup(w) || parts.length < 2) return null;
  const labels = parts.map((c) => (c.settings?.close === true ? settingDefs(c).find((s) => s.key === "close")?.options?.find((o) => o.value === true)?.label : undefined));
  return labels.every(Boolean) ? ` · ${String(labels[0]).toLowerCase()}` : null;
}

function withoutClose(c: Condition): Condition {
  const settings = { ...c.settings };
  delete settings.close;
  return { ...c, settings };
}

export function whenText(w: When): string {
  const once = closeSaidOnce(w);
  return once ? joined(w, (c) => conditionText(withoutClose(c))) + once : joined(w, conditionText);
}

/** The whole trigger: "Sell if below $868". A clock has no "if": "Review every 30 days". */
export function triggerText(action: string, w: When): string {
  return labelled(actionLabel(action), w);
}

function labelled(label: string, w: When): string {
  return `${!isGroup(w) && measureOf(w).timed ? label.replace(/ if$/, "") : label} ${whenText(w)}`;
}

/**
 * A trigger's pill: two halves per condition, with "and" between conditions. `short` is the pill itself
 * ("above 6%"); the popover and every sentence say it whole ("above 6% from yesterday's close").
 */
export function pillParts(w: When, short = false): PillPart[] {
  return conditionsOf(w).map((c) => conditionParts(c, short));
}

/**
 * A stored trigger in words, the way the pill and every agent read it: "Sell
 * if below $868", "Stop watching if below $46.50", "Trim 30% if above $150".
 * A removed condition reads as one, never as a blank.
 */
export function sentenceOf(t: { action: string; predicate: unknown; trimPct?: number | null }): string {
  const w = shapeOf(t.predicate);
  const label = triggerLabel(t);
  return w ? labelled(label, w) : `${label} a removed condition`;
}

/** A stored condition in words, without the action: "below $868". */
export function conditionSentence(p: unknown): string {
  const w = shapeOf(p);
  return w ? whenText(w) : "a removed condition";
}
