/**
 * The catalog: every measure, one entry each, grouped into the six types of
 * the Add trigger menu.
 *
 *   type (the menu) → measure (the tab) → settings · buttons · value input
 *
 * The dialog, the popover, the words, the slot, the checks and the
 * translator read the entries (./measures); nothing else branches on a
 * measure. docs/plans/TRIGGER_TYPES.md §6.
 *
 * Pure and client-safe.
 */

import type { MeasureDef } from "./measure";
import { gap, groupFund, groupMove, higherLow, strength, trend, volume } from "./measures/indicator";
import { report } from "./measures/earnings";
import { filing, insiders } from "./measures/filing";
import { market, marketTurn } from "./measures/market";
import { note } from "./measures/news";
import { move, price } from "./measures/price";
import { fromDate, repeat } from "./measures/schedule";
import type { Condition, SettingDef, SettingValue, TriggerType, VariableId, Watch, When } from "./types";
import { isGroup } from "./types";

export const MEASURES: Readonly<Record<Watch, MeasureDef>> = {
  price,
  move,
  market,
  market_turn: marketTurn,
  volume,
  strength,
  gap,
  trend,
  higher_low: higherLow,
  fund: groupFund,
  group_move: groupMove,
  report,
  filing,
  insiders,
  note,
  repeat,
  from_date: fromDate,
};

/** The measures a stock's trigger can use: every one but the account's own. */
export const STOCK_MEASURES: readonly MeasureDef[] = Object.values(MEASURES).filter((m) => !m.account);

export interface TypeDef {
  id: TriggerType;
  label: string;
  /** A new trigger of this type starts as a buy or a sale; the rest start as a review. */
  trades?: boolean;
  measures: readonly MeasureDef[];
}

const TYPES: readonly Omit<TypeDef, "measures">[] = [
  { id: "price", label: "Price", trades: true },
  { id: "indicator", label: "Indicator" },
  { id: "earnings", label: "Earnings" },
  { id: "filing", label: "Filing" },
  { id: "news", label: "News" },
  { id: "schedule", label: "Schedule" },
];

export const TRIGGER_TYPES: readonly TypeDef[] = TYPES.map((t) => ({
  ...t,
  measures: STOCK_MEASURES.filter((m) => m.type === t.id),
}));

export function typeDef(type: TriggerType): TypeDef {
  return TRIGGER_TYPES.find((t) => t.id === type)!;
}

export function measureOf(c: Condition): MeasureDef {
  return MEASURES[c.watch];
}

/** The settings a condition can carry: its measure's. */
export function settingDefs(c: Condition): readonly SettingDef[] {
  return measureOf(c).settings ?? [];
}

/**
 * The condition with only the settings its measure declares. A key a stored
 * trigger still carries after it was deleted (a trail's startOnceUpPct) is dropped on every read and write.
 * A key nothing reads is dropped, never stored: a key its measure doesn't
 * declare would otherwise be picked up (a `close` for the close pass) while its
 * reader ignores it (the old gate dropped such keys the same way).
 */
export function declaredOnly<W extends When>(w: W): W {
  if (isGroup(w)) {
    const conditions = w.conditions.map(declaredOnly);
    return (conditions.every((c, i) => c === w.conditions[i]) ? w : { ...w, conditions }) as W;
  }
  const c = w as Condition;
  if (!c.settings) return w;
  const keys = new Set(settingDefs(c).map((s) => s.key));
  const kept = Object.entries(c.settings).filter(([k]) => keys.has(k));
  if (kept.length === Object.keys(c.settings).length) return w;
  const { settings: _dropped, ...rest } = c;
  void _dropped;
  return (kept.length ? { ...rest, settings: Object.fromEntries(kept) } : rest) as W;
}

export function settingOf(c: Condition, key: string): SettingValue | undefined {
  return c.settings?.[key] ?? settingDefs(c).find((s) => s.key === key)?.default;
}

/** A setting changed in the form. The default is stored as nothing, the way an agent writes it. */
export function withSetting(c: Condition, key: string, v: SettingValue): Condition {
  const rest = Object.fromEntries(Object.entries(c.settings ?? {}).filter(([k]) => k !== key));
  const def = settingDefs(c).find((s) => s.key === key);
  const settings = def && v === def.default ? rest : { ...rest, [key]: v };
  return { ...c, settings: Object.keys(settings).length ? settings : undefined };
}

/** A new variable. */
export function withVariable(c: Condition, id: VariableId | undefined): Condition {
  return { ...c, variable: id };
}
