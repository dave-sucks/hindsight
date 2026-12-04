/** Indicator: volume, RSI, strength vs. the S&P, a gap up, an average's direction. docs/plans/TRIGGER_TYPES.md §3.3. */


import { FLAT_SLOPE_PCT, SLOPE_LOOKBACK } from "@/lib/market-data/price-structure";
import type { MeasureDef } from "../measure";
import type { Condition } from "../types";
import { PRICE_VARIABLES } from "../variables";

const window = (c: Condition) => (typeof c.settings?.window === "string" ? c.settings.window : "3M");

export const volume: MeasureDef = {
  id: "volume",
  reads: ["snapshot", "volume"],
  type: "indicator",
  label: "Volume",
  word: "Above",
  why: (_c, words) => words,
  value: { suffix: "× normal volume", placeholder: "2", range: { what: "Volume", unit: "×", over: 0, max: 50 } },
  // Heavy volume is a sign something happened: its look is news.
  wakes: () => "NEWS",
  fresh: () => ({ watch: "volume" }),
  fits: (c) => c.value != null,
  shape: "Volume takes a number: how many times normal volume.",
};

export const rsi: MeasureDef = {
  id: "rsi",
  reads: ["snapshot"],
  type: "indicator",
  label: "RSI",
  buttons: [
    { is: "below", label: "Below", means: "RSI is below the number (oversold)" },
    { is: "above", label: "Above", means: "RSI is above the number (overbought)" },
  ],
  why: (c, words) => words.replace(/^RSI /, `RSI ${c.is === "above" ? "above" : "below"} `),
  value: { prefix: "RSI", placeholder: "30", range: { what: "RSI", min: 0, max: 100 } },
  settings: [
    {
      key: "period",
      label: "RSI length",
      default: 14,
      identity: true,
      options: [
        { value: 14, label: "14-day RSI" },
        { value: 2, label: "2-day RSI" },
      ],
    },
  ],
  rises: (c) => (c.is === "above" ? true : c.is === "below" ? false : null),
  fresh: () => ({ watch: "rsi", is: "below" }),
  fits: (c) => c.value != null && (c.is === "above" || c.is === "below"),
  shape: "RSI is above or below a number.",
};

export const strength: MeasureDef = {
  id: "strength",
  reads: ["snapshot"],
  type: "indicator",
  label: "vs. S&P",
  word: "Above",
  why: (_c, words) => words.replace(" · over ", " over "),
  // Points ahead of the S&P; behind it is legal ("not lagging by more than 5").
  value: { suffix: "points ahead of the S&P", placeholder: "0", range: { what: "Strength vs the S&P", unit: " points", min: -100, max: 500 } },
  settings: [
    {
      key: "window",
      label: "Measured over",
      default: "3M",
      identity: true,
      options: [
        { value: "1M", label: "Over 1 month" },
        { value: "3M", label: "Over 3 months" },
        { value: "6M", label: "Over 6 months" },
      ],
    },
  ],
  // Ahead of the S&P is up; "not lagging by more than N" is neither.
  rises: (c) => ((c.value ?? 0) >= 0 ? true : null),
  fresh: () => ({ watch: "strength", settings: { window: "3M" } }),
  fits: (c) => c.value != null && ["1M", "3M", "6M"].includes(window(c)),
  shape: "Strength vs the S&P takes a number and a window of 1M, 3M or 6M.",
};

export const gap: MeasureDef = {
  id: "gap",
  reads: ["snapshot"],
  type: "indicator",
  label: "Gap up",
  word: "Above",
  why: (c) => `gapped up ${c.value ?? 0}%`,
  value: { suffix: "% gap up", placeholder: "4", range: { what: "A gap", unit: "%", over: 0, max: 100 } },
  rises: () => true,
  wakes: () => "NEWS",
  fresh: () => ({ watch: "gap" }),
  fits: (c) => c.value != null,
  shape: "A gap takes a number: the % gap up.",
};

/** The averages whose direction the daily snapshot keeps (IndicatorSnapshot.smaSlope). */
export const TREND_AVERAGES = ["sma50", "sma200"] as const;

export const trend: MeasureDef = {
  id: "trend",
  reads: ["snapshot"],
  type: "indicator",
  label: "Average's direction",
  buttons: [
    { is: "above", label: "Rising", means: `the average is more than ${FLAT_SLOPE_PCT}% higher than ${SLOPE_LOOKBACK} sessions ago` },
    { is: "below", label: "Falling", means: `the average is more than ${FLAT_SLOPE_PCT}% lower than ${SLOPE_LOOKBACK} sessions ago` },
  ],
  value: { none: true, placeholder: "Choose an average" },
  variables: {
    mode: "replace",
    options: PRICE_VARIABLES.filter((v) => (TREND_AVERAGES as readonly string[]).includes(v.id)),
    title: "Choose an average",
    required: "Choose an average: the 50-day or the 200-day.",
  },
  // "the 50-day average is rising"
  says: (c, words) => `${words} is ${c.is === "below" ? "falling" : "rising"}`,
  why: (c, words) => `${words} ${c.is === "below" ? "falling" : "rising"}`,
  fresh: () => ({ watch: "trend", is: "above", variable: "sma50" }),
  fits: (c) => (c.is === "above" || c.is === "below") && (TREND_AVERAGES as readonly string[]).includes(c.variable ?? ""),
  shape: "An average's direction is rising (above) or falling (below), of the 50-day or the 200-day average.",
};
