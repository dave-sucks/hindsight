/**
 * The condition shape: one fixed shape for every trigger condition.
 *
 *   watch (the measure) · is (its button) · value (what you type) or variable (what you insert) · settings
 *
 * Everything about a measure (its tab, buttons, input, settings, words,
 * slot, the actions it can take, and what it refuses)
 * lives on its catalog entry in ./measures. Nothing else branches on a
 * measure. docs/plans/TRIGGER_TYPES.md §3, §5 and §6.
 *
 * Pure and client-safe: types only.
 */

/** The six types in the Add trigger menu. Each groups some measures. */
export type TriggerType = "price" | "indicator" | "earnings" | "filing" | "news" | "schedule";

/** The measures: one catalog entry each (./measures). */
export type Watch =
  | "price"
  | "move"
  | "market"
  | "market_turn"
  | "volume"
  | "strength"
  | "gap"
  | "trend"
  | "higher_low"
  | "fund"
  | "group_move"
  | "report"
  | "filing"
  | "insiders"
  | "note"
  | "repeat"
  | "from_date";

/** A measure's buttons. A measure with one choice has no buttons and no `is`: its input says the word. */
/** "on": a named day (the date-count measure's, its day in `settings.date`). */
export type Direction = "below" | "above" | "near" | "before" | "after" | "on";

/** A price a condition can be measured against instead of a typed number. */
export type PriceVariable =
  | "prev_close"
  | "close_5d"
  | "close_20d"
  | "entry"
  | "peak"
  | "sma20"
  | "sma50"
  | "sma150"
  | "sma200"
  | "high20"
  | "low20"
  | "high52"
  | "low52"
  | "street_avg"
  | "street_high"
  | "street_low";

/** A date a day count is measured from. */
export type DateVariable = "buy" | "event";

/** What a filing condition waits for: any filing of a tier, one 8-K item ("item:5.02") or one form ("form:S-3"). */
export type FilingVariable = "tier:MATERIAL" | "tier:RED" | `item:${string}` | `form:${string}`;

export type VariableId = PriceVariable | DateVariable | FilingVariable;

export type SettingValue = number | boolean | string;

/** A condition's settings. Which keys it may carry is declared on its measure. */
export type Settings = Readonly<Record<string, SettingValue>>;

/**
 * Where a number may sit, and how a refusal says so. The form, the save and
 * the agents' schema all read it (./range), so they refuse the same number
 * with the same sentence: "Volume takes more than 0× and up to 50×; 60× isn't."
 */
export interface Range {
  /** Who the sentence is about: "Volume", "A trail". */
  what: string;
  /** "$" before the number; "%", "×" right after it; " days" after the last bound only. */
  unit?: string;
  /** Inclusive bounds. */
  min?: number;
  max?: number;
  /** Exclusive bounds: more than `over`, under `under`. */
  over?: number;
  under?: number;
  integer?: boolean;
  /** Said after the refusal: why the bound is there. */
  why?: string;
}

export interface SettingDef {
  key: string;
  /** Where its number may sit, when it is a number. */
  range?: Range;
  /**
   * The select above the input. A setting with no options is one only an agent writes; the form carries it unchanged.
   * `pill` is the pill's own word for a choice ("1M"), "" when the pill says it without words (the close's icon).
   */
  options?: readonly { value: SettingValue; label: string; pill?: string }[];
  /** The select's name, for screen readers. */
  label?: string;
  default?: SettingValue;
  /** Part of the rule's identity: strength over 1 month and over 6 months are two rules, not one at two values. */
  identity?: boolean;
  /**
   * true: raising it, or turning it on, protects less, so on a sale it counts as loosening the stop.
   * A function, for a setting whose direction depends on the condition: does moving it from `was` to `now` protect less?
   */
  looser?: boolean | ((was: SettingValue | undefined, now: SettingValue | undefined, c: Condition) => boolean);
  /** Added to the sentence when set: ", counting from the day after". */
  words?: (v: SettingValue, s: Settings) => string;
  /** A day, written YYYY-MM-DD (a named day's date), not a number. */
  date?: boolean;
  /** What its choices mean, in the agents' form (the owner reads the labels). */
  means?: string;
}

export interface Condition {
  watch: Watch;
  is?: Direction;
  /** What you type. Absent when a variable stands in for it. */
  value?: number;
  /** What you insert: in place of the value, or what a % or a day count is measured from. */
  variable?: VariableId;
  settings?: Settings;
}

/** Two or more conditions that must all hold ("below $46.92 on the close, on 1.5× volume"). One level deep. */
export interface Group {
  match: "all";
  conditions: Condition[];
}

export type When = Condition | Group;

export function isGroup(w: When): w is Group {
  return typeof w === "object" && w != null && "match" in w && Array.isArray((w as Group).conditions);
}

/** Every plain condition in a When, in order. */
export function conditionsOf(w: When): Condition[] {
  return isGroup(w) ? w.conditions : [w];
}
