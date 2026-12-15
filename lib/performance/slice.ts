/**
 * The Performance page's arithmetic: filtering, grouping and counting the rows
 * ./facts loads. Pure and safe in the browser, so a filter or a group-by click
 * fetches nothing. Every view on the page is one of these over one list of rows.
 */
import { marketHolidays } from "@/lib/market-hours";
import { COMPLETED } from "@/lib/performance/agent-work-terms";
import type { FireFact, LookFact, ProposalFact, RunFact, TradeFact } from "@/lib/performance/facts";

// ── Groups ───────────────────────────────────────────────────────────────

/** What a row is grouped by. A row with several keys (a stock in two situations) counts in each. */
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

/** The `top` biggest groups by name, for a chart that keeps its named groups (and their colours) while a filter narrows the rows. */
export function topKeys<T>(rows: readonly T[], of: KeyOf<T>, top = 5): string[] {
  return groupBy(rows, of).slice(0, top).map((g) => g.key);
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

/**
 * What a chart's legend says: each of its groups with its total over the whole
 * range, in the chart's order. The groups past the named ones add up as
 * "Other", each row once, as the chart's bars count them.
 */
export function legendOf<T>(rows: readonly T[], of: KeyOf<T>, keys: readonly string[], measure?: (rows: T[]) => number | null): Array<{ key: string; total: number }> {
  const named = new Set(keys);
  const groups = groupBy(rows, of);
  const figure = (rs: T[]) => (rs.length ? (measure ? measure(rs) ?? 0 : rs.length) : 0);
  return keys.map((key) => ({
    key,
    total: figure(key === OTHER ? [...new Set(groups.filter((g) => !named.has(g.key)).flatMap((g) => g.rows))] : groups.find((g) => g.key === key)?.rows ?? []),
  }));
}

function isTradingDay(ymd: string): boolean {
  const d = noon(ymd);
  return d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !marketHolidays(d.getUTCFullYear()).has(ymd);
}

/** The longest run of consecutive trading days in a set of ET dates. */
export function longestStreak(days: string[]): number {
  const sorted = [...new Set(days)].sort();
  let best = sorted.length ? 1 : 0;
  let cur = best;
  for (let i = 1; i < sorted.length; i++) {
    let gap = 0;
    for (let d = noon(sorted[i - 1]); ; ) {
      d = new Date(d.getTime() + DAY);
      const ymd = ymdOf(d);
      if (isTradingDay(ymd)) gap++;
      if (ymd >= sorted[i]) break;
    }
    cur = gap === 1 ? cur + 1 : 1;
    best = Math.max(best, cur);
  }
  return best;
}

// ── Fires and what they led to ───────────────────────────────────────────

export interface Funnel { fires: number; looked: number; proposals: number; approved: number; filled: number; expired: number; declined: number; withdrawn: number; waiting: number }

/** A proposal the owner said yes to: sent to the broker, filled or not yet. */
const APPROVED: ReadonlySet<string> = new Set(["Filled", "Sent"]);

/**
 * From a fire to a fill: the fires, those an agent looked at, the proposals
 * they made (two triggers that fired into one run share its proposal, counted
 * once), and how those ended.
 */
export function funnelOf(fires: readonly FireFact[], proposal: ReadonlyMap<string, ProposalFact>): Funnel {
  const made = [...new Set(fires.flatMap((f) => f.orders))].map((id) => proposal.get(id)).filter((p): p is ProposalFact => !!p);
  const ended = tally(made, (p) => p.end);
  return {
    fires: fires.length, looked: fires.filter((f) => f.looked).length, proposals: made.length,
    approved: made.filter((p) => APPROVED.has(p.end)).length, filled: ended.Filled ?? 0,
    expired: ended.Expired ?? 0, declined: ended.Declined ?? 0, withdrawn: ended.Withdrawn ?? 0, waiting: ended.Waiting ?? 0,
  };
}

const most = (rows: readonly string[]): string => Object.entries(tally(rows, (x) => x)).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";

export interface TriggerRow {
  key: string; thesisId: string; ticker: string; analyst: string; sentence: string; action: string; level: string; onFire: string;
  fires: number; days: number; streak: number; proposals: number; filled: number; expired: number;
}

/** Each trigger that fired: how often, on how many days, its longest run of days in a row, and its proposals. Most days first. */
export function byTrigger(fires: readonly FireFact[], proposal: ReadonlyMap<string, ProposalFact>): TriggerRow[] {
  return groupBy(fires, (f) => f.trigger).map(({ key, rows }) => {
    const days = rows.map((f) => f.date);
    const f = funnelOf(rows, proposal);
    const last = rows[rows.length - 1];
    return {
      key, thesisId: last.thesisId, ticker: last.ticker, analyst: last.analyst, sentence: last.sentence, action: last.action, level: rows[0].level,
      onFire: most(rows.map((r) => r.onFire)), fires: rows.length, days: new Set(days).size, streak: longestStreak(days),
      proposals: f.proposals, filled: f.filled, expired: f.expired,
    };
  }).sort((a, b) => b.days - a.days || b.fires - a.fires || a.ticker.localeCompare(b.ticker));
}

export interface StockRow { thesisId: string; ticker: string; analyst: string; fires: number; looks: number; proposals: number; filled: number; expired: number; waiting: number }

/** Each stock with anything on it: its fires, the reviews it got, its proposals and how they ended. Busiest first. */
export function byStock(fires: readonly FireFact[], looks: readonly LookFact[], proposals: readonly ProposalFact[]): StockRow[] {
  const out = new Map<string, StockRow>();
  const row = (x: { thesisId: string; ticker: string; analyst: string }) => {
    if (!out.has(x.thesisId)) out.set(x.thesisId, { thesisId: x.thesisId, ticker: x.ticker, analyst: x.analyst, fires: 0, looks: 0, proposals: 0, filled: 0, expired: 0, waiting: 0 });
    return out.get(x.thesisId) as StockRow;
  };
  fires.forEach((f) => row(f).fires++);
  looks.forEach((l) => row(l).looks++);
  for (const p of proposals) {
    const r = row(p);
    r.proposals++;
    if (p.end === "Filled") r.filled++;
    if (p.end === "Expired") r.expired++;
    if (p.end === "Waiting") r.waiting++;
  }
  const size = (r: StockRow) => r.fires + r.looks + r.proposals;
  return [...out.values()].sort((a, b) => size(b) - size(a) || a.ticker.localeCompare(b.ticker));
}

export interface PairRow { a: string; b: string; stockDays: number; tickers: string[] }

/** Two different rules that fired on one stock the same day, by how often the pair did. */
export function sameDayPairs(fires: readonly FireFact[]): PairRow[] {
  const pairs = new Map<string, { a: string; b: string; stockDays: number; tickers: Set<string> }>();
  for (const { rows } of groupBy(fires, (f) => `${f.thesisId}|${f.date}`)) {
    const labels = [...new Set(rows.map((f) => `${f.level}: ${f.action}, ${f.measure.toLowerCase()}`))].sort();
    for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
      const k = `${labels[i]}|${labels[j]}`;
      const e = pairs.get(k) ?? { a: labels[i], b: labels[j], stockDays: 0, tickers: new Set<string>() };
      e.stockDays++; e.tickers.add(rows[0].ticker); pairs.set(k, e);
    }
  }
  return [...pairs.values()].map((p) => ({ ...p, tickers: [...p.tickers].sort() })).sort((x, y) => y.stockDays - x.stockDays || x.a.localeCompare(y.a));
}

export interface UnansweredRow { thesisId: string; ticker: string; analyst: string; mornings: number; last: string; situations: string[]; ends: Record<string, number> }

/** Stocks a morning run listed and wrote nothing on, one row per stock, with how those runs ended. */
export function unanswered(looks: readonly LookFact[]): UnansweredRow[] {
  const missed = looks.filter((l) => l.by === "Morning run" && l.outcome === "nothing");
  return groupBy(missed, (l) => l.thesisId).map(({ key, rows }) => ({
    thesisId: key, ticker: rows[0].ticker, analyst: rows[0].analyst, mornings: rows.length,
    last: rows.map((r) => r.date).sort().at(-1) as string,
    situations: [...new Set(rows.flatMap((r) => r.situations))], ends: tally(rows, (r) => r.runEnd),
  }));
}

// ── Runs ─────────────────────────────────────────────────────────────────

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10);
const nums = (xs: Array<number | null | undefined>): number[] => xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x));

/** The value a share `p` (0 to 1) of the list is at or under; null for an empty list. */
export function percentile(xs: number[], p: number): number | null {
  if (!xs.length) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))];
}

export interface RunStats {
  runs: number; completed: number; failed: number; open: number;
  /** Completed of those that ended; null when none has. */
  completedPct: number | null;
  /** Half the runs took this long or less, and 95 in 100 this long or less, in seconds. */
  typicalSeconds: number | null; slowSeconds: number | null;
  avgSteps: number | null;
  /** Runs that used every step they had. An agent with one step always does, so it is not counted. */
  atStepLimit: number;
  tokens: number; avgTokens: number | null;
  /** The share of what was read that the provider served from its cache. */
  cachedPct: number | null;
}

export function runStats(runs: readonly RunFact[]): RunStats {
  const completed = runs.filter((r) => r.end === COMPLETED).length;
  const failed = runs.filter((r) => r.failed).length;
  const seconds = nums(runs.map((r) => r.seconds));
  const tokens = nums(runs.map((r) => r.tokens));
  const input = nums(runs.map((r) => r.inputTokens)).reduce((a, b) => a + b, 0);
  const cached = nums(runs.map((r) => r.cachedTokens)).reduce((a, b) => a + b, 0);
  return {
    runs: runs.length, completed, failed, open: runs.length - completed - failed,
    completedPct: completed + failed ? Math.round((1000 * completed) / (completed + failed)) / 10 : null,
    typicalSeconds: percentile(seconds, 0.5), slowSeconds: percentile(seconds, 0.95),
    avgSteps: round1(mean(nums(runs.map((r) => r.steps)))),
    atStepLimit: runs.filter((r) => r.steps != null && r.stepLimit != null && r.stepLimit > 1 && r.steps >= r.stepLimit).length,
    tokens: tokens.reduce((a, b) => a + b, 0), avgTokens: tokens.length ? Math.round(mean(tokens) as number) : null,
    cachedPct: input > 0 ? Math.round((100 * cached) / input) : null,
  };
}

// ── Closed trades ────────────────────────────────────────────────────────

/** A trade up this much at its best that still closed at a loss is a round trip. */
export const ROUND_TRIP_PEAK_PCT = 5;

export interface TradeStats {
  trades: number; wins: number; losses: number; winRatePct: number;
  avgWinPct: number | null; avgLossPct: number | null; avgGainPct: number | null;
  /** What one closed trade made on average, in dollars (over the trades the broker priced) and in R (over those with a readable floor at the buy). */
  expectancy: number | null; avgR: number | null; rTrades: number;
  /** Dollars won per dollar lost; null with no losing dollars. */
  profitFactor: number | null;
  realizedPnl: number; pricedTrades: number;
  avgHoldDays: number; avgGiveBackPts: number | null; roundTrips: number;
}

/** The trader's figures for a list of closed trades: the whole book's, or one group's. */
export function tradeStats(trades: readonly TradeFact[]): TradeStats {
  const wins = trades.filter((t) => t.outcome === "WIN");
  const losses = trades.filter((t) => t.outcome === "LOSS");
  const priced = nums(trades.map((t) => t.realizedPnl));
  const won = priced.filter((x) => x > 0).reduce((a, b) => a + b, 0);
  const lost = -priced.filter((x) => x < 0).reduce((a, b) => a + b, 0);
  const rs = nums(trades.map((t) => t.r));
  const realized = priced.reduce((a, b) => a + b, 0);
  return {
    trades: trades.length, wins: wins.length, losses: losses.length,
    winRatePct: trades.length ? Math.round((100 * wins.length) / trades.length) : 0,
    avgWinPct: round1(mean(nums(wins.map((t) => t.gainPct)))), avgLossPct: round1(mean(nums(losses.map((t) => t.gainPct)))), avgGainPct: round1(mean(nums(trades.map((t) => t.gainPct)))),
    expectancy: priced.length ? Math.round((100 * realized) / priced.length) / 100 : null,
    avgR: round1(mean(rs)), rTrades: rs.length,
    profitFactor: lost > 0 ? Math.round((100 * won) / lost) / 100 : null,
    realizedPnl: Math.round(realized * 100) / 100, pricedTrades: priced.length,
    avgHoldDays: trades.length ? Math.round(mean(trades.map((t) => t.days)) as number) : 0,
    avgGiveBackPts: round1(mean(nums(trades.map((t) => t.giveBackPts)))),
    roundTrips: losses.filter((t) => (t.bestPct ?? 0) >= ROUND_TRIP_PEAK_PCT).length,
  };
}

/** The running total of what closed trades made, by the day they closed. */
export function pnlCurve(trades: readonly TradeFact[]): Array<{ date: string; realized: number; cumulative: number }> {
  const priced = trades.filter((t) => t.realizedPnl != null);
  const days = groupBy(priced, (t) => t.closedOn).sort((a, b) => a.key.localeCompare(b.key));
  let running = 0;
  return days.map(({ key, rows }) => {
    const realized = rows.reduce((s, t) => s + (t.realizedPnl as number), 0);
    running += realized;
    return { date: key, realized: Math.round(realized * 100) / 100, cumulative: Math.round(running * 100) / 100 };
  });
}

/** Where each trade's result lands, in % of what we paid. */
export const RESULT_BANDS: Array<{ label: string; from: number; to: number }> = [
  { label: "Below −15%", from: -Infinity, to: -15 }, { label: "−15 to −10%", from: -15, to: -10 },
  { label: "−10 to −5%", from: -10, to: -5 }, { label: "−5 to 0%", from: -5, to: 0 },
  { label: "0 to 5%", from: 0, to: 5 }, { label: "5 to 10%", from: 5, to: 10 },
  { label: "10 to 20%", from: 10, to: 20 }, { label: "Above 20%", from: 20, to: Infinity },
];

export function resultBands(trades: readonly TradeFact[]): Array<{ label: string; winning: boolean; n: number }> {
  return RESULT_BANDS.map((b) => ({ label: b.label, winning: b.from >= 0, n: trades.filter((t) => t.gainPct != null && t.gainPct >= b.from && t.gainPct < b.to).length }));
}
