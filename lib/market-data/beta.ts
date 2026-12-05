/**
 * How much a stock moves for each 1% the S&P moves (its beta against SPY),
 * from the last BETA_SESSIONS daily closes (expert review 1.14-5): the
 * covariance of its daily returns with SPY's over SPY's variance, on the
 * sessions both traded. Computed each morning in the 06:30 chart snapshot;
 * the portfolio snapshot weighs each holding's by its value.
 */
import type { DailyBar } from "@/lib/market-data/price-structure";

/** The sessions read: review 1.14's numbers (1.11 on Oct 28, 1.51 on Dec 3) are 90 sessions. */
export const BETA_SESSIONS = 90;
/** Fewer daily returns than this and there is no number. */
const MIN_RETURNS = 60;

/** The stock's beta against SPY over its last BETA_SESSIONS closes; null with too little shared history. */
export function betaVsSpy(bars: DailyBar[], spyBars: DailyBar[] | undefined, sessions = BETA_SESSIONS): number | null {
  if (!spyBars?.length || bars.length < 2) return null;
  const spy = new Map(spyBars.map((b) => [b.date, b.close]));
  const shared = bars.filter((b) => spy.has(b.date)).slice(-(sessions + 1));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 1; i < shared.length; i++) {
    const s0 = spy.get(shared[i - 1].date)!;
    const s1 = spy.get(shared[i].date)!;
    if (!(s0 > 0) || !(shared[i - 1].close > 0)) continue;
    xs.push(s1 / s0 - 1);
    ys.push(shared[i].close / shared[i - 1].close - 1);
  }
  if (xs.length < MIN_RETURNS) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let cov = 0;
  let varX = 0;
  for (let i = 0; i < xs.length; i++) {
    cov += (xs[i] - mx) * (ys[i] - my);
    varX += (xs[i] - mx) ** 2;
  }
  return varX > 0 ? Math.round((cov / varX) * 100) / 100 : null;
}
