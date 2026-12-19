/**
 * Price: a $ level, and a % from another price. docs/plans/TRIGGER_TYPES.md §3.2.
 *
 * "Below the 200-day", "up 15% from what we paid" and "down 15% from the high" are
 * these two measures with a variable, not kinds of their own.
 */


import type { MeasureDef } from "../measure";
import { PRICE_VARIABLES, variableDef } from "../variables";

import { trailFireLevel } from "../../trail";

const SMA_PERIOD: Readonly<Record<string, 20 | 50 | 150 | 200>> = { sma20: 20, sma50: 50, sma150: 150, sma200: 200 };
const MOVE_WINDOW: Readonly<Record<string, "1D" | "5D" | "20D">> = { prev_close: "1D", close_5d: "5D", close_20d: "20D" };
/** Wall Street's targets: reached from below only, like a high. Never a floor against the Street. */
const STREET = new Set(["street_avg", "street_high", "street_low"]);

export const price: MeasureDef = {
  id: "price",
  type: "price",
  label: "$ Price",
  buttons: [
    { is: "below", label: "Below", means: "the price is below the value (a pullback)" },
    { is: "above", label: "Above", means: "the price is above the value (a breakout, adding on strength)" },
  ],
  // A level read only on the close says so in words: "a close above $52.25".
  why: (c, words) => `${c.settings?.close ? "a close " : ""}${c.is === "above" ? "above" : "below"} ${words.replace(" · only on the close", "")}`,
  value: { prefix: "$", placeholder: "0.00", range: { what: "A typed price", unit: "$", over: 0 }, missing: "Enter a price, or use a price variable." },
  variables: { mode: "replace", options: PRICE_VARIABLES, title: "Use a price instead" },
  settings: [
    {
      key: "close",
      label: "When it is checked",
      // A line that waits for the close lets the stock trade under it all day.
      looser: true,
      default: false,
      options: [
        { value: false, label: "Any time in the day" },
        { value: true, label: "Only on the close", pill: "" },
      ],
    },
  ],
  level: (c) => !c.variable,
  // A typed price is a line at that price; with a variable (an average, a high) it has no one price.
  line: (c, ctx) =>
    !c.variable && c.value != null && (c.is === "above" || c.is === "below")
      ? { price: c.value, side: (c.is === "above") === ctx.isLong ? "UPSIDE" : "DOWNSIDE", projected: false }
      : null,
  closeReason: (c, isLong) => (c.variable ? null : (c.is === "below") === isLong ? "STOP" : "TARGET"),
  rises: (c) => (c.is === "above" ? true : c.is === "below" ? false : null),
  fresh: () => ({ watch: "price", is: "below" }),
  check: (c, ctx) => {
    if (!c.variable && ctx.level !== "THESIS") {
      return "A typed price can't apply to every stock. Use a price variable instead, like the 200-day average.";
    }
    return null;
  },
  // A typed price either way; an average or what we paid either way; a high, or a Street target, only from below (a new high; the Street is never a floor). On the close only for a typed price or an average.
  fits: (c) => {
    if (c.is !== "above" && c.is !== "below") return false;
    if (!c.variable) return c.value != null;
    if (SMA_PERIOD[c.variable] != null) return true;
    if (c.variable === "entry") return c.settings?.close !== true;
    if (c.settings?.close === true) return false;
    return ((c.variable === "high20" || c.variable === "high52" || STREET.has(c.variable)) && c.is === "above");
  },
  takes: "is below (a pullback to it) or above (a break through it) the price in value; never below a Street target. settings.close.",
  shape: "A price is above or below a typed price, an average or what we paid, or above a high or one of the Street's targets (never below the Street: it is evidence, not a floor); only a typed price or an average can wait for the close.",
};

export const move: MeasureDef = {
  id: "move",
  type: "price",
  label: "% Move",
  buttons: [
    { is: "below", label: "Down", means: "the price is down that % or more from the line in variable (from the high since we bought: a trail; from the 20-day high: a dip)" },
    { is: "near", label: "Within", means: "the price is within that % of the line (an average, the 52-week high)" },
    { is: "above", label: "Up", means: "the price is up that % or more from the line" },
  ],
  value: {
    suffix: "%",
    placeholder: "0",
    range: { what: "A move", unit: "%", over: 0 },
    ranges: [
      { is: "near", variables: Object.keys(SMA_PERIOD), range: { what: "Within an average", unit: "%", over: 0, max: 10 } },
      { is: "near", variables: ["high52"], range: { what: "Within the 52-week high", unit: "%", min: 0, max: 100 } },
      // A give-back under 1% would fire on noise the moment the high is set.
      { is: "below", variables: ["peak"], range: { what: "A trail", unit: "%", min: 1, under: 100, why: "Under 1% fires on noise the moment a high is set." } },
      { is: "below", range: { what: "A fall", unit: "%", over: 0, under: 100, why: "A fall of 100% or more can't happen." } },
    ],
  },
  // "up 7% on the day", "down 12% from the high since we bought"; within a line reads as the sentence does.
  why: (c, words) => {
    if (atPeak(c)) return bestGainWords(words);
    if (c.is !== "above" && c.is !== "below") return `within ${words}`;
    const dir = c.is === "above" ? "up" : "down";
    return c.variable === "prev_close" ? `${dir} ${c.value ?? 0}% on the day${c.settings?.close ? " at the close" : ""}` : `${dir} ${words}`;
  },
  // Read at the high since we bought, it is a fact about the past, and says so (expert review F1-25).
  says: (c, words) => (atPeak(c) ? bestGainWords(words) : null),
  pillSays: (c, value) => (atPeak(c) ? { label: "was up", value } : null),
  past: (c) => atPeak(c),
  variables: {
    mode: "from",
    options: PRICE_VARIABLES,
    title: "Measured from",
    word: (c) => (c.is === "near" ? "of" : "from"),
    required: "Choose what the % is measured from.",
    usual: "prev_close",
  },
  settings: [
    // The same choice a price line has: a move that comes back by the bell isn't one a close-only rule acts on (expert review 1.2-2).
    {
      key: "close",
      label: "When it is checked",
      looser: true,
      default: false,
      options: [
        { value: false, label: "Any time in the day" },
        { value: true, label: "Only on the close", pill: "" },
      ],
    },
    {
      key: "at",
      label: "Read at",
      // Our best gain since the buy is a different rule from today's gain (expert review 1.11-4).
      identity: true,
      default: "price",
      options: [
        { value: "price", label: "Today's price" },
        { value: "peak", label: "At the high since we bought", pill: "" },
      ],
      means: '"peak" reads our best gain since the buy, up from entry only, not a trail; a trail is variable "peak".',
    },
  ],
  // A % from our position is a line that moves with it: a give-back off the high, a gain or loss off what we paid.
  // Our best gain since the buy is a fact about the past, with no line today.
  line: (c, ctx) => {
    if (c.value == null || (c.is !== "above" && c.is !== "below") || atPeak(c)) return null;
    const side = c.is === "above" ? "UPSIDE" : "DOWNSIDE";
    if (c.variable === "peak") {
      return { price: trailFireLevel(c.value, { peak: ctx.peakPrice, isLong: ctx.isLong }), side, projected: true };
    }
    if (c.variable !== "entry") return null;
    const avg = ctx.avgCost;
    if (avg == null || avg <= 0) return { price: null, side, projected: true };
    const favourable = (c.is === "above") === ctx.isLong;
    return { price: favourable ? avg * (1 + c.value / 100) : avg * (1 - c.value / 100), side, projected: true };
  },
  // A give-back from what we paid or the high protects a gain (STOP); a move off a recent close with the position is a TARGET.
  closeReason: (c, isLong) => {
    if (!c.variable || atPeak(c)) return null;
    if (variableDef(c.variable).position) return "STOP";
    if (MOVE_WINDOW[c.variable] == null) return null;
    return (c.is === "above") === isLong ? "TARGET" : "STOP";
  },
  // Near the 52-week high is up; near an average is neither.
  rises: (c) => (atPeak(c) ? null : c.is === "near" ? (c.variable === "high52" ? true : null) : c.is === "above" ? true : c.is === "below" ? false : null),
  // A sharp move up or down is a sign something happened: its review is news. Within a line is a level, a routine review.
  wakes: (c) => (c.is === "above" || c.is === "below" ? "NEWS" : null),
  fresh: () => ({ watch: "move", is: "below", variable: "prev_close" }),
  // Within: of an average or the 52-week high. Above or below: a recent close or what we paid; below only for the high since we bought.
  // Read at the high since we bought: only a gain from what we paid ("our best gain since the buy"), a fact about the past with no close to wait for.
  fits: (c) => {
    if (!c.variable || c.value == null) return false;
    if (atPeak(c)) return c.variable === "entry" && c.is === "above" && c.settings?.close !== true;
    if (c.is === "near") return SMA_PERIOD[c.variable] != null || c.variable === "high52";
    if (c.is !== "above" && c.is !== "below") return false;
    return MOVE_WINDOW[c.variable] != null || c.variable === "entry" || ((c.variable === "peak" || c.variable === "high20") && c.is === "below");
  },
  // What the condition sent wrong, by its field. "peak" names two things: the line a trail falls from (variable) and
  // when a gain is read (settings.at); an agent asking for "10% off the high since we bought" can send either (F3).
  // Only a shape no number can save is named (the number has its own sentence), so a fix it names saves as written.
  misfit: (c) => {
    const sent = (k: string, v: unknown) => `\`${k}: ${JSON.stringify(v)}\``;
    const trail = `a fall from the high since we bought is ${sent("variable", "peak")} with ${sent("is", "below")}`;
    if (atPeak(c)) {
      if (c.variable === "entry" && c.is === "above" && c.settings?.close !== true) return null;
      return `${sent("settings.at", "peak")} reads our best gain since the buy, so it takes only ${sent("is", "above")} from ${sent("variable", "entry")}, not on the close; ${trail} and no \`settings.at\`.`;
    }
    if (c.variable === "peak" && c.is != null && c.is !== "below") return `From the high since we bought (${sent("variable", "peak")}) a move is only down: ${sent("is", "below")}, not ${sent("is", c.is)}.`;
    if (c.variable === "high20" && c.is === "above") return `From the 20-day high a move is only down: ${sent("is", "below")} (that % or more under it).`;
    const line = c.variable != null && (SMA_PERIOD[c.variable] != null || c.variable === "high52");
    if (line && (c.is === "above" || c.is === "below")) return `An average or the 52-week high takes only ${sent("is", "near")} (within that % of it); ${trail}.`;
    if (c.is === "near" && c.variable != null && !line) {
      const fromIt = MOVE_WINDOW[c.variable] != null || c.variable === "entry";
      return fromIt
        ? `${sent("is", "near")} is within an average or the 52-week high; from ${sent("variable", c.variable)} a move is ${sent("is", "above")} or ${sent("is", "below")}.`
        : `${sent("is", "near")} is within an average (sma20, sma50, sma150, sma200) or the 52-week high (high52).`;
    }
    return null;
  },
  takes: 'is near (within) value % of an average or high52; below or above by value % from a recent close or entry; below from peak (the high since we bought: a trail) or high20 (that % or more under the 20-day high). settings.close, settings.at.',
  shape: "A % move is within an average or the 52-week high, up or down from a recent close or what we paid, or down from the high since we bought or the 20-day high; any of them can wait for the close. Read at the high since we bought, it is only a gain up from what we paid: our best gain since the buy.",
};

/** "it has been up 10% from what we paid": the value half without the "at the high since we bought" setting, which the tense says. */
function bestGainWords(words: string): string {
  return `it has been up ${words.split(" · ")[0]}`;
}

/** A % move read at the high since we bought, not today's price: our best gain since the buy. */
function atPeak(c: { settings?: Record<string, unknown> }): boolean {
  return c.settings?.at === "peak";
}
