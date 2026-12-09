jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { replayMarket, daySteps, etAt, type ReplayInput } from "./engine";
import { getSetup, SETUPS } from "@/lib/agent/knowledge/setups";
import { buyAverageOf, playbookFloor } from "@/lib/agent/knowledge/playbooks";
import { computePriceStructure, type DailyBar } from "@/lib/market-data/price-structure";
import type { Trigger } from "@/lib/agent/triggers/types";

/** Trading days from 2025-06-02, weekdays only (no holidays: synthetic). */
function weekdays(n: number): string[] {
  const out: string[] = [];
  let t = Date.parse("2025-06-02T00:00:00Z");
  while (out.length < n) {
    const d = new Date(t);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) out.push(d.toISOString().slice(0, 10));
    t += 86_400_000;
  }
  return out;
}

/** Bars from a list of closes: each opens at the prior close, trades 1% either side, ends at its close. */
function barsFrom(dates: string[], closes: number[], shape: Record<number, Partial<DailyBar>> = {}): DailyBar[] {
  return closes.map((c, i) => {
    const open = i ? closes[i - 1] : c;
    return { date: dates[i], open, high: Math.max(open, c) * 1.01, low: Math.min(open, c) * 0.99, close: c, volume: 1_000_000, ...shape[i] };
  });
}

const N = 330;
const dates = weekdays(N);
const spy = barsFrom(dates, dates.map(() => 100));

/** 300 sessions up 0.2% a day, four down 1% to just above the 50-day, then the turn up 1.5%, then two flat days, then a 6% gap down. */
function pullbackStock(): { bars: DailyBar[]; turn: number; gap: number } {
  const closes: number[] = [];
  let c = 50;
  for (let i = 0; i < 300; i++) closes.push((c *= 1.002));
  for (let i = 0; i < 4; i++) closes.push((c *= 0.99));
  const turn = closes.length;
  closes.push((c *= 1.015));
  closes.push(c, c);
  const gap = closes.length;
  closes.push((c *= 0.9));
  while (closes.length < N) closes.push(c);
  const bars = barsFrom(dates, closes, {
    // The turn dips first, then runs to +2% before closing +1.5%.
    [turn]: { low: closes[turn - 1] * 0.995, high: closes[turn - 1] * 1.02 },
    // The gap opens 6% down.
    [gap]: { open: closes[gap - 1] * 0.94, high: closes[gap - 1] * 0.95, low: closes[gap] * 0.99 },
  });
  return { bars, turn, gap };
}

function input(bars: DailyBar[], from: number, to: number, over: Partial<ReplayInput> = {}): ReplayInput {
  const setup = getSetup("MA_PULLBACK")!;
  return {
    setup,
    templates: setup.triggers,
    days: dates.slice(from, to),
    bars: new Map([["TEST", bars]]),
    spy,
    inUniverse: () => true,
    belongs: (_t, chart) => chart.trendTemplate?.pass === true,
    ...over,
  };
}

describe("daySteps", () => {
  it("walks the open, the low, the high and the close, then the close pass at 16:20 Eastern", () => {
    const steps = daySteps("2026-09-02", { date: "2026-09-02", open: 10, high: 12, low: 9, close: 11, volume: 1 });
    expect(steps[0]).toMatchObject({ price: 10, session: "INTRADAY" });
    expect(Math.min(...steps.map((s) => s.price))).toBe(9);
    expect(Math.max(...steps.map((s) => s.price))).toBe(12);
    expect(steps.at(-1)).toMatchObject({ price: 11, session: "CLOSE" });
    expect(steps.at(-1)!.at.toISOString()).toBe("2026-09-02T20:20:00.000Z");
    expect(etAt("2026-12-02", 16, 20).toISOString()).toBe("2026-12-02T21:20:00.000Z");
  });

  it("takes the high first when asked, to bound what the order of the day's low and high is worth", () => {
    const steps = daySteps("2026-09-02", { date: "2026-09-02", open: 10, high: 12, low: 9, close: 11, volume: 1 }, "HIGH_FIRST");
    expect(steps.findIndex((s) => s.price === 12)).toBeLessThan(steps.findIndex((s) => s.price === 9));
  });
});

describe("replayMarket on the pullback playbook", () => {
  const { bars, turn, gap } = pullbackStock();
  const run = replayMarket(input(bars, 280, 320));

  it("writes the watch in the uptrend and buys the day it turns up 1% within 2% of the 50-day", () => {
    expect(run.watchesWritten).toBe(1);
    expect(run.picks).toHaveLength(1);
    const p = run.picks[0];
    expect(p.boughtOn).toBe(dates[turn]);
    // The 5-minute check would see +1% first on the way up from the low.
    expect(p.buyPrice).toBeCloseTo(bars[turn - 1].close * 1.01, 1);
    expect(p.firstDay).toBe(false);
  });

  it("logs the watch from the day it was written to the buy that ended it", () => {
    expect(run.watches).toEqual([{ ticker: "TEST", from: dates[280], to: dates[turn], ended: "bought" }]);
  });

  it("gives the buy the playbook's line, or the widest stop, priced the way playbookFloor prices it", () => {
    const p = run.picks[0];
    const hist = bars.slice(turn - 260, turn);
    const spyHist = spy.slice(turn - 260, turn);
    const chart = computePriceStructure({ bars: hist, price: p.buyPrice, spyBars: spyHist })!;
    const setup = getSetup("MA_PULLBACK")!;
    const want = playbookFloor({ setup, entry: p.buyPrice, chart, atr: null, buyAverage: buyAverageOf(setup.triggers), widestPct: 10 });
    expect(want).toMatchObject({ price: p.floor.price });
    expect(p.floor.how).toBe("note" in want && want.note.startsWith("The stop is this analyst's widest") ? "the 10% widest stop" : "the playbook's line");
  });

  it("sells at the open of the gap that opens under the floor", () => {
    const p = run.picks[0];
    expect(p.soldOn).toBe(dates[gap]);
    expect(p.fills.at(-1)).toMatchObject({ action: "SELL", price: Math.round(bars[gap].open * 100) / 100 });
    expect(p.endedBy).toMatch(/^Sell if below \$/);
    expect(p.endedKind).toBe("H1 · Sell if below {sellPrice}");
    expect(p.endedFrom).toBe("THESIS");
    expect(p.returnPct).toBeLessThan(0);
    expect(p.sessions).toBe(gap - turn);
  });

  it("decides each day from what was known that day: changing every bar after a day changes nothing up to it", () => {
    const wild = bars.map((b, i) => (i > turn ? { ...b, open: b.open * 3, high: b.high * 3, low: b.low * 3, close: b.close * 3 } : b));
    const a = replayMarket(input(bars, 280, turn + 1));
    const b = replayMarket(input(wild, 280, turn + 1));
    expect(b.picks).toEqual(a.picks);
  });

  it("takes the inherited give-back when the account's rules are given, and the floor that comes with the buy is the one the gap sells on (expert review 1.12-1)", () => {
    const giveBack: Trigger = { id: "acct-trail", action: "EXIT", rationale: "6% off the high", source: "PRINCIPAL", predicate: { match: "all", conditions: [{ watch: "move", is: "below", value: 6, variable: "peak" }, { watch: "move", is: "above", value: 1, variable: "entry" }] } };
    const ruled = replayMarket(input(bars, 280, 320, { rules: { name: "the account", analyst: [], account: [giveBack], autoStop: { on: true, pct: 6 } } }));
    const p = ruled.picks[0];
    // The playbook's line is inside the 6% widest stop, so the floor that comes with the buy is on the line, and the gap sells on it.
    expect(p.floor.how).toBe("the playbook's line");
    expect(p.floor.price).toBeGreaterThanOrEqual(Math.round(p.buyPrice * 0.94 * 100) / 100);
    expect(p.endedFrom).toBe("THESIS");
    expect(p.endedKind).toBe("H1 · Sell if below {sellPrice}");
    expect(p.endedBy).toBe(`Sell if below $${p.floor.price.toFixed(2)}`);
  });
});

describe("replayMarket on the compounder playbook", () => {
  // Up 0.2% a day for 300 sessions, four days down 1% to the rising 50-day, then up 1% a day to new highs:
  // the pullback buys on the dip, not on the day the watch is written, then an add near the high.
  const closes: number[] = [];
  let c = 50;
  for (let i = 0; i < 300; i++) closes.push((c *= 1.002));
  for (let i = 0; i < 4; i++) closes.push((c *= 0.99));
  while (closes.length < N) closes.push((c *= 1.01));
  const bars = barsFrom(dates, closes);
  const setup = getSetup("COMPOUNDER_ACCUMULATION")!;
  const run = replayMarket(input(bars, 300, 320, { setup, templates: setup.triggers, belongs: () => true }));

  it("buys the pullback to the rising 50-day, not the day the watch is written (expert review 1.0a-5, g-pullback-rising)", () => {
    expect(run.picks).toHaveLength(1);
    expect(run.picks[0].firstDay).toBe(false);
    expect(run.picks[0].boughtOn > dates[300]).toBe(true);
    expect(run.picks[0].boughtOn <= dates[303]).toBe(true);
  });

  it("adds once it is up 7% from the buy and near its 52-week high (expert review 1.0a-4), half the size the replay is given, as every add is (Dave, Dec 9)", () => {
    const p = run.picks[0];
    const add = p.fills.find((f) => f.action === "ADD")!;
    expect(add.price).toBeCloseTo(p.buyPrice * 1.07, 1);
    // No playbook is sized by its name in the replay: the buy is the size it is given, the add half of it.
    expect(add.price * add.shares).toBeCloseTo((p.fills[0].price * p.fills[0].shares) / 2, 6);
    expect(p.fills.filter((f) => f.action === "ADD")).toHaveLength(1);
    expect(p.endedBy).toBe("open");
    expect(p.returnPct).toBeGreaterThan(0);
  });

  it("never buys a pullback to a 50-day that is falling, though the stock is above its 200-day (CRWD, Dec 2)", () => {
    // Up 0.3% a day for 260 sessions, down 0.3% a day for 40, then flat: the price comes to a falling 50-day, still above the 200-day.
    const path: number[] = [];
    let d = 50;
    for (let i = 0; i < 260; i++) path.push((d *= 1.003));
    for (let i = 0; i < 40; i++) path.push((d *= 0.997));
    while (path.length < N) path.push(d);
    const falling = barsFrom(dates, path);
    const withoutRising = setup.triggers.map((t) =>
      t.action === "ENTER" && "match" in t.predicate ? { ...t, predicate: { ...t.predicate, conditions: t.predicate.conditions.filter((x) => x.watch !== "trend") } } : t,
    );
    expect(replayMarket(input(falling, 300, 320, { setup, templates: withoutRising, belongs: () => true })).picks).toHaveLength(1);
    expect(replayMarket(input(falling, 300, 320, { setup, templates: setup.triggers, belongs: () => true })).picks).toEqual([]);
  });
});

it("every playbook's watch triggers price without throwing", () => {
  const { bars } = pullbackStock();
  for (const s of SETUPS) expect(() => replayMarket(input(bars, 280, 290, { setup: s, templates: s.triggers, belongs: () => true }))).not.toThrow();
});
