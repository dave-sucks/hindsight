/**
 * chart-line.ts — a stock's chart in one line, its one writer (ER-150, final review item 3).
 *
 * The numbers are the indicator snapshot's, the ones the trigger check reads (`chartFacts`,
 * lib/market-data/indicator-snapshot.ts), with the live price as today's close: the averages and
 * which way the 50- and 200-day are heading, RSI, the ATR, the 20-day and 52-week ranges, strength
 * against the S&P over six months, the normal volume and the 20-day move. What the stock's row says
 * (the price, the day, 5 days, 1 and 3 months against the S&P, how far under the 52-week high, the
 * distance from the 50-day) it doesn't say again. The dated levels (swings, the base, gaps, the
 * report day) are the stock's data's (lib/agent/thesis-research/format-data-block.ts).
 *
 * Pure. A recorded row's chart is read as saved: a number it lacks is left out.
 */

import { chartFacts, type IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n: number) => `${n >= 0 ? "+" : "-"}${Math.abs(n).toFixed(1)}%`;
const SLOPE: Readonly<Record<string, string>> = { RISING: "rising", FLAT: "flat", FALLING: "falling" };

/** "as of the 2026-12-03 close: 20d $705.14 · 50d $862.36, falling · …"; null with no chart. */
export function chartLine(chart: Record<string, unknown> | null | undefined, price: number | null): string | null {
  if (!chart) return null;
  const n = (k: string) => num(chart[k]);
  const avg = (label: string, key: string, slopeKey?: string) => {
    const v = n(key);
    const slope = slopeKey && typeof chart[slopeKey] === "string" ? SLOPE[chart[slopeKey] as string] : null;
    return v != null ? `${label} ${money(v)}${slope ? `, ${slope}` : ""}` : null;
  };
  const range = (label: string, low: string, high: string) => (n(low) != null && n(high) != null ? `${label} range ${money(n(low)!)}–${money(n(high)!)}` : null);
  const atr = n("atr14");
  const volume = n("volumeAvg20");
  const parts = [
    avg("20d", "sma20"),
    avg("50d", "sma50", "sma50Slope"),
    avg("150d", "sma150"),
    avg("200d", "sma200", "sma200Slope"),
    n("rsi14") != null ? `RSI ${n("rsi14")} (14-day, from the closes and the live price)` : null,
    atr != null ? `ATR ${money(atr)}${price != null && price > 0 ? ` (${((atr / price) * 100).toFixed(1)}% of the price)` : ""}` : null,
    range("20d", "low20", "high20"),
    range("52w", "low52w", "high52w"),
    n("rsVsSpy6M") != null ? `vs the S&P 6M ${pct(n("rsVsSpy6M")!)}` : null,
    volume != null ? `20d avg volume ${volume >= 1e6 ? `${(volume / 1e6).toFixed(1)}M` : `${Math.round(volume / 1e3)}K`}` : null,
    n("move20dPct") != null ? `20d ${pct(n("move20dPct")!)}` : null,
  ].filter(Boolean);
  if (!parts.length) return null;
  return `as of the ${typeof chart.asOf === "string" ? chart.asOf : "last"} close: ${parts.join(" · ")}`;
}

/** A stock's chart line, named: "MU: as of the … close: …"; null with no chart. */
export function tickerChartLine(ticker: string, chart: Record<string, unknown> | null | undefined, price: number | null): string | null {
  const line = chartLine(chart, price);
  return line ? `${ticker.toUpperCase()}: ${line}` : null;
}

/** Named chart lines under their heading, as every reply and first message prints them; nothing when there are none. */
export const chartsText = (lines: string[]): string => (lines.length ? ["Charts:", ...lines].join("\n") : "");

/** A stock's chart line from its indicator snapshot, with the live price as today's close; null with no snapshot. */
export function snapChartLine(ticker: string, snap: IndicatorSnapshot | null | undefined, price: number | null): string | null {
  return snap ? tickerChartLine(ticker, chartFacts(snap, price) as unknown as Record<string, unknown>, price) : null;
}
