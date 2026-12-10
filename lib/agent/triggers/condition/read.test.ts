/**
 * Exactly on the line. A price set to a level almost never happens by chance,
 * so a reader that said "at least" where it should say "more than" would pass
 * every random test. Here each measure's number is set to the situation's own
 * line: the typed level, the variable's number (an average, a high, the close
 * N days back, our entry, the high since we bought), the trail line, the day
 * of the report and N days before it, N trading days after the first session
 * that traded it, a count of days to the minute and of trading days since the buy.
 *
 * The answers are the ones the checker this replaced gave (it agreed on every
 * line before it was deleted): a price above or below a level is strict, so
 * exactly on the line it doesn't hold; every move, ratio, count, report window
 * and day count includes its number, so on the line it does. A sale, and a
 * review that doesn't read the price, fires exactly when the condition holds
 * (one that reads it waits for its crossing). A filing has no number and isn't here.
 */

import { shouldFire, type EvaluationContext } from "../evaluate";
import type { Trigger } from "../types";
import type { Condition, VariableId, When } from "./types";
import { SHAPE_CHECKER } from "./read";
import { conditionText } from "./describe";
import { movePctOverSessions, volumeRatio, type IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { tradingDaysBetween } from "@/lib/market-hours";
import { insiderCluster } from "@/lib/market-data/insider-cluster";
import { daysUntilReport } from "../earnings";
import { trailFireLevel } from "../trail";

const DAY = 86_400_000;
const NOW = new Date("2026-10-05T15:00:00.000Z");
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const REPORT = { symbol: "X", reportDate: "", hour: null, epsActual: 1, epsEstimate: 1, surprisePct: 4, revenueActual: null, revenueEstimate: null, quarter: 3, year: 2026 };

/** A stock at `price` with a snapshot, a position, a gap and a volume day, all fixed. */
function live(price: number): EvaluationContext {
  const closes = Array.from({ length: 60 }, (_, i) => price * (1 + 0.2 * Math.sin(i / 6)));
  const indicators: IndicatorSnapshot = {
    asOf: ymd(ago(1)),
    sma: { 20: price * 0.95, 50: price * 0.9, 150: price * 0.85, 200: price * 0.8 },
    high20: price * 1.05,
    low20: price * 0.9,
    high52w: price * 1.2,
    low52w: price * 0.6,
    volumeAvg20: 1_000_000,
    closes,
    rsVsSpy: { "1M": 5.5, "3M": -2.25, "6M": 10 },
    gaps: [],
    atr14: null,
    insiderBuys: [0, 1, 2].map((k) => ({ name: `insider ${k}`, date: ymd(ago(10 + k)), shares: 1000, price })),
  };
  return {
    latestQuote: { price, changePct: 2, prevClose: price / 1.02, stale: false },
    // Wall Street's targets, the newest row within 14 days.
    street: { targetAvg: price * 1.1, targetHigh: price * 1.3, targetLow: price * 0.8, asOf: ymd(ago(1)) },
    earnings: null,
    upcomingEarnings: null,
    filings: [],
    indicators,
    today: { open: price * 1.04, volume: 2_000_000 },
    session: "INTRADAY",
    position: { avgCost: price * 0.9, peakPrice: price * 1.2, openedAt: ago(40) },
    thesis: { createdAt: ago(120), lastReviewedAt: ago(3), catalystDate: null, direction: "LONG" },
    now: NOW,
  };
}
const withPrice = (ctx: EvaluationContext, price: number): EvaluationContext => ({ ...ctx, latestQuote: { ...ctx.latestQuote!, price } });

type Case = { on: string; c: Condition; ctx: EvaluationContext; holds: boolean };

function cases(): Case[] {
  const out: Case[] = [];
  const add = (on: string, c: Condition, ctx: EvaluationContext, holds: boolean) => out.push({ on, c, ctx, holds });
  for (const base of [12.5, 100, 337.38]) {
    const ctx = live(base);
    const price = base;
    const snap = ctx.indicators!;
    for (const session of ["INTRADAY", "CLOSE"] as const) {
      const at = { ...ctx, session };
      add("a typed level", { watch: "price", is: "above", value: price }, at, false);
      add("a typed level", { watch: "price", is: "below", value: price }, at, false);
      add("a typed level on the close", { watch: "price", is: "above", value: price, settings: { close: true } }, at, false);
      add("a typed level on the close", { watch: "price", is: "below", value: price, settings: { close: true } }, at, false);
    }
    for (const period of [20, 50, 200] as const) {
      const line = snap.sma[period]!;
      const variable = `sma${period}` as VariableId;
      add("an average", { watch: "price", is: "above", variable }, withPrice(ctx, line), false);
      add("an average", { watch: "price", is: "below", variable }, withPrice(ctx, line), false);
      const near = withPrice(ctx, line * 1.04);
      add("near an average", { watch: "move", is: "near", value: (Math.abs(near.latestQuote!.price - line) / line) * 100, variable }, near, true);
    }
    add("the 20-day high", { watch: "price", is: "above", variable: "high20" }, withPrice(ctx, snap.high20!), false);
    // The Street's targets: a price above one is strict, so exactly on the line it doesn't hold.
    for (const [variable, line] of [["street_avg", ctx.street!.targetAvg], ["street_high", ctx.street!.targetHigh], ["street_low", ctx.street!.targetLow]] as const) {
      add("a Street target", { watch: "price", is: "above", variable }, withPrice(ctx, line), false);
    }
    add("the 52-week high", { watch: "price", is: "above", variable: "high52" }, withPrice(ctx, snap.high52w!), false);
    const under = withPrice(ctx, snap.high52w! * 0.95);
    add("near the 52-week high", { watch: "move", is: "near", value: ((snap.high52w! - under.latestQuote!.price) / snap.high52w!) * 100, variable: "high52" }, under, true);
    add("yesterday's close", { watch: "move", is: "above", value: 2, variable: "prev_close" }, ctx, true);
    for (const [variable, n] of [["close_5d", 5], ["close_20d", 20]] as const) {
      const m = movePctOverSessions(snap, price, n)!;
      add(`the close ${n} days back`, { watch: "move", is: m > 0 ? "above" : "below", value: Math.abs(m), variable }, ctx, true);
    }
    add("our entry", { watch: "move", is: "above", value: ((price - ctx.position!.avgCost!) / ctx.position!.avgCost!) * 100, variable: "entry" }, ctx, true);
    // A stop from what we paid, and a trail, exactly on the line. A deleted key a stored trigger still carries changes nothing.
    const avg = ctx.position!.avgCost!;
    const down = withPrice(ctx, avg * 0.92);
    const fell = ((avg - down.latestQuote!.price) / avg) * 100;
    add("the stop from what we paid", { watch: "move", is: "below", value: fell, variable: "entry" }, down, true);
    add("the stop from what we paid, a deleted key stored", { watch: "move", is: "below", value: fell, variable: "entry", settings: { fastWinnerPct: 1, fastWinnerDays: 365 } }, down, true);
    for (const pct of [5, 12, 25]) {
      const line = withPrice(ctx, trailFireLevel(pct, { peak: ctx.position!.peakPrice, isLong: true })!);
      add("the trail line", { watch: "move", is: "below", value: pct, variable: "peak" }, line, true);
      add("the trail line, deleted keys stored", { watch: "move", is: "below", value: pct, variable: "peak", settings: { startOnceUpPct: 200, widenAtr: 10 } }, line, true);
    }
    const ratio = volumeRatio(snap, ctx.today!.volume, ctx.now)!;
    add("the volume ratio", { watch: "volume", value: ratio }, ctx, true);
    add("strength vs the S&P", { watch: "strength", value: 5.5, settings: { window: "1M" } }, ctx, true);
    add("strength vs the S&P", { watch: "strength", value: -2.25, settings: { window: "3M" } }, ctx, true);
    const gapPct = ((ctx.today!.open! - ctx.latestQuote!.prevClose!) / ctx.latestQuote!.prevClose!) * 100;
    add("today's gap", { watch: "gap", value: gapPct, settings: { volume: ratio } }, ctx, true);
    add("insider buyers", { watch: "insiders", value: insiderCluster(snap.insiderBuys!, 30, NOW).buyers, settings: { days: 30 } }, ctx, true);
    for (const n of [0, 1, 3]) {
      const ahead = { ...ctx, upcomingEarnings: { ...REPORT, reportDate: ymd(new Date(NOW.getTime() + n * DAY)) } };
      add(n === 0 ? "the report day, before" : `${n} days before the report`, { watch: "report", is: "before", value: Math.max(1, daysUntilReport(ahead.upcomingEarnings, NOW)) }, ahead, true);
      const behind = { ...ctx, earnings: { ...REPORT, reportDate: ymd(ago(n)) } };
      // Trading days from the first session that traded it (expert review 1.2-4); an unknown hour trades it that day.
      const since = tradingDaysBetween(new Date(`${behind.earnings.reportDate}T17:00:00Z`), NOW);
      add(n === 0 ? "the report day, after" : `${n} days after the report`, { watch: "report", is: "after", value: since, settings: { fromDay: since } }, behind, true);
      add("the report day through N days after", { watch: "report", is: "after", value: since, settings: { fromDay: 0 } }, behind, true);
    }
    for (const days of [1, 7, 30]) {
      add("days since the last review", { watch: "repeat", value: days }, { ...ctx, thesis: { ...ctx.thesis, lastReviewedAt: ago(days) } }, true);
      // Trading days since the buy (gap g-session-counts): on the count it holds, one more it doesn't yet.
      const sessions = tradingDaysBetween(ago(days), NOW);
      add("trading days since the buy", { watch: "from_date", is: "after", value: sessions, variable: "buy" }, { ...ctx, position: { ...ctx.position!, openedAt: ago(days) } }, true);
      add("trading days since the buy", { watch: "from_date", is: "after", value: sessions + 1, variable: "buy" }, { ...ctx, position: { ...ctx.position!, openedAt: ago(days) } }, false);
      add("days before the event", { watch: "from_date", is: "before", value: days, variable: "event" }, { ...ctx, thesis: { ...ctx.thesis, catalystDate: ago(-days) } }, true);
      add("0 days before the event", { watch: "from_date", is: "before", value: days, variable: "event" }, { ...ctx, thesis: { ...ctx.thesis, catalystDate: NOW } }, true);
      add("days after the event", { watch: "from_date", is: "after", value: days, variable: "event" }, { ...ctx, thesis: { ...ctx.thesis, catalystDate: ago(days) } }, true);
    }
  }
  return out;
}

describe("exactly on the line", () => {
  const all = cases();

  it.each(all.map((x) => [x.on, JSON.stringify(x.c), x.holds, x] as const))("%s: %s holds = %s", (_on, _c, holds, { c, ctx }) => {
    expect(SHAPE_CHECKER.holds(c, ctx)).toBe(holds);
    for (const action of ["EXIT", "REVIEW", "ENTER"] as const) {
      const t: Trigger = { id: "t", predicate: c, action, rationale: "" };
      expect(shouldFire(t, ctx).fires).toBe(holds);
    }
  });

  it("reaches every line", () => {
    expect(new Set(all.map((x) => x.on)).size).toBeGreaterThanOrEqual(30);
  });
});

describe("an average's direction", () => {
  // CRWD, Dec 2: its 50-day was $245 ten days earlier and $244 then, so a pullback to it was no pullback to a rising average (g-pullback-rising).
  const at = (slope: "RISING" | "FLAT" | "FALLING" | undefined): EvaluationContext => {
    const ctx = live(244);
    return { ...ctx, indicators: { ...ctx.indicators!, smaSlope: slope ? { 50: slope, 200: "RISING" } : undefined } };
  };
  it.each([
    ["RISING", "above", true],
    ["FLAT", "above", false],
    ["FALLING", "above", false],
    ["FALLING", "below", true],
    ["FLAT", "below", false],
    [undefined, "above", false],
  ] as const)("a 50-day %s reads %s as %s", (slope, is, holds) => {
    expect(SHAPE_CHECKER.holds({ watch: "trend", is, variable: "sma50" }, at(slope))).toBe(holds);
  });
  it("reads the 200-day's own direction", () => {
    expect(SHAPE_CHECKER.holds({ watch: "trend", is: "above", variable: "sma200" }, at("FALLING"))).toBe(true);
  });
});

describe("a higher low (expert review 1.15, g-group-turn-measure)", () => {
  // MU-shaped: a 60-day low of $548 (Nov 20), a higher low 5% above it.
  const at = (price: number, flush: IndicatorSnapshot["flush"]): EvaluationContext => {
    const ctx = live(price);
    return { ...ctx, indicators: { ...ctx.indicators!, flush } };
  };
  const flush = { low: { price: 548, date: "2026-11-20" }, higherLow: { price: 575.4, date: "2026-12-01" } };
  it.each([
    [3, 720, true],
    [4.9, 720, true],
    [5.1, 720, false],
  ])("a higher low %s%% or more above the 60-day low at $%s reads %s", (pct, price, holds) => {
    expect(SHAPE_CHECKER.holds({ watch: "higher_low", value: pct }, at(price, flush))).toBe(holds);
  });
  it("is gone the moment the price trades under the higher low", () => {
    expect(SHAPE_CHECKER.holds({ watch: "higher_low", value: 3 }, at(575.39, flush))).toBe(false);
    expect(SHAPE_CHECKER.holds({ watch: "higher_low", value: 3 }, at(575.4, flush))).toBe(true);
  });
  it("reads false with no higher low, or on a snapshot written before it was kept", () => {
    expect(SHAPE_CHECKER.holds({ watch: "higher_low", value: 0 }, at(720, { ...flush, higherLow: null }))).toBe(false);
    expect(SHAPE_CHECKER.holds({ watch: "higher_low", value: 0 }, at(720, undefined))).toBe(false);
  });
});

describe("the group's fund against its average (expert review 1.15, g-group-turn-measure)", () => {
  // SMH-shaped: its 20-day at $400, the fund's own price set either side of it.
  const at = (fundPrice: number | null, session: EvaluationContext["session"] = "INTRADAY", fund = true): EvaluationContext => {
    const ctx = live(720);
    const snapshot = { ...live(400 / 0.95).indicators! };
    return { ...ctx, session, fund: fund ? { symbol: "SMH", snapshot, price: fundPrice } : null };
  };
  const above: Condition = { watch: "fund", is: "above", variable: "sma20" };
  const below: Condition = { watch: "fund", is: "below", variable: "sma20" };
  it("is strict on the line, as the stock's own price against an average is", () => {
    expect(SHAPE_CHECKER.holds(above, at(400.01))).toBe(true);
    expect(SHAPE_CHECKER.holds(above, at(400))).toBe(false);
    expect(SHAPE_CHECKER.holds(below, at(400))).toBe(false);
    expect(SHAPE_CHECKER.holds(below, at(399.99))).toBe(true);
  });
  it("reads the 50-day and the 200-day off the fund's own numbers", () => {
    // live(400/0.95): its 50-day is 0.9×, its 200-day 0.8× of 421.05.
    expect(SHAPE_CHECKER.holds({ ...above, variable: "sma50" }, at(379.5))).toBe(true);
    expect(SHAPE_CHECKER.holds({ ...above, variable: "sma50" }, at(378.9))).toBe(false);
    expect(SHAPE_CHECKER.holds({ ...below, variable: "sma200" }, at(336.8))).toBe(true);
  });
  it("on the close waits for the close pass", () => {
    const c: Condition = { ...above, settings: { close: true } };
    expect(SHAPE_CHECKER.holds(c, at(410, "INTRADAY"))).toBe(false);
    expect(SHAPE_CHECKER.holds(c, at(410, "CLOSE"))).toBe(true);
  });
  it("reads false for a stock with no fund (not yet classified, or the fund's numbers didn't load)", () => {
    expect(SHAPE_CHECKER.holds(above, at(410, "INTRADAY", false))).toBe(false);
  });
});

describe("the day's move against its group (Hindsight Issues ER-89)", () => {
  // The fund's last close $100 (its snapshot's newest close); its price now sets its day.
  const at = (stockDay: number | undefined, fundPrice: number | null, fund = true): EvaluationContext => {
    const ctx = live(720);
    const snapshot = { ...live(100).indicators!, closes: [...live(100).indicators!.closes.slice(0, -1), 100] };
    return { ...ctx, latestQuote: { ...ctx.latestQuote!, changePct: stockDay as number }, fund: fund ? { symbol: "XLK", snapshot, price: fundPrice } : null };
  };
  const behind: Condition = { watch: "group_move", is: "below", value: 4 };
  const ahead: Condition = { watch: "group_move", is: "above", value: 4 };
  it("is the stock's % on the day less its fund's, in points, either way", () => {
    // Its group down 3%, the stock down 7.5%: 4.5 points behind.
    expect(SHAPE_CHECKER.holds(behind, at(-7.5, 97))).toBe(true);
    // The stock down 6% with its group down 3%: 3 points, not 4.
    expect(SHAPE_CHECKER.holds(behind, at(-6, 97))).toBe(false);
    // Its whole group down 5%, the stock with it: nothing of its own.
    expect(SHAPE_CHECKER.holds(behind, at(-5.2, 95))).toBe(false);
    expect(SHAPE_CHECKER.holds(ahead, at(5, 101))).toBe(true);
    expect(SHAPE_CHECKER.holds(ahead, at(4.9, 101))).toBe(false);
  });
  it("joins another condition through all, the one way two things are said together", () => {
    const both = (c: Condition): When => ({ match: "all", conditions: [c, { watch: "price", is: "above", value: 1 }] });
    expect(SHAPE_CHECKER.holds(both(behind), at(-7.5, 97))).toBe(true);
    expect(SHAPE_CHECKER.holds(both(behind), at(-6, 97))).toBe(false);
  });
  it("reads as one sentence", () => {
    expect(conditionText(behind)).toBe("behind its group's fund by 4 points or more on the day");
    expect(conditionText(ahead)).toBe("ahead of its group's fund by 4 points or more on the day");
  });
  it("reads false for a stock with no fund (no group saved, or the fund's numbers didn't load), no fund price, or no move of its own", () => {
    expect(SHAPE_CHECKER.holds(behind, at(-9, 97, false))).toBe(false);
    expect(SHAPE_CHECKER.holds(behind, at(-9, null))).toBe(false);
    expect(SHAPE_CHECKER.holds(behind, at(undefined, 97))).toBe(false);
  });
});

describe("down from the 20-day high: a dip (expert review 1.16)", () => {
  // live(100) has a 20-day high of $105.
  it.each([
    [10, 94.5, true],
    [10, 94.51, false],
    [10, 110, false],
    [5, 99.75, true],
  ])("%s%% or more under the 20-day high at $%s reads %s", (pct, price, holds) => {
    expect(SHAPE_CHECKER.holds({ watch: "move", is: "below", value: pct, variable: "high20" }, withPrice(live(100), price))).toBe(holds);
  });
  it("is only down from it, and reads false with no snapshot", () => {
    expect(SHAPE_CHECKER.holds({ watch: "move", is: "below", value: 10, variable: "high20" }, { ...live(100), indicators: null })).toBe(false);
  });
});
