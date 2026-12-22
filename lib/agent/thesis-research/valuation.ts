/**
 * valuation.ts — the Writer's valuation multiples at today's price, worked
 * out by code from numbers already in its data block.
 *
 * Until 2026-11-24 the block carried two unlabeled P/Es from Finnhub, each at
 * Finnhub's own price (the snapshot's was "normalized annual", the ratios
 * line's trailing; CEG read 43.1 and 22.9), and no forward multiple. The
 * Writer divided for itself and got it wrong. In the blind test it gave
 * ACN 16.7× (17.0×) and MU 4.5× (5.1×). Each multiple here names what it
 * divides by, so a multiple in the opinion can be checked against the block.
 */

export interface ValuationInput {
  price: number | null;
  /** At today's price (shares × price), the one the snapshot prints. */
  marketCap: number | null;
  /** Reported EPS of the last quarters, newest first (the figure the estimates are measured against). */
  quarterlyEps: number[];
  /** The analysts' average for this fiscal year. */
  yearEstimate?: number | null;
  /** The EPS estimate for the next report. */
  nextQuarterEstimate?: number | null;
  /** What the company reports in; the price is the US listing's, in dollars. */
  reportingCurrency?: string | null;
  /** The newest filed year, in dollars. */
  lastYear: { year: string; revenue: number | null; freeCashFlow: number | null } | null;
}

const usd = (n: number): string => `$${n.toFixed(2)}`;

function compact(n: number): string {
  const a = Math.abs(n);
  const s = n < 0 ? "-" : "";
  if (a >= 1e12) return `${s}$${(a / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(2)}B`;
  return `${s}$${(a / 1e6).toFixed(0)}M`;
}

/** price ÷ EPS in words, or why there is no multiple. */
function times(price: number, eps: number, what: string): string {
  if (eps <= 0) return `no multiple on ${what} (${eps < 0 ? "a loss" : "zero"}, ${usd(eps)})`;
  return `${(price / eps).toFixed(1)}× ${what} (${usd(eps)})`;
}

/** The section's lines, or null when there is no price to value. */
export function valuationLines(v: ValuationInput): string | null {
  const p = v.price;
  if (p == null || !Number.isFinite(p) || p <= 0) return null;
  const lines: string[] = [];

  // A company that reports in another currency (ASML in euros, 2026-11-25): its quarters, its estimate, its sales and its cash are not in the
  // price's dollars, so no multiple is worked out on them.
  const cur = v.reportingCurrency?.toUpperCase();
  if (cur && cur !== "USD") {
    return `It reports in ${cur} and the price is in dollars, so no multiple is worked out on its reported figures (its quarters, its sales, its cash flow).`;
  }

  const cap = v.marketCap != null && v.marketCap > 0 ? v.marketCap : null;
  const earnings: string[] = [];
  const four = v.quarterlyEps.slice(0, 4);
  if (four.length === 4) earnings.push(times(p, four.reduce((a, b) => a + b, 0), "the last four quarters' EPS"));
  if (v.yearEstimate != null) earnings.push(times(p, v.yearEstimate, "this fiscal year's EPS estimate"));
  if (v.nextQuarterEstimate != null) earnings.push(times(p, v.nextQuarterEstimate * 4, "next quarter's EPS estimate × 4"));
  if (earnings.length) lines.push(`Earnings: ${earnings.join(" · ")}`);

  const y = v.lastYear;
  if (cap != null && y?.revenue != null && y.revenue > 0) {
    lines.push(`Sales: ${(cap / y.revenue).toFixed(1)}× ${y.year} revenue (${compact(y.revenue)}), on the market cap above`);
  }
  if (cap != null && y?.freeCashFlow != null) {
    lines.push(`Free cash flow: ${((y.freeCashFlow / cap) * 100).toFixed(1)}% yield on ${y.year}'s ${compact(y.freeCashFlow)}`);
  }
  return lines.length ? lines.join("\n") : null;
}

/** The P/E at `price` on the last four reported quarters' EPS (newest first), as the valuation lines give it; null without four quarters or with a loss. */
export function trailingPe(price: number | null, quarterlyEps: number[]): number | null {
  const four = quarterlyEps.slice(0, 4);
  if (price == null || four.length < 4) return null;
  const eps = four.reduce((a, b) => a + b, 0);
  return eps > 0 ? Math.round((price / eps) * 10) / 10 : null;
}
