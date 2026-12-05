/**
 * The market replay: what one playbook would have bought on the whole
 * market over a range of days, and how each buy ended, from what was known
 * each day. No model is asked anything. Pure: the caller fetches the bars,
 * the screen and the who-belongs test (scripts/market-replay.ts).
 *
 * Each morning a stock in the universe that passes the playbook's
 * who-belongs test, and isn't watched or held, is written as a watch: the
 * playbook's watch triggers priced from the chart through the last session
 * (`pricedTemplate`), as the Writer's save prices them. A watch's review
 * clock re-runs the test and re-prices them. Each day is walked as the
 * trigger check sees it: the open, down to the low, up to the high, to the
 * close (the worse order for a long), then the 16:20 close pass with the
 * day's volume. Every condition is read by `shouldFire`, with the day's
 * indicator snapshot (`toIndicatorSnapshot`) as the 06:30 job computes it.
 *
 * A buy fills where its trigger first holds. Its floor is the playbook's
 * (`playbookFloor`); its other triggers are the playbook's, priced at the
 * buy; the analyst's and account's rules come in through `resolveLadder`,
 * and "Stop when buying" through `autoStopOps`, when given. Every sale, trim
 * and add a trigger fires is taken at the price it first held; a review is
 * counted and changes nothing, as no agent is asked.
 */
import { computePriceStructure, type DailyBar, type PriceStructure } from "@/lib/market-data/price-structure";
import { toIndicatorSnapshot, type IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { CHART_SESSIONS } from "@/lib/market-data/benchmark-bars";
import { conditionHolds, shouldFire, type EvaluationContext, type GroupFundRead } from "@/lib/agent/triggers/evaluate";
import { resolveLadder, type TriggerLevel } from "@/lib/agent/triggers/levels";
import { applyTriggerOps } from "@/lib/agent/triggers/ops";
import { sentenceOf, trimPctOf } from "@/lib/agent/triggers/condition/describe";
import type { Trigger } from "@/lib/agent/triggers/types";
import { buyAverageOf, playbookFloor, playbookRefs, pricedTemplate } from "@/lib/agent/knowledge/playbooks";
import type { Template } from "@/lib/agent/knowledge/playbook-templates";
import type { Setup } from "@/lib/agent/knowledge/setups";
import { autoStopOps, FALLBACK_STOP_PCT, type AutoStop } from "@/lib/trading/auto-stop";

/** The rules a holding inherits, when the replay runs the playbook as an account runs it. */
export interface ReplayRules {
  /** Who they are, for the report ("the account and the Secular Compounder"). */
  name: string;
  analyst: Trigger[];
  account: Trigger[];
  autoStop: AutoStop | null;
}

export interface ReplayInput {
  /** The playbook, with the account's numbers laid over it when given. */
  setup: Setup;
  templates: Template[];
  /** The trading days replayed, ascending (YYYY-MM-DD). */
  days: string[];
  /** Completed, split-adjusted daily bars per stock, ascending, from at least a year before the first day. */
  bars: Map<string, DailyBar[]>;
  spy: DailyBar[];
  /** Is the stock in the universe on the morning of `day`; `i` is that day's index in its bars, so it reads bars before i. */
  inUniverse: (ticker: string, i: number, day: string) => boolean;
  /** The playbook's who-belongs test on the morning of `day`, on the chart through the last session and the sessions it was drawn from. */
  belongs: (ticker: string, chart: PriceStructure, day: string, bars: DailyBar[]) => boolean;
  rules?: ReplayRules | null;
  /** Dollars in the first buy; a return is the same at any size. */
  notional?: number;
  /** Which of the day's low and high the walk takes first: the low (the worse order for a long, the default) or the high. */
  path?: "LOW_FIRST" | "HIGH_FIRST";
  /** Each group fund's completed daily bars, ascending, by symbol: what a group's-fund condition reads. */
  fundBars?: Map<string, DailyBar[]>;
  /** The stock's group fund (`gicsFundFor`), or null when it has none: its group's-fund conditions read false. */
  fundOf?: (ticker: string) => string | null;
}

export interface Fill {
  day: string;
  action: "BUY" | "ADD" | "TRIM" | "SELL";
  price: number;
  shares: number;
  /** The trigger, as one sentence. */
  why: string;
}

export interface Pick {
  ticker: string;
  boughtOn: string;
  buyPrice: number;
  /** The watch trigger that fired, as one sentence. */
  buyTrigger: string;
  /** Bought on the range's first day: the watch was written that morning, so a trigger already true fired at once. */
  firstDay: boolean;
  floor: { price: number; how: string };
  fills: Fill[];
  soldOn: string | null;
  /** The trigger that ended it, as one sentence; "open" when it was still held at the range's end. */
  endedBy: string;
  /** The same trigger by kind, its price left as the key it was priced from ("H1 · Sell if below {sellPrice}"). */
  endedKind: string;
  /** Where the trigger that ended it lives: the stock's own (a playbook trigger) or a rule it inherits. */
  endedFrom: TriggerLevel | "STOP_WHEN_BUYING" | null;
  /** Gain on the dollars put in, %, the shares still held marked at the last close. */
  returnPct: number;
  /** Sessions from the buy to the sale or the range's end. */
  sessions: number;
  reviews: number;
  /** The playbook's holding triggers that had no number at the buy, and why. */
  notWritten: string[];
}

export interface ReplayResult {
  picks: Pick[];
  /** Buys that fired with no floor the playbook's rules allow: place_trade refuses them. */
  refused: Array<{ ticker: string; day: string; why: string }>;
  watchesWritten: number;
  stoppedWatching: number;
  /** Each watch: the morning it was written, the day it ended (null while still watched) and how. */
  watches: Array<{ ticker: string; from: string; to: string | null; ended: "bought" | "stopped watching" | "failed its test at a review" | null }>;
  /** Watch triggers not written for want of a chart key, by its sentence. */
  keysMissing: Record<string, number>;
}

type Session = "INTRADAY" | "CLOSE";
interface Step {
  price: number;
  at: Date;
  session: Session;
}
type Live = Trigger & { level: TriggerLevel; fromStopWhenBuying?: boolean; kind: string };

interface Watch {
  createdAt: Date;
  lastReviewedAt: Date;
  /** One per watch template, null where the chart had no number for its key. */
  triggers: Array<Trigger | null>;
}

interface Holding {
  pick: Pick;
  shares: number;
  cost: number;
  proceeds: number;
  avgCost: number;
  peak: number;
  openedAt: Date;
  firstDollars: number;
  createdAt: Date;
  lastReviewedAt: Date;
  triggers: Live[];
  boughtAt: number;
}

interface StockState {
  watch?: Watch;
  holding?: Holding;
  /** A Stop watching fired: not written again before this day. */
  offUntil?: string;
}

const DAY = 86_400_000;
const STEPS_PER_LEG = 12;
const ACTION_ORDER: Record<string, number> = { EXIT: 0, TRIM: 1, ADD: 2, ENTER: 3, STOP_WATCHING: 4, REVIEW: 5 };

const instants = new Map<string, Date>();

/** The instant `h:m` Eastern on `day`. */

/**
 * What the replay buys first, as a share of the trade size: the half a playbook's rules tell the agent to buy
 * (lib/agent/knowledge/setups.ts, its rules); every other playbook is bought in full. A stand-in for the agent's
 * choice in a replay with no model, never read by a trade.
 */
const FIRST_BUY_SHARE: Partial<Record<string, number>> = { COMPOUNDER_ACCUMULATION: 0.5, EPISODIC_PIVOT: 0.5, PRE_CATALYST: 0.5, SECTOR_SELLOFF_LEADER: 0.5 };

export function etAt(day: string, h: number, m: number): Date {
  const key = `${day} ${h}:${m}`;
  const known = instants.get(key);
  if (known) return known;
  const found = etInstant(day, h, m);
  instants.set(key, found);
  return found;
}

function etInstant(day: string, h: number, m: number): Date {
  const pad = (n: number) => String(n).padStart(2, "0");
  const wall = Date.parse(`${day}T${pad(h)}:${pad(m)}:00Z`);
  for (const off of [4, 5]) {
    const d = new Date(wall + off * 3_600_000);
    const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hour12: false }).format(d)) % 24;
    if (hour === h) return d;
  }
  return new Date(wall + 5 * 3_600_000);
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** The day as the trigger check sees it: the open, a leg to the low, to the high (or the high first), to the close, then the close pass. */
export function daySteps(day: string, bar: DailyBar, path: ReplayInput["path"] = "LOW_FIRST"): Step[] {
  const [first, second] = path === "HIGH_FIRST" ? [bar.high, bar.low] : [bar.low, bar.high];
  const points: Array<[number, Date]> = [
    [bar.open, etAt(day, 9, 35)],
    [first, etAt(day, 11, 0)],
    [second, etAt(day, 14, 0)],
    [bar.close, etAt(day, 15, 55)],
  ];
  const steps: Step[] = [{ price: bar.open, at: points[0][1], session: "INTRADAY" }];
  for (let k = 1; k < points.length; k++) {
    const [p0, t0] = points[k - 1];
    const [p1, t1] = points[k];
    for (let s = 1; s <= STEPS_PER_LEG; s++) {
      const f = s / STEPS_PER_LEG;
      steps.push({ price: p0 + (p1 - p0) * f, at: new Date(t0.getTime() + (t1.getTime() - t0.getTime()) * f), session: "INTRADAY" });
    }
  }
  steps.push({ price: bar.close, at: etAt(day, 16, 20), session: "CLOSE" });
  return steps;
}

/** The price between two steps where `holds` first turns true, to the cent. */
function crossing(from: number | null, to: number, holds: (p: number) => boolean): number {
  if (from == null || holds(from)) return round2(to);
  let lo = from;
  let hi = to;
  for (let k = 0; k < 20; k++) {
    const mid = (lo + hi) / 2;
    if (holds(mid)) hi = mid;
    else lo = mid;
  }
  return round2(hi);
}

interface Day {
  day: string;
  bar: DailyBar;
  prevClose: number;
  snap: IndicatorSnapshot;
  /** The stock's group fund that day: its morning numbers and its bar, whose open the session steps read and whose close the close pass reads. */
  fund: { symbol: string; snapshot: IndicatorSnapshot; bar: DailyBar } | null;
}

function context(d: Day, step: Step, price: number, thesis: EvaluationContext["thesis"], position: EvaluationContext["position"]): EvaluationContext {
  return {
    latestQuote: { price, changePct: ((price - d.prevClose) / d.prevClose) * 100, prevClose: d.prevClose },
    indicators: d.snap,
    // Volume so far isn't in a daily bar: a volume condition is read at the close pass, on the day's volume.
    today: { open: d.bar.open, volume: step.session === "CLOSE" ? d.bar.volume : null },
    session: step.session,
    now: step.at,
    position,
    thesis,
    fund: fundAt(d, step),
  };
}

/** The group fund as the trigger check reads it at this step: its open through the session, its close at the close pass. */
function fundAt(d: Day, step: Step): GroupFundRead | null {
  if (!d.fund) return null;
  return { symbol: d.fund.symbol, snapshot: d.fund.snapshot, price: step.session === "CLOSE" ? d.fund.bar.close : d.fund.bar.open };
}

/** The stop the buy gets, as place_trade prices it: the playbook's chart line, never wider than the analyst's widest stop. */
function floorFor(setup: Setup, templates: Template[], entry: number, chart: PriceStructure, widestPct: number): { price: number; how: string } | { refused: string } {
  const f = playbookFloor({ setup, entry, chart, atr: null, buyAverage: buyAverageOf(templates), widestPct });
  if ("refused" in f) return { refused: f.refused };
  return { price: f.price, how: f.note.startsWith("The stop is this analyst's widest") ? `the ${widestPct}% widest stop` : "the playbook's line" };
}

export function replayMarket(input: ReplayInput): ReplayResult {
  const { setup, templates, days } = input;
  const notional = input.notional ?? 10_000;
  const refs = playbookRefs(templates);
  const watchTemplates = refs.filter((r) => r.template.writtenOn === "WATCH").map((r) => r.template);
  const held = refs.filter((r) => r.template.writtenOn !== "WATCH");
  const clock = watchTemplates.find((t) => t.action === "REVIEW" && "watch" in t.predicate && t.predicate.watch === "repeat");
  const clockDays = clock && "watch" in clock.predicate && typeof clock.predicate.value === "number" ? clock.predicate.value : 7;

  const result: ReplayResult = { picks: [], refused: [], watchesWritten: 0, stoppedWatching: 0, watches: [], keysMissing: {} };
  const openWatch = new Map<string, ReplayResult["watches"][number]>();
  const endWatch = (ticker: string, day: string, ended: NonNullable<ReplayResult["watches"][number]["ended"]>) => {
    const w = openWatch.get(ticker);
    if (w) Object.assign(w, { to: day, ended });
    openWatch.delete(ticker);
  };
  const states = new Map<string, StockState>();
  const indexOf = new Map<string, Map<string, number>>();
  for (const [t, bars] of input.bars) indexOf.set(t, new Map(bars.map((b, i) => [b.date, i])));
  const spyIndex = new Map(input.spy.map((b, i) => [b.date, i]));
  const fundIndex = new Map<string, Map<string, number>>();
  for (const [f, bars] of input.fundBars ?? []) fundIndex.set(f, new Map(bars.map((b, i) => [b.date, i])));
  const fundDays = new Map<string, Day["fund"]>();
  const fundOn = (symbol: string | null | undefined, day: string, spyHist: DailyBar[]): Day["fund"] => {
    if (!symbol) return null;
    const key = `${symbol}|${day}`;
    if (fundDays.has(key)) return fundDays.get(key)!;
    const bars = input.fundBars?.get(symbol);
    const i = fundIndex.get(symbol)?.get(day);
    let out: Day["fund"] = null;
    if (bars && i != null && i >= 1) {
      const hist = bars.slice(Math.max(0, i - CHART_SESSIONS), i);
      const chart = computePriceStructure({ bars: hist, spyBars: spyHist });
      if (chart) out = { symbol, snapshot: toIndicatorSnapshot(chart, hist), bar: bars[i] };
    }
    fundDays.set(key, out);
    return out;
  };
  let ids = 0;
  const mint = () => `r${++ids}`;

  const priceWatch = (chart: PriceStructure): Array<Trigger | null> =>
    watchTemplates.map((t) => {
      const priced = pricedTemplate(t, { chart, buy: null, sale: null });
      if ("missing" in priced) {
        const key = sentenceOf(t);
        result.keysMissing[key] = (result.keysMissing[key] ?? 0) + 1;
        return null;
      }
      return { ...priced.trigger, id: mint() } as Trigger;
    });

  for (const day of days) {
    const si = spyIndex.get(day);
    if (si == null) continue;
    const spyHist = input.spy.slice(Math.max(0, si - CHART_SESSIONS), si);

    for (const [ticker, bars] of input.bars) {
      const i = indexOf.get(ticker)!.get(day);
      if (i == null || i < 1) continue;
      const st = states.get(ticker) ?? {};
      states.set(ticker, st);
      const inUniverse = !st.watch && !st.holding ? input.inUniverse(ticker, i, day) : true;
      if (!inUniverse) continue;
      if (!st.watch && !st.holding && st.offUntil && day < st.offUntil) continue;

      const hist = bars.slice(Math.max(0, i - CHART_SESSIONS), i);
      const chart = computePriceStructure({ bars: hist, spyBars: spyHist });
      if (!chart) continue;
      const d: Day = { day, bar: bars[i], prevClose: hist[hist.length - 1].close, snap: toIndicatorSnapshot(chart, hist), fund: fundOn(input.fundOf?.(ticker), day, spyHist) };

      if (!st.watch && !st.holding) {
        if (!input.belongs(ticker, chart, day, hist)) continue;
        const at = etAt(day, 9, 0);
        st.watch = { createdAt: at, lastReviewedAt: at, triggers: priceWatch(chart) };
        result.watchesWritten++;
        const log = { ticker, from: day, to: null, ended: null };
        result.watches.push(log);
        openWatch.set(ticker, log);
      }

      const steps = daySteps(day, d.bar, input.path);
      let prev: number | null = null;
      for (const step of steps) {
        if (st.holding) walkHolding(st, d, step, prev);
        else if (st.watch) walkWatch(ticker, st, d, step, prev, chart, hist, spyHist);
        prev = step.price;
        if (step.session === "CLOSE") markFalseAtClose(st, d, step);
      }
    }
  }

  // Still held at the range's end: marked at the last close.
  for (const [ticker, st] of states) {
    if (!st.holding) continue;
    const bars = input.bars.get(ticker)!;
    const lastDay = [...days].reverse().find((x) => indexOf.get(ticker)!.has(x));
    const last = lastDay ? bars[indexOf.get(ticker)!.get(lastDay)!] : bars[bars.length - 1];
    close(st.holding, null, last.close, "open", "open", null, days, indexOf.get(ticker)!);
  }
  result.picks.sort((a, b) => a.boughtOn.localeCompare(b.boughtOn) || a.ticker.localeCompare(b.ticker));
  return result;

  function walkWatch(ticker: string, st: StockState, d: Day, step: Step, prev: number | null, chart: PriceStructure, hist: DailyBar[], spyHist: DailyBar[]) {
    const w = st.watch!;
    const thesis = { createdAt: w.createdAt, lastReviewedAt: w.lastReviewedAt, direction: "LONG" };
    const ctxAt = (p: number) => context(d, step, p, thesis, null);
    const live = w.triggers
      .map((t, k) => ({ t, k }))
      .filter((x): x is { t: Trigger; k: number } => x.t != null)
      .filter((x) => shouldFire(x.t, ctxAt(step.price)).fires)
      .sort((a, b) => ACTION_ORDER[a.t.action] - ACTION_ORDER[b.t.action]);
    for (const { t } of live) {
      t.lastFiredAt = step.at.toISOString();
      if (t.action === "REVIEW") {
        // The watch's clock: the who-belongs test again, and its triggers priced again.
        if (!input.belongs(ticker, chart, d.day, hist)) {
          st.watch = undefined;
          endWatch(ticker, d.day, "failed its test at a review");
          return;
        }
        w.lastReviewedAt = step.at;
        const fresh = priceWatch(chart);
        w.triggers = w.triggers.map((old, k) => (old && fresh[k] && JSON.stringify(old.predicate) === JSON.stringify(fresh[k]!.predicate) ? old : fresh[k]));
        continue;
      }
      if (t.action === "STOP_WATCHING") {
        st.watch = undefined;
        st.offUntil = addDays(d.day, clockDays);
        result.stoppedWatching++;
        endWatch(ticker, d.day, "stopped watching");
        return;
      }
      if (t.action === "ENTER") {
        const price = crossing(prev, step.price, (p) => conditionHolds(t, ctxAt(p)));
        if (buy(ticker, st, d, step, price, t, hist, spyHist)) return;
      }
    }
  }

  function buy(ticker: string, st: StockState, d: Day, step: Step, price: number, t: Trigger, hist: DailyBar[], spyHist: DailyBar[]): boolean {
    const chart = computePriceStructure({ bars: hist, price, spyBars: spyHist });
    if (!chart) return false;
    const floor = floorFor(setup, templates, price, chart, input.rules?.autoStop?.pct ?? FALLBACK_STOP_PCT);
    if ("refused" in floor) {
      result.refused.push({ ticker, day: d.day, why: floor.refused });
      return false;
    }
    const notWritten: string[] = [];
    let own: Trigger[] = [];
    const kinds = new Map<string, string>();
    for (const { ref, template } of held) {
      const priced = pricedTemplate(template, { chart, buy: price, sale: floor.price });
      if ("missing" in priced) notWritten.push(`${sentenceOf(template)}: ${priced.missing.join(", ")}`);
      else {
        const id = mint();
        kinds.set(id, `${ref} · ${sentenceOf(template)}`);
        own.push({ ...priced.trigger, id } as Trigger);
      }
    }
    let autoStopped = false;
    const rules = input.rules;
    if (rules?.autoStop?.on) {
      const ops = autoStopOps({ triggers: own, direction: "LONG", buyPrice: price, setting: rules.autoStop });
      if (ops.length) {
        own = applyTriggerOps({ stored: own, ops, direction: "LONG", status: "HOLDING", actor: "SYSTEM", mintId: mint }).triggers;
        autoStopped = true;
      }
    }
    const ladder = resolveLadder({ thesis: own, analyst: rules?.analyst ?? [], account: rules?.account ?? [], state: "HELD", direction: "LONG" });
    const triggers: Live[] = ladder.map((r) => {
      const { inherited: _i, overrides: _o, ...rest } = r;
      void _i;
      void _o;
      const fromStopWhenBuying = autoStopped && r.level === "THESIS" && r.fireMode === "DO_IT" && r.action === "EXIT" && r.source === "PRINCIPAL";
      const kind = fromStopWhenBuying ? `Stop when buying · Sell if below the line ${rules!.autoStop!.pct}% under the buy` : r.level === "THESIS" ? (kinds.get(r.id) ?? sentenceOf(r)) : sentenceOf(r);
      return { ...rest, lastFiredAt: undefined, falseAtCloseAt: undefined, fromStopWhenBuying, kind };
    });
    const shares = notional / price;
    const pick: Pick = {
      ticker,
      boughtOn: d.day,
      buyPrice: price,
      buyTrigger: sentenceOf(t),
      firstDay: d.day === days[0],
      floor,
      fills: [{ day: d.day, action: "BUY", price, shares, why: sentenceOf(t) }],
      soldOn: null,
      endedBy: "open",
      endedKind: "open",
      endedFrom: null,
      returnPct: 0,
      sessions: 0,
      reviews: 0,
      notWritten,
    };
    st.watch = undefined;
    endWatch(ticker, d.day, "bought");
    st.holding = { pick, shares, cost: notional, proceeds: 0, avgCost: price, peak: price, openedAt: step.at, firstDollars: notional, createdAt: step.at, lastReviewedAt: step.at, triggers, boughtAt: price };
    result.picks.push(pick);
    return true;
  }

  function walkHolding(st: StockState, d: Day, step: Step, prev: number | null) {
    const h = st.holding!;
    h.peak = Math.max(h.peak, step.price);
    const ctxAt = (p: number) =>
      context(d, step, p, { createdAt: h.createdAt, lastReviewedAt: h.lastReviewedAt, direction: "LONG" }, { avgCost: h.avgCost, peakPrice: h.peak, openedAt: h.openedAt });
    const fired = h.triggers.filter((t) => shouldFire(t, ctxAt(step.price)).fires).sort((a, b) => ACTION_ORDER[a.action] - ACTION_ORDER[b.action]);
    for (const t of fired) {
      t.lastFiredAt = step.at.toISOString();
      const price = () => crossing(prev, step.price, (p) => conditionHolds(t, ctxAt(p)));
      if (t.action === "EXIT") {
        const from = t.fromStopWhenBuying ? "STOP_WHEN_BUYING" : t.level;
        close(h, d.day, price(), sentenceOf(t), t.kind, from, days, indexOf.get(h.pick.ticker)!);
        st.holding = undefined;
        return;
      }
      if (t.action === "TRIM") {
        const p = price();
        const shares = h.shares * (trimPctOf(t) / 100);
        h.shares -= shares;
        h.proceeds += shares * p;
        h.pick.fills.push({ day: d.day, action: "TRIM", price: p, shares, why: sentenceOf(t) });
        if (t.level === "THESIS") h.triggers = h.triggers.filter((x) => x !== t);
      } else if (t.action === "ADD") {
        const p = price();
        // An add is half the trade size (lib/agent/position-sizing.ts). The replay stands in for the agent's full-or-half
        // pick with what the playbook's rules tell it to buy first (FIRST_BUY_SHARE), so the compounder's add is its second half.
        const dollars = (h.firstDollars / (FIRST_BUY_SHARE[setup.id] ?? 1)) * 0.5;
        const shares = dollars / p;
        h.avgCost = (h.avgCost * h.shares + p * shares) / (h.shares + shares);
        h.shares += shares;
        h.cost += dollars;
        h.pick.fills.push({ day: d.day, action: "ADD", price: p, shares, why: sentenceOf(t) });
        if (t.level === "THESIS") h.triggers = h.triggers.filter((x) => x !== t);
      } else if (t.action === "REVIEW") {
        h.pick.reviews++;
        h.lastReviewedAt = step.at;
      }
    }
  }

  function markFalseAtClose(st: StockState, d: Day, step: Step) {
    const h = st.holding;
    const w = st.watch;
    const list: Trigger[] = h ? h.triggers : w ? (w.triggers.filter(Boolean) as Trigger[]) : [];
    const ctx = h
      ? context(d, step, step.price, { createdAt: h.createdAt, lastReviewedAt: h.lastReviewedAt, direction: "LONG" }, { avgCost: h.avgCost, peakPrice: h.peak, openedAt: h.openedAt })
      : w
        ? context(d, step, step.price, { createdAt: w.createdAt, lastReviewedAt: w.lastReviewedAt, direction: "LONG" }, null)
        : null;
    if (!ctx) return;
    for (const t of list) if (!conditionHolds(t, ctx)) t.falseAtCloseAt = step.at.toISOString();
  }
}

function close(h: Holding, day: string | null, price: number, endedBy: string, endedKind: string, from: Pick["endedFrom"], days: string[], index: Map<string, number>) {
  const p = h.pick;
  if (day) {
    p.fills.push({ day, action: "SELL", price, shares: h.shares, why: endedBy });
    h.proceeds += h.shares * price;
  }
  const value = h.proceeds + (day ? 0 : h.shares * price);
  p.soldOn = day;
  p.endedBy = endedBy;
  p.endedKind = endedKind;
  p.endedFrom = from;
  p.returnPct = Math.round(((value - h.cost) / h.cost) * 1000) / 10;
  const end = day ?? [...days].reverse().find((x) => index.has(x)) ?? p.boughtOn;
  p.sessions = (index.get(end) ?? 0) - (index.get(p.boughtOn) ?? 0);
}
