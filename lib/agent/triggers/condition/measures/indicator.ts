/** Indicator: volume, strength vs. the S&P, a gap up, an average's direction, a higher low, the group's fund. docs/plans/TRIGGER_TYPES.md §3.3. */


import { FLAT_SLOPE_PCT, FLUSH_LOOKBACK, SLOPE_LOOKBACK } from "@/lib/market-data/price-structure";
import type { MeasureDef } from "../measure";
import type { Condition } from "../types";
import { PRICE_VARIABLES } from "../variables";

const window = (c: Condition) => (typeof c.settings?.window === "string" ? c.settings.window : "3M");
const WINDOW_WORDS: Readonly<Record<string, string>> = { "1M": "1 month", "3M": "3 months", "6M": "6 months" };

export const volume: MeasureDef = {
  id: "volume",
  reads: ["snapshot", "volume"],
  type: "indicator",
  label: "Volume",
  // "on 2× normal volume or more"
  word: "On",
  value: { suffix: "× normal volume or more", placeholder: "2", range: { what: "Volume", unit: "×", over: 0, max: 50 } },
  // Heavy volume is a sign something happened: its look is news.
  wakes: () => "NEWS",
  fresh: () => ({ watch: "volume" }),
  fits: (c) => c.value != null,
  takes: "value: today's volume so far as a multiple of normal by this time of day, or more (2 = twice).",
  shape: "Volume takes a number: how many times normal volume.",
};

export const strength: MeasureDef = {
  id: "strength",
  reads: ["snapshot"],
  type: "indicator",
  label: "vs. S&P",
  word: "Ahead of the S&P by",
  // "ahead of the S&P by 5 points or more over 3 months"; behind it is legal: "no more than 5 points behind the S&P over 3 months".
  says: (c) => {
    const n = c.value ?? 0;
    const over = WINDOW_WORDS[window(c)] ?? "3 months";
    return n < 0 ? `no more than ${-n} points behind the S&P over ${over}` : `ahead of the S&P by ${n} points or more over ${over}`;
  },
  value: { suffix: "points or more", placeholder: "0", range: { what: "Strength vs the S&P", unit: " points", min: -100, max: 500 } },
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
  takes: "value: its return minus the S&P's, in percentage points, over settings.window 1M, 3M or 6M (negative: no further behind than that).",
  shape: "Strength vs the S&P takes a number and a window of 1M, 3M or 6M.",
};

export const gap: MeasureDef = {
  id: "gap",
  reads: ["snapshot"],
  type: "indicator",
  label: "Gap up",
  // "gapped up 8% or more"
  word: "Gapped up",
  value: { suffix: "% or more", placeholder: "4", range: { what: "A gap", unit: "%", over: 0, max: 100 } },
  rises: () => true,
  wakes: () => "NEWS",
  fresh: () => ({ watch: "gap" }),
  fits: (c) => c.value != null,
  takes: "value: the % it opened above yesterday's close, or more.",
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
  takes: "is above (rising) or below (falling): the average in value, sma50 or sma200, against 20 sessions ago.",
  shape: "An average's direction is rising (above) or falling (below), of the 50-day or the 200-day average.",
};

export const higherLow: MeasureDef = {
  id: "higher_low",
  reads: ["snapshot"],
  type: "indicator",
  label: "Higher low",
  // "holding a higher low 3% or more above the 60-day low"
  word: "Holding a higher low",
  value: {
    suffix: `% or more above the ${FLUSH_LOOKBACK}-day low`,
    placeholder: "3",
    range: { what: "A higher low", unit: "%", min: 0, max: 50 },
  },
  // The selling is done, or it isn't: a buy, an add or a look waits on it; nothing sells on it.
  actions: ["ENTER", "ADD", "REVIEW"],
  rises: () => true,
  fresh: () => ({ watch: "higher_low", value: 3 }),
  fits: (c) => c.value != null,
  takes: `value: the % its newest swing low since the ${FLUSH_LOOKBACK}-day low sits above that low, the price still above it.`,
  shape: `A higher low takes a number: how far, in %, the newest swing low since the ${FLUSH_LOOKBACK}-day low sits above that low.`,
};

/** The averages a group's fund is read against. */
export const FUND_AVERAGES = ["sma20", "sma50", "sma200"] as const;

export const groupFund: MeasureDef = {
  id: "fund",
  // The fund's own chart numbers and its price; the stock's snapshot too, which the fire's figures sit beside.
  reads: ["snapshot", "fund"],
  type: "indicator",
  label: "Group's fund",
  buttons: [
    { is: "above", label: "Above", means: "the stock's group fund (its GICS industry's, else its sector's) is above the average" },
    { is: "below", label: "Below", means: "it is below the average" },
  ],
  value: { none: true, placeholder: "Choose an average" },
  variables: {
    mode: "replace",
    options: PRICE_VARIABLES.filter((v) => (FUND_AVERAGES as readonly string[]).includes(v.id)),
    title: "Choose an average",
    required: "Choose an average: the 20-day, the 50-day or the 200-day.",
  },
  settings: [
    {
      key: "close",
      label: "When it is checked",
      looser: true,
      default: false,
      options: [
        { value: false, label: "Any time in the day" },
        { value: true, label: "Only on the close" },
      ],
    },
  ],
  // "its group's fund is above its 20-day average · only on the close"
  says: (c, words) => `its group's fund is ${c.is === "below" ? "below" : "above"} ${words.replace(/^the /, "its ")}`,
  why: (c, words) => `its group's fund ${c.is === "below" ? "below" : "above"} ${words.replace(/^the /, "its ")}`,
  // The group's turn up or down, not the stock's own price: a buy, an add or a look waits on it; a sale is the stock's own.
  actions: ["ENTER", "ADD", "REVIEW"],
  fresh: () => ({ watch: "fund", is: "above", variable: "sma20" }),
  fits: (c) => (c.is === "above" || c.is === "below") && (FUND_AVERAGES as readonly string[]).includes(c.variable ?? ""),
  takes: "is above or below: its group's fund (its GICS industry's, else its sector's) against the average in value, sma20, sma50 or sma200. settings.close.",
  shape: "A group's fund is above or below its own 20-, 50- or 200-day average; it can wait for the close.",
};
