/**
 * The who-belongs test a market replay runs for a playbook: its "Needs"
 * (`preconditions`, lib/agent/knowledge/setups.ts) that numbers can decide,
 * each tied to the line it decides by its index. A line with no check here is
 * judgment (a Writer's call) and the replay says it wasn't checked. Pure.
 */
import { EP_GAP_MIN_PCT, EP_GAP_MIN_VOLUME_RATIO, type SetupId, type Setup } from "@/lib/agent/knowledge/setups";
import type { PriceStructure } from "@/lib/market-data/price-structure";
import type { Quality } from "@/lib/market-data/business-quality";

/** What a check reads: the chart through the last completed session, and the filed statements' numbers as of that morning. */
export interface BelongsFacts {
  chart: PriceStructure;
  /** Undefined when the playbook reads none; null when none are filed by that day. */
  quality?: Quality | null;
}

interface Check {
  /** The index of the line in the setup's `preconditions` it decides. */
  need: number;
  /** The line's opening words, held to the setup's text by the tests. */
  says: string;
  pass: (f: BelongsFacts) => boolean;
}

/** Five fiscal years, as the compounder's lines say. */
const FIVE = 5;

export const WHO_BELONGS: Partial<Record<SetupId, Check[]>> = {
  MA_PULLBACK: [
    { need: 0, says: "Trend Template passes", pass: (f) => f.chart.trendTemplate?.pass === true },
    { need: 1, says: "Never a stock under a falling 200-day average", pass: (f) => !(f.chart.sma.d200?.slope === "FALLING" && f.chart.price < f.chart.sma.d200.value) },
  ],
  BASE_BREAKOUT: [{ need: 0, says: "Trend Template passes", pass: (f) => f.chart.trendTemplate?.pass === true }],
  MOMENTUM_FLAG: [{ need: 1, says: "An average daily range of 3", pass: (f) => (f.chart.adr20Pct ?? 0) >= 3 }],
  // The chart's gaps are the last 10 sessions'.
  EPISODIC_PIVOT: [
    { need: 1, says: "Gap ≥ 8%", pass: (f) => f.chart.gaps.some((g) => g.direction === "UP" && g.pct >= EP_GAP_MIN_PCT) },
    { need: 2, says: "Volume ≥ 3×", pass: (f) => f.chart.gaps.some((g) => g.direction === "UP" && g.pct >= EP_GAP_MIN_PCT && (g.volumeRatio ?? 0) >= EP_GAP_MIN_VOLUME_RATIO) },
  ],
  RSI2_BOUNCE: [{ need: 0, says: "Price above the 200-day", pass: (f) => f.chart.sma.d200 != null && f.chart.price > f.chart.sma.d200.value }],
  COMPOUNDER_ACCUMULATION: [
    { need: 0, says: "Return on capital", pass: (f) => !!f.quality && f.quality.years.length >= FIVE && f.quality.averageReturn >= 20 && f.quality.lowestReturn >= 15 },
    { need: 1, says: "Free cash flow at least 80%", pass: (f) => !!f.quality && f.quality.years.length >= FIVE && f.quality.cashPct != null && f.quality.cashPct >= 80 },
    // "where the company reports one": no gross margin filed passes.
    { need: 2, says: "The latest gross margin", pass: (f) => !!f.quality && (f.quality.marginUnderHigh == null || f.quality.marginUnderHigh <= 5) },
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

/** Does the stock pass every checked line this morning. */
export function belongs(setup: Setup, f: BelongsFacts): boolean {
  return (WHO_BELONGS[setup.id] ?? []).every((c) => c.pass(f));
}
