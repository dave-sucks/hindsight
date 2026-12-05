import { betaVsSpy, BETA_SESSIONS } from "@/lib/market-data/beta";
import type { DailyBar } from "@/lib/market-data/price-structure";

/** Bars from daily returns, one session a day from Jan 1. */
const barsOf = (returns: number[]): DailyBar[] => {
  let close = 100;
  const out: DailyBar[] = [{ date: "2026-01-01", open: close, high: close, low: close, close, volume: 1 }];
  returns.forEach((r, i) => {
    close *= 1 + r;
    const date = new Date(Date.UTC(2026, 0, 2 + i)).toISOString().slice(0, 10);
    out.push({ date, open: close, high: close, low: close, close, volume: 1 });
  });
  return out;
};
const spyReturns = Array.from({ length: 120 }, (_, i) => Math.sin(i * 1.7) * 0.01);

describe("betaVsSpy (expert review 1.14-5)", () => {
  it("a stock that moves twice the S&P's daily move has a beta of 2, SPY itself 1", () => {
    const spy = barsOf(spyReturns);
    expect(betaVsSpy(barsOf(spyReturns.map((r) => 2 * r)), spy)).toBeCloseTo(2, 2);
    expect(betaVsSpy(spy, spy)).toBe(1);
    expect(betaVsSpy(barsOf(spyReturns.map((r) => -0.5 * r)), spy)).toBeCloseTo(-0.5, 2);
  });

  it("reads only the last 90 sessions", () => {
    const spy = barsOf(spyReturns);
    // Twice the S&P until the last 90 sessions, then once.
    const mixed = spyReturns.map((r, i) => (i < spyReturns.length - BETA_SESSIONS ? 2 * r : r));
    expect(betaVsSpy(barsOf(mixed), spy)).toBeCloseTo(1, 2);
  });

  it("too little shared history, or no SPY, is no number", () => {
    const spy = barsOf(spyReturns);
    expect(betaVsSpy(barsOf(spyReturns.slice(0, 30)), spy)).toBeNull();
    expect(betaVsSpy(barsOf(spyReturns), undefined)).toBeNull();
  });
});
