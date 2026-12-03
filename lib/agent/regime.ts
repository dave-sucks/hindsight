/**
 * regime.ts — the market's reading, the one sizing uses (TRADING_PLAYBOOK.md Part C).
 *
 *   RISK_OFF  SPY more than 1% below its 200-day
 *   CAUTION   SPY more than 1% below its 50-day (not RISK_OFF)
 *   RISK_ON   otherwise
 *
 * The 1% buffer (REGIME_BUFFER_PCT, Dave 2026-09-11): a line with no
 * buffer flips on noise — on 2026-09-10 SPY closed 42¢ under its 50-day
 * and every buy would have been halved.
 *
 * An INPUT, never a gate (DAV-251, AGENT_REBUILD.md §2.4): the reading
 * sizes a buy (regimeSizeMultiplier, lib/agent/position-sizing.ts) and every
 * buy proposal carries the line. Nothing refuses on it. Read from the daily
 * indicator snapshot, so it is as of the last close.
 *
 * The line is a fact (expert review 2.3): the reading, how far SPY is from
 * each average, and what the app does to a buy's size. No advice: whether a
 * setup works in this market is the agent's judgment, taught in its
 * instructions. How broad the market is and how SPY has traded since its low
 * are the market numbers' own lines (lib/market-data/market-numbers.ts).
 */

import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { regimeSizeMultiplier, type Regime } from "@/lib/agent/position-sizing";

/** The regime in the words the line uses. */
const MARKET_WORD: Record<Regime, string> = { RISK_ON: "risk-on", CAUTION: "cautious", RISK_OFF: "risk-off" };
/** SPY must be this far under an average before it counts as below it. */
export const REGIME_BUFFER_PCT = 1;

export interface RegimeReading {
  regime: Regime;
  /** SPY's last close and its averages. */
  spyClose: number;
  spy50: number;
  spy200: number;
  /** "Market cautious: SPY $739.05 is 2.2% under its 50-day ($755.94) and 0.7% over its 200-day ($733.89)", no full stop. */
  reading: string;
  /** What the app does to a new buy's size in this market ("New buys are half size."); null when it does nothing. */
  size: string | null;
  /** The reading and the size, as one line. */
  line: string;
}

/** What a size multiplier does to a buy, in words; null for none. */
function sizeWords(mult: number): string | null {
  if (mult === 1) return null;
  return mult === 0.5 ? "New buys are half size." : `New buys are ${Math.round(mult * 100)}% of their normal size.`;
}

/** The reading with when it was read, then the size: "Market cautious: …, as of Tuesday's close, Dec 1. New buys are half size." */
export function regimeLine(r: RegimeReading, asOf?: string | null): string {
  return `${r.reading}${asOf ? `, ${asOf}` : ""}.${r.size ? ` ${r.size}` : ""}`;
}

export function computeRegime(spy: IndicatorSnapshot | null | undefined): RegimeReading | null {
  if (!spy) return null;
  const close = spy.closes[spy.closes.length - 1];
  const s50 = spy.sma[50];
  const s200 = spy.sma[200];
  if (close == null || s50 == null || s200 == null) return null;

  const under = (avg: number) => close < avg * (1 - REGIME_BUFFER_PCT / 100);
  const regime: Regime = under(s200) ? "RISK_OFF" : under(s50) ? "CAUTION" : "RISK_ON";

  // In plain words (lib/agent/voice.ts): no codes.
  const from = (avg: number, label: string) => {
    const pct = ((close - avg) / avg) * 100;
    return `${Math.abs(pct).toFixed(1)}% ${pct >= 0 ? "over" : "under"} its ${label} ($${avg.toFixed(2)})`;
  };
  const reading = `Market ${MARKET_WORD[regime]}: SPY $${close.toFixed(2)} is ${from(s50, "50-day")} and ${from(s200, "200-day")}`;
  const size = sizeWords(regimeSizeMultiplier(regime));
  const r = { regime, spyClose: close, spy50: s50, spy200: s200, reading, size, line: "" };
  r.line = regimeLine(r);
  return r;
}
