/**
 * The checks: what's wrong with a condition, in one plain sentence, or null,
 * and which variables the {x} menu offers. The form shows the message under
 * the input. A check never changes the form, it only says what to fix. The
 * rules that belong to one measure live on its entry (`check`); these are
 * the ones every measure shares. docs/plans/TRIGGER_TYPES.md §3.2.
 *
 * Pure and client-safe.
 */

import { measureOf, settingDefs, settingOf, withSetting } from "./catalog";
import { namedDayOf } from "./measures/schedule";
import type { CheckContext } from "./measure";
import type { Condition, Direction, SettingDef, When } from "./types";
import { conditionsOf, isGroup } from "./types";
import { variableDef, type VariableDef } from "./variables";
import { capitalise } from "./words";
import { isLevel, isWindowIn } from "./rules";
import { conditionRefusal } from "./range";
import { MARKET_IS_THE_ACCOUNTS } from "./actions";

export type { CheckContext } from "./measure";

/**
 * The variables the {x} menu offers: the ones today's checker can read with
 * this condition's button, at this level. A menu never offers a variable that
 * would then refuse to save.
 */
/**
 * The choices a setting's select offers: the one chosen, and each the condition still saves with. A condition
 * that saves never gets a choice that would then refuse it (down from yesterday's close isn't offered "At the
 * high since we bought", F3); one that doesn't save yet is offered every choice.
 */
export function settingOptions(c: Condition, s: SettingDef): NonNullable<SettingDef["options"]> {
  const options = s.options ?? [];
  const probe: Condition = { ...c, value: c.value ?? 1 };
  if (!measureOf(c).fits(probe)) return options;
  const chosen = settingOf(c, s.key);
  return options.filter((o) => o.value === chosen || measureOf(c).fits(withSetting(probe, s.key, o.value)));
}

export function variableOptions(c: Condition, ctx: CheckContext): readonly VariableDef[] {
  const vars = measureOf(c).variables;
  if (!vars) return [];
  return vars.options.filter((o) => {
    if (o.position && ctx.level === "THESIS" && !ctx.held) return false;
    const option: Condition = { ...c, variable: o.id, value: c.value ?? 1, settings: undefined };
    return measureOf(option).fits(option) && levelProblem(option, ctx) == null;
  });
}

/** A new button. A variable the new button can't take is dropped, and the line under the input asks for another. */
export function withDirection(c: Condition, is: Direction, ctx: CheckContext): Condition {
  const next: Condition = { ...c, is };
  if (next.variable && !variableOptions(next, ctx).some((o) => o.id === next.variable)) delete next.variable;
  // A button with no number (a named day) drops the number; leaving it drops its day.
  const noneFor = measureOf(c).value.noneFor ?? [];
  if (noneFor.includes(is)) delete next.value;
  else if (c.is && noneFor.includes(c.is) && next.settings) {
    const dated = new Set(settingDefs(c).filter((s) => s.date).map((s) => s.key));
    const kept = Object.entries(next.settings).filter(([k]) => !dated.has(k));
    if (kept.length) next.settings = Object.fromEntries(kept);
    else delete next.settings;
  }
  return next;
}

export function conditionProblem(c: Condition, ctx: CheckContext): string | null {
  const m = measureOf(c);
  const replaced = m.variables?.mode === "replace" && c.variable != null;

  const noNumber = c.is != null && m.value.noneFor?.includes(c.is);
  if (noNumber && !settingDefs(c).some((s) => s.date && c.settings?.[s.key] != null)) return "Pick the day.";
  if (!m.value.none && !noNumber && !replaced && c.value == null && m.value.zero == null) return m.value.missing ?? "Enter a number.";
  // A named day counts from nothing: its day is the date.
  if (m.variables?.required && !c.variable && !noNumber) return m.variables.required;
  if (c.variable && variableDef(c.variable).position && ctx.level === "THESIS" && !ctx.held) {
    return "What we paid and the high since we bought exist only once we own the stock.";
  }
  const own = m.check?.(c, ctx);
  if (own) return own;
  if (c.variable && m.variables && !variableOptions(c, ctx).some((o) => o.id === c.variable)) {
    const button = m.buttons?.find((b) => b.is === c.is)?.label ?? m.word ?? "this";
    return `${capitalise(variableDef(c.variable).chip)} doesn't work with ${button}. Pick another with the {x} button.`;
  }
  // The same sentence the save refuses with, so the form and the server agree.
  const refused = conditionRefusal(c);
  if (refused) return refused;
  return levelProblem(c, ctx);
}

/** The first problem in a trigger's condition(s), including the rules for two. */
export function whenProblem(w: When, ctx: CheckContext): string | null {
  if (isGroup(w)) {
    if (w.conditions.length !== 2 || w.conditions.some(isGroup)) return "A trigger built here takes one condition or two.";
    if (conditionsOf(w).some((c) => measureOf(c).timed && !isWindowIn(w, c))) return "A schedule stands alone. Add it as its own trigger.";
    if (conditionsOf(w).every((c) => isWindowIn(w, c))) return "A window needs a condition beside it.";
  }
  for (const c of conditionsOf(w)) {
    const problem = conditionProblem(c, ctx);
    if (problem) return problem;
  }
  return null;
}

/** At an analyst or the account a rule has to mean the same thing on every stock, so it can't hold a typed price. */
function levelProblem(w: When, ctx: CheckContext): string | null {
  if (ctx.level === "THESIS") return null;
  // A named day is one stock's day: every stock added later would inherit a day that has passed.
  if (conditionsOf(w).some((c) => namedDayOf(c) != null)) return "A named day can't be a standing rule: every stock added later would take a day that may have passed. Put it on the stock.";
  if (!conditionsOf(w).some(isLevel)) return null;
  return "That can't be a standing rule: it has to mean the same thing on every stock.";
}

/**
 * What the add paths refuse, at the server: a trigger built by hand is one
 * condition or two plain ones, a schedule stands alone, and a standing rule
 * can't hold a typed price. (The form's own checks above are the dialog's.)
 */
export function addProblem(w: When, level: CheckContext["level"]): string | null {
  if (conditionsOf(w).some((c) => measureOf(c).account)) return MARKET_IS_THE_ACCOUNTS;
  if (isGroup(w)) {
    if (w.conditions.length !== 2) return "A trigger built by hand takes two conditions.";
    if (w.conditions.some(isGroup)) return "A condition can't itself be two conditions.";
    if (conditionsOf(w).some((c) => measureOf(c).timed && !isWindowIn(w, c))) return "A day count is a schedule, not a condition — add it as its own trigger.";
  }
  return levelProblem(w, { level, held: true });
}
