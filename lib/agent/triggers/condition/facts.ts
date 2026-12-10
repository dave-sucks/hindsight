/**
 * The numbers behind a chart fire, in one line, one entry per measure.
 *
 * A TRIGGER_FIRED row that says "Buy if within 2% of 50-day average" makes the
 * next agent re-fetch what the check already knew. The fire carries the
 * figures instead: "50-day $378.22; price $376.10 (−0.6% from it)".
 *
 * Server-only, like the checker beside it (./read): it reads the daily
 * indicator snapshot's helpers.
 */

import { movePctOverSessions, normalVolumeShare, volumeRatio, type IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";
import { describeCluster, insiderCluster } from "@/lib/market-data/insider-cluster";
import { SLOPE_LOOKBACK } from "@/lib/market-data/price-structure";
import type { GroupFundRead } from "../evaluate";
import type { Condition, Watch, When } from "./types";
import { conditionsOf, isGroup } from "./types";
import { shapeOf } from "./valid";
import { num } from "./words";

interface Today {
  open?: number | null;
  volume?: number | null;
  prevClose?: number | null;
  /** The check's clock: an insider cluster counts back from it. */
  now?: Date;
  /** The stock's group fund, when a condition reads it. */
  fund?: GroupFundRead | null;
}
type Facts = (c: Condition, snap: IndicatorSnapshot, px: number | null, today: Today | null | undefined) => string | null;

const $ = (n: number) => `$${n.toFixed(2)}`;
const pct = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}%`;
const smaPeriod = (v: string | undefined) => (v && /^sma(\d+)$/.test(v) ? (Number(v.slice(3)) as 20 | 50 | 150 | 200) : null);

/** "50-day $378.22; price $376.10 (−0.6% from it)" — under, over or near an average. */
const average: Facts = (c, snap, px) => {
  const period = smaPeriod(c.variable);
  const avg = period ? snap.sma[period] : null;
  if (period == null || avg == null || px == null) return null;
  return `${period}-day ${$(avg)}; price ${$(px)} (${pct(((px - avg) / avg) * 100)} from it)`;
};

const FACTS: Partial<Record<Watch, Facts>> = {
  price: (c, snap, px) => {
    if (smaPeriod(c.variable)) return average(c, snap, px, null);
    if (c.variable === "high20" || c.variable === "high52") {
      const hi = c.variable === "high20" ? snap.high20 : snap.high52w;
      return px == null ? null : `prior ${c.variable === "high20" ? "20-day" : "52-week"} high ${$(hi)}; price ${$(px)}`;
    }
    return null;
  },
  move: (c, snap, px) => {
    if (smaPeriod(c.variable)) return average(c, snap, px, null);
    if (c.variable === "high20") {
      return px == null ? null : `prior 20-day high ${$(snap.high20)}; price ${$(px)} (${(((snap.high20 - px) / snap.high20) * 100).toFixed(1)}% below)`;
    }
    if (c.variable === "high52") {
      return px == null ? null : `52-week high ${$(snap.high52w)}; price ${$(px)} (${(((snap.high52w - px) / snap.high52w) * 100).toFixed(1)}% below)`;
    }
    if (c.variable === "close_5d" || c.variable === "close_20d") {
      if (px == null) return null;
      const n = c.variable === "close_5d" ? 5 : 20;
      const m = movePctOverSessions(snap, px, n);
      const base = snap.closes[snap.closes.length - n];
      return m == null || base == null ? null : `${n}-session move ${pct(m)} from ${$(base)}`;
    }
    return null;
  },
  volume: (_c, snap, _px, today) => {
    const r = volumeRatio(snap, today?.volume, today?.now);
    if (r == null || today?.volume == null) return null;
    const m = (today.volume / 1e6).toFixed(2);
    return normalVolumeShare(today.now) < 1 ? `volume so far ${m}M = ${r.toFixed(2)}× normal by this time of day` : `volume ${m}M = ${r.toFixed(2)}× the 20-day average`;
  },
  strength: (c, snap) => {
    const window = (c.settings?.window ?? "3M") as keyof IndicatorSnapshot["rsVsSpy"];
    const rs = snap.rsVsSpy[window];
    return rs == null ? null : `${window} return vs SPY ${rs >= 0 ? "+" : ""}${rs} pts (as of ${snap.asOf})`;
  },
  gap: (c, snap, _px, today) => {
    const min = c.value ?? 0;
    if (today?.open != null && today.prevClose) {
      const g = ((today.open - today.prevClose) / today.prevClose) * 100;
      if (g >= min) return `opened ${pct(g)} over the prior close ${$(today.prevClose)}`;
    }
    const g = snap.gaps.find((x) => x.pct >= min);
    return g ? `gapped ${pct(g.pct)} ${g.sessionsAgo} session${g.sessionsAgo === 1 ? "" : "s"} ago (gap-day low ${$(g.low)}, high ${$(g.high)})` : null;
  },
  trend: (c, snap) => {
    const period = c.variable === "sma200" ? 200 : 50;
    const slope = snap.smaSlope?.[period];
    const avg = snap.sma[period];
    return slope == null || avg == null ? null : `${period}-day ${$(avg)}, ${slope.toLowerCase()} over the last ${SLOPE_LOOKBACK} sessions`;
  },
  higher_low: (_c, snap, px) => {
    const f = snap.flush;
    if (!f) return null;
    const low = `60-day low ${$(f.low.price)} (${f.low.date})`;
    if (!f.higherLow) return `${low}; no higher low since`;
    const above = ((f.higherLow.price - f.low.price) / f.low.price) * 100;
    return `${low}; higher low ${$(f.higherLow.price)} (${f.higherLow.date}), ${above.toFixed(1)}% above it${px != null ? `; price ${$(px)}` : ""}`;
  },
  // "SMH $467.13; its 20-day $459.53 (+1.7% from it)"
  fund: (c, _snap, _px, today) => {
    const f = today?.fund;
    const period = smaPeriod(c.variable);
    const avg = f && period ? f.snapshot.sma[period] : null;
    const price = f ? (f.price ?? f.snapshot.closes.at(-1) ?? null) : null;
    if (!f || avg == null || price == null) return null;
    return `${f.symbol} ${$(price)}; its ${period}-day ${$(avg)} (${pct(((price - avg) / avg) * 100)} from it)`;
  },
  // "XLK −0.8% on the day; the stock −5.1%: 4.3 points behind it"
  group_move: (_c, snap, px, today) => {
    const f = today?.fund;
    const prev = today?.prevClose ?? snap.closes.at(-1) ?? null;
    const fund = f && f.price != null ? movePctOverSessions(f.snapshot, f.price, 1) : null;
    if (!f || fund == null || px == null || prev == null || !(prev > 0)) return null;
    const stock = ((px - prev) / prev) * 100;
    const gap = stock - fund;
    return `${f.symbol} ${pct(fund)} on the day; the stock ${pct(stock)}: ${Math.abs(gap).toFixed(1)} points ${gap < 0 ? "behind" : "ahead of"} it`;
  },
  // Names the buyers (DAV-252).
  insiders: (c, snap, _px, today) =>
    snap.insiderBuys && today?.now ? describeCluster(insiderCluster(snap.insiderBuys, num(c.settings?.days) ?? 30, today.now)) : null,
};

function whenFacts(w: When, snap: IndicatorSnapshot, px: number | null, today: Today | null | undefined): string | null {
  if (!isGroup(w)) return FACTS[w.watch]?.(w, snap, px, today) ?? null;
  const parts = w.conditions.map((c) => whenFacts(c, snap, px, today)).filter((x): x is string => !!x);
  return parts.length ? parts.join("; ") : null;
}

const STREET_WORDS: Readonly<Record<string, string>> = { street_avg: "average", street_high: "high", street_low: "low" };

/**
 * The figures behind a fire on a Street variable: the target it read and the
 * price against it. Null when the condition reads no Street variable or the
 * check had no row.
 */
export function describeStreetFire(
  p: unknown,
  street: { targetAvg: number; targetHigh: number; targetLow: number; asOf: string } | null | undefined,
  price: number | null | undefined,
): string | null {
  const w = shapeOf(p);
  if (!w || !street) return null;
  const parts = conditionsOf(w)
    .filter((c) => c.variable != null && STREET_WORDS[c.variable] != null)
    .map((c) => {
      const which = STREET_WORDS[c.variable!];
      const line = which === "average" ? street.targetAvg : which === "high" ? street.targetHigh : street.targetLow;
      const px = price != null && price > 0 ? price : null;
      return `Street ${which} target ${$(line)} (as of ${street.asOf.slice(5)})${px != null ? `; price ${$(px)} (${pct(((px - line) / line) * 100)} from it)` : ""}`;
    });
  return parts.length ? parts.join("; ") : null;
}

/** The figures behind a chart fire, or null when it has none (a typed price, a schedule) or the snapshot is missing. */
export function describeChartFire(
  p: unknown,
  snap: IndicatorSnapshot | null | undefined,
  price: number | null | undefined,
  today?: Today | null,
): string | null {
  const w = shapeOf(p);
  if (!snap || !w) return null;
  return whenFacts(w, snap, price != null && price > 0 ? price : null, today);
}
