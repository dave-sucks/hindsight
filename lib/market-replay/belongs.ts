/**
 * The who-belongs test a market replay runs for a playbook: its "Needs"
 * (`preconditions`, lib/agent/knowledge/setups.ts) that numbers can decide,
 * each tied to the line it decides by its index. A line with no check here is
 * judgment (a Writer's call) and the replay says it wasn't checked. A line
 * whose numbers aren't filed is neither passed nor failed: the stock has "no
 * numbers", counted apart (expert review 1.0a-7). Pure.
 */
import { EP_GAP_MIN_PCT, EP_GAP_MIN_VOLUME_RATIO, type SetupId, type Setup } from "@/lib/agent/knowledge/setups";
import { M3, type DailyBar, type PriceStructure } from "@/lib/market-data/price-structure";
import type { Quality } from "@/lib/market-data/business-quality";

/** What a check reads: the chart through the last completed session, and the filed statements' numbers as of that morning. */
export interface BelongsFacts {
  chart: PriceStructure;
  /** The completed sessions the chart was drawn from, oldest first; a check that needs them fails without them. */
  bars?: DailyBar[];
  /** Undefined when the playbook reads none; null when none are filed by that day. */
  quality?: Quality | null;
}

interface Check {
  /** The index of the line in the setup's `preconditions` it decides. */
  need: number;
  /** The line's opening words, held to the setup's text by the tests. */
  says: string;
  pass: (f: BelongsFacts) => boolean;
  /** Whether the numbers the line reads are there at all; without them the line is unknown, not failed. Always there when absent. */
  known?: (f: BelongsFacts) => boolean;
}

/** A stock's who-belongs test on a morning: it passes, it fails a line, or a line's numbers aren't filed and none fails. */
export type Verdict = "passes" | "fails" | "no numbers";

/** Five fiscal years, as the compounder's lines say. */
const FIVE = 5;

/** The last leg: the last close over the lowest low of the last 3 months (63 sessions), as a %. */
export function legPct(bars: DailyBar[] | undefined): number | null {
  if (!bars || bars.length < M3) return null;
  const low = Math.min(...bars.slice(-M3).map((b) => b.low));
  return low > 0 ? (bars[bars.length - 1].close / low - 1) * 100 : null;
}

/**
 * The flag: sessions since the 20-day high (1 = it was the last session) and how far the
 * lowest low since then sits under it, as a % (the high over that low).
 */
export function flagPause(bars: DailyBar[] | undefined): { sessionsOff: number; depthPct: number } | null {
  if (!bars || bars.length < 20) return null;
  const last20 = bars.slice(-20);
  let k = 0;
  for (let j = 1; j < last20.length; j++) if (last20[j].high > last20[k].high) k = j;
  const low = Math.min(...last20.slice(k).map((b) => b.low));
  return { sessionsOff: last20.length - k, depthPct: (last20[k].high / low - 1) * 100 };
}

export const WHO_BELONGS: Partial<Record<SetupId, Check[]>> = {
  MA_PULLBACK: [
    { need: 0, says: "Trend Template passes", pass: (f) => f.chart.trendTemplate?.pass === true },
    { need: 1, says: "Never a stock under a falling 200-day average", pass: (f) => !(f.chart.sma.d200?.slope === "FALLING" && f.chart.price < f.chart.sma.d200.value) },
  ],
  BASE_BREAKOUT: [{ need: 0, says: "Trend Template passes", pass: (f) => f.chart.trendTemplate?.pass === true }],
  // Expert review 1.9a: every line but the report's, which no replay data holds.
  MOMENTUM_FLAG: [
    { need: 0, says: "Its last leg rose 30% or more", pass: (f) => (legPct(f.bars) ?? 0) >= 30 },
    { need: 1, says: "Above its 50- and 200-day averages", pass: (f) => f.chart.sma.d50 != null && f.chart.sma.d200 != null && f.chart.price > f.chart.sma.d50.value && f.chart.price > f.chart.sma.d200.value },
    {
      need: 2,
      says: "Paused at least 3 sessions off its 20-day high, and no more than 25% under it",
      pass: (f) => {
        const p = flagPause(f.bars);
        return p != null && p.sessionsOff >= 3 && p.depthPct <= 25;
      },
    },
    { need: 3, says: "An average daily range of 3", pass: (f) => (f.chart.adr20Pct ?? 0) >= 3 },
  ],
  // The chart's gaps are the last 10 sessions'.
  EPISODIC_PIVOT: [
    { need: 1, says: "Gap ≥ 8%", pass: (f) => f.chart.gaps.some((g) => g.direction === "UP" && g.pct >= EP_GAP_MIN_PCT && (g.volumeRatio ?? 0) >= EP_GAP_MIN_VOLUME_RATIO) },
  ],
  // No year worked out of the filings, or a year's free cash flow or net income not filed, is "no numbers":
  // a compounder investor reads the annual report then, and doesn't call the business bad.
  COMPOUNDER_ACCUMULATION: [
    { need: 0, says: "Return on capital", known: (f) => !!f.quality, pass: (f) => !!f.quality && f.quality.years.length >= FIVE && f.quality.averageReturn >= 20 && f.quality.lowestReturn >= 15 },
    {
      need: 1,
      says: "Free cash flow at least 80%",
      known: (f) => !!f.quality && f.quality.years.every((y) => y.freeCashFlow != null && y.netIncome != null),
      pass: (f) => !!f.quality && f.quality.years.length >= FIVE && f.quality.cashPct != null && f.quality.cashPct >= 80,
    },
    // "where the company reports one": no gross margin filed passes.
    { need: 2, says: "The latest gross margin", known: (f) => !!f.quality, pass: (f) => !!f.quality && (f.quality.marginUnderHigh == null || f.quality.marginUnderHigh <= 5) },
  ],
};

/** Whether the playbook's test reads the filed statements. */
export const readsQuality = (id: SetupId) => (WHO_BELONGS[id] ?? []).some((c) => c.says.startsWith("Return on capital"));

/** The setup's lines the replay checks, and the ones it leaves to judgment. */
export function belongsLines(setup: Setup): { checked: string[]; notChecked: string[] } {
  const checks = WHO_BELONGS[setup.id] ?? [];
  const checked = new Set(checks.map((c) => c.need));
  return {
    checked: setup.preconditions.filter((_, i) => checked.has(i)),
    notChecked: setup.preconditions.filter((_, i) => !checked.has(i)),
  };
}

/** The stock's test this morning: it fails when a line it has the numbers for fails, has "no numbers" when none fails but a line's numbers aren't filed. */
export function verdict(setup: Setup, f: BelongsFacts): Verdict {
  const checks = WHO_BELONGS[setup.id] ?? [];
  const known = checks.filter((c) => !c.known || c.known(f));
  if (!known.every((c) => c.pass(f))) return "fails";
  return known.length < checks.length ? "no numbers" : "passes";
}

/** Does the stock pass every checked line this morning. A stock with no numbers isn't watched: nothing says it belongs. */
export function belongs(setup: Setup, f: BelongsFacts): boolean {
  return verdict(setup, f) === "passes";
}
