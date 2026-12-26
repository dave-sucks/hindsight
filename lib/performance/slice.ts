/**
 * The Performance page's arithmetic: filtering, grouping and counting the rows
 * ./facts loads. Pure and safe in the browser, so a filter or a group-by click
 * fetches nothing. Every view on the page is one of these over one list of rows.
 */
import { gradePick, type DayBar } from "@/lib/discovery/pick-grades";
import { COMPLETED } from "@/lib/performance/agent-work-terms";
import type { RunFact, TradeFact } from "@/lib/performance/facts";

// ── Groups ───────────────────────────────────────────────────────────────

/** What a row is grouped by. A row with several keys counts in each, one with none in no group. */
export type KeyOf<T> = (row: T) => string | readonly string[];
export interface Group<T> { key: string; rows: T[] }

const keysOf = <T>(row: T, of: KeyOf<T>): readonly string[] => {
  const k = of(row);
  return typeof k === "string" ? [k] : k;
};

/** The rows under each key, the biggest group first. */
export function groupBy<T>(rows: readonly T[], of: KeyOf<T>): Group<T>[] {
  const out = new Map<string, T[]>();
  for (const row of rows) for (const k of keysOf(row, of)) out.set(k, [...(out.get(k) ?? []), row]);
  return [...out.entries()].map(([key, rs]) => ({ key, rows: rs })).sort((a, b) => b.rows.length - a.rows.length || a.key.localeCompare(b.key));
}

/** How many rows under each key. */
export function tally<T>(rows: readonly T[], of: KeyOf<T>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) for (const k of keysOf(row, of)) out[k] = (out[k] ?? 0) + 1;
  return out;
}

// ── Filters ──────────────────────────────────────────────────────────────

/** A way to narrow a chart's rows: what each row is under it. A row with several keys passes when any one is picked. */
export interface FilterDef<T> { id: string; label: string; of: KeyOf<T>; order?: readonly string[]; fixed?: Record<string, string> }
/** What is picked in each filter, by its id. Nothing picked in a filter means all. */
export type Picks = Record<string, readonly string[]>;
export interface FilterMenu { id: string; label: string; options: string[] }

/** The rows that pass every filter with something picked. The one place a chart's filters are applied. */
export function filterRows<T>(rows: readonly T[], defs: ReadonlyArray<FilterDef<T>>, picks: Picks): T[] {
  const on = defs.filter((d) => picks[d.id]?.length);
  if (!on.length) return [...rows];
  return rows.filter((row) => on.every((d) => keysOf(row, d.of).some((k) => picks[d.id].includes(k))));
}

/** A filter's choices: the keys the rows have, in the filter's own order, else the biggest group first, and any key already picked. */
export function optionsOf<T>(rows: readonly T[], def: FilterDef<T>, picked: readonly string[] = []): string[] {
  const present = groupBy(rows, def.of).map((g) => g.key);
  const order = def.order ?? (def.fixed ? Object.keys(def.fixed) : null);
  const ranked = order ? [...order.filter((k) => present.includes(k)), ...present.filter((k) => !order.includes(k))] : present;
  return [...ranked, ...picked.filter((k) => !ranked.includes(k))];
}

/** The menus a chart's filter shows, from the rows before any filter narrows them. */
export function filterMenus<T>(rows: readonly T[], defs: ReadonlyArray<FilterDef<T>>, picks: Picks): FilterMenu[] {
  return defs.map((d) => ({ id: d.id, label: d.label, options: optionsOf(rows, d, picks[d.id] ?? []) }));
}

// ── Time ─────────────────────────────────────────────────────────────────

export type Bucket = "day" | "week";
const DAY = 86_400_000;
const noon = (ymd: string) => new Date(`${ymd}T12:00:00Z`);
const ymdOf = (d: Date) => d.toISOString().slice(0, 10);

/** The day itself, or the Monday of its week. */
export function bucketOf(ymd: string, by: Bucket): string {
  if (by === "day") return ymd;
  const d = noon(ymd);
  return ymdOf(new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY));
}

/** The day `days` before a day. */
export function daysBefore(ymd: string, days: number): string {
  return ymdOf(new Date(noon(ymd).getTime() - days * DAY));
}

/** Every weekday (or week) from `since` to `until`, so a quiet day is an empty bar, not a missing one. */
export function bucketsBetween(since: string, until: string, by: Bucket): string[] {
  const out: string[] = [];
  for (let d = noon(since); ymdOf(d) <= until; d = new Date(d.getTime() + DAY)) {
    const weekend = d.getUTCDay() === 0 || d.getUTCDay() === 6;
    const b = bucketOf(ymdOf(d), by);
    if ((by === "week" || !weekend) && out[out.length - 1] !== b) out.push(b);
  }
  return out;
}

export const OTHER = "Other";
export interface Series { keys: string[]; data: Array<Record<string, number | string>> }

/** The `top` biggest groups by name, for a chart that keeps its named groups (and their colours) while a filter narrows the rows. A group called Other is the rest already. */
export function topKeys<T>(rows: readonly T[], of: KeyOf<T>, top = 5): string[] {
  return groupBy(rows, of).map((g) => g.key).filter((k) => k !== OTHER).slice(0, top);
}

/**
 * One row per day or week, one figure per group: a chart's data. The groups in
 * `keep` hold their name and order (the `top` biggest when none are given); the
 * rest fold into "Other". The figure is the count unless `measure` says
 * otherwise (a sum of tokens, a typical time).
 */
export function overTime<T extends { date: string }>(
  rows: readonly T[],
  of: KeyOf<T>,
  opts: { by: Bucket; since: string; until: string; keep?: readonly string[]; top?: number; measure?: (rows: T[]) => number | null },
): Series {
  const present = new Set(rows.flatMap((r) => keysOf(r, of)));
  const named = (opts.keep ?? topKeys(rows, of, opts.top ?? 5)).filter((k) => present.has(k));
  const kept = new Set(named);
  const keys = present.size > kept.size ? [...named, OTHER] : named;
  const cell = new Map<string, T[]>();
  for (const row of rows) {
    const b = bucketOf(row.date, opts.by);
    for (const k of new Set(keysOf(row, of).map((x) => (kept.has(x) ? x : OTHER)))) cell.set(`${b}|${k}`, [...(cell.get(`${b}|${k}`) ?? []), row]);
  }
  // A weekend day with rows (a Sunday discovery) gets its bar too.
  const buckets = [...new Set([...bucketsBetween(opts.since, opts.until, opts.by), ...rows.map((r) => bucketOf(r.date, opts.by))])].sort();
  const figure = (rs: T[] | undefined) => (rs?.length ? (opts.measure ? opts.measure(rs) ?? 0 : rs.length) : 0);
  return { keys, data: buckets.map((bucket) => ({ bucket, ...Object.fromEntries(keys.map((k) => [k, figure(cell.get(`${bucket}|${k}`))])) })) };
}

// ── Runs ─────────────────────────────────────────────────────────────────

export const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : null);
const round1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10);
export const nums = (xs: Array<number | null | undefined>): number[] => xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x));

/** The value a share `p` (0 to 1) of the list is at or under; null for an empty list. */
export function percentile(xs: number[], p: number): number | null {
  if (!xs.length) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))];
}

export interface RunStats {
  runs: number; failed: number;
  /** Completed of those that ended; null when none has. */
  completedPct: number | null;
  /** Half the runs took this long or less, in seconds. */
  typicalSeconds: number | null;
  tokens: number; avgTokens: number | null;
}

export function runStats(runs: readonly RunFact[]): RunStats {
  const completed = runs.filter((r) => r.end === COMPLETED).length;
  const failed = runs.filter((r) => r.failed).length;
  const tokens = nums(runs.map((r) => r.tokens));
  return {
    runs: runs.length, failed, completedPct: completed + failed ? Math.round((1000 * completed) / (completed + failed)) / 10 : null,
    typicalSeconds: percentile(nums(runs.map((r) => r.seconds)), 0.5),
    tokens: sum(tokens), avgTokens: tokens.length ? Math.round(sum(tokens) / tokens.length) : null,
  };
}

// ── Against the S&P ──────────────────────────────────────────────────────

/** How long a decision or a proposal is followed, in trading days: every five, to sixty. */
export const AFTER_DAYS = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] as const;
export type AfterDays = (typeof AFTER_DAYS)[number];
/** Fewer results than this and the average is left out: one stock would move it by points. */
export const ENOUGH = 10;

/** The stock less the S&P after a moment, at each of `AFTER_DAYS`, a fraction (0.05 = 5 points ahead); null until it is that old, or with no price. Graded as a discovery pick is. */
export function resultsAfter(at: Date, stock: readonly DayBar[], spy: readonly DayBar[]): Array<number | null> {
  const { horizons } = gradePick(at, stock, spy, AFTER_DAYS);
  return AFTER_DAYS.map((d) => { const g = horizons[d]; return g.status === "graded" ? Math.round(g.excess * 1e4) / 1e4 : null; });
}

/** The average of those results that many trading days after; null under `ENOUGH`. */
export function averageAfter(rows: ReadonlyArray<{ after: ReadonlyArray<number | null> }>, days: AfterDays): number | null {
  const got = nums(rows.map((r) => r.after[AFTER_DAYS.indexOf(days)]));
  return got.length >= ENOUGH ? sum(got) / got.length : null;
}

// ── Closed trades ────────────────────────────────────────────────────────

export interface TradeStats { trades: number; wins: number; losses: number; winRatePct: number; avgWinPct: number | null; avgLossPct: number | null; realizedPnl: number }

/** The trader's figures for a list of closed trades. */
export function tradeStats(trades: readonly TradeFact[]): TradeStats {
  const wins = trades.filter((t) => t.outcome === "WIN");
  const losses = trades.filter((t) => t.outcome === "LOSS");
  return {
    trades: trades.length, wins: wins.length, losses: losses.length, winRatePct: trades.length ? Math.round((100 * wins.length) / trades.length) : 0,
    avgWinPct: round1(mean(nums(wins.map((t) => t.gainPct)))), avgLossPct: round1(mean(nums(losses.map((t) => t.gainPct)))),
    realizedPnl: Math.round(sum(nums(trades.map((t) => t.realizedPnl))) * 100) / 100,
  };
}

/** Where each trade's result lands, in % of what we paid. */
export const RESULT_BANDS: Array<{ label: string; from: number; to: number }> = [
  { label: "Below −15%", from: -Infinity, to: -15 }, { label: "−15 to −10%", from: -15, to: -10 },
  { label: "−10 to −5%", from: -10, to: -5 }, { label: "−5 to 0%", from: -5, to: 0 },
  { label: "0 to 5%", from: 0, to: 5 }, { label: "5 to 10%", from: 5, to: 10 },
  { label: "10 to 20%", from: 10, to: 20 }, { label: "Above 20%", from: 20, to: Infinity },
];

/** The band a trade's result falls in; null when it has no price. */
export const bandOf = (gainPct: number | null): string | null => (gainPct == null ? null : RESULT_BANDS.find((b) => gainPct >= b.from && gainPct < b.to)?.label ?? null);
