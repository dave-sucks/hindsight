/**
 * Variables: what the {x} button inside the value input offers. A variable
 * stands in for a typed number ("below the 200-day average" instead of
 * "below $288.29"), or is what a % or a day count is measured from.
 *
 * Each variable carries what belongs to it: its words, whether it needs a
 * position, and whether its number comes off the daily snapshot. The
 * resolver that reads a variable's number lives with the checker
 * (./read.ts); this module is the words.
 *
 * Pure and client-safe.
 */

import { FORM_NAMES, ITEM_NAMES } from "@/lib/market-data/sec-events";
import type { DateVariable, FilingVariable, PriceVariable, VariableId } from "./types";
import { capitalise } from "./words";

export interface VariableDef {
  id: VariableId;
  /** The variable menu's row. */
  label: string;
  /** The variable menu's section. */
  group: string;
  /** The chip in the input and in the popover. */
  chip: string;
  /** On the pill, when shorter than the chip ("50d avg"). */
  pill?: string;
  /** In a sentence: "below {words}". */
  words: string;
  /** Exists only once we own the stock. */
  position?: boolean;
  /** Its number comes off the daily indicator snapshot, so the check loads it. */
  snapshot?: boolean;
  /** Its number is Wall Street's, off the newest StreetConsensus row within 14 days, so the check loads it. */
  street?: boolean;
  /** Variables that are one rule at different values share a slot ("any material filing" and "a red flag"). */
  slot?: string;
}

export const PRICE_VARIABLES: readonly (VariableDef & { id: PriceVariable })[] = [
  { id: "prev_close", label: "Yesterday's close", group: "Recent closes", chip: "yesterday's close", pill: "prev close", words: "yesterday's close" },
  { id: "close_5d", label: "Close 5 days ago", group: "Recent closes", chip: "5 days ago", pill: "5d ago", words: "the close 5 days ago", snapshot: true },
  { id: "close_20d", label: "Close 20 days ago", group: "Recent closes", chip: "20 days ago", pill: "20d ago", words: "the close 20 days ago", snapshot: true },
  { id: "entry", label: "What we paid", group: "Our position", chip: "what we paid", pill: "entry", words: "what we paid", position: true },
  { id: "peak", label: "High since we bought", group: "Our position", chip: "the high", pill: "high", words: "the high since we bought", position: true },
  { id: "sma20", label: "20-day average", group: "Averages", chip: "20-day average", pill: "20d avg", words: "the 20-day average", snapshot: true },
  { id: "sma50", label: "50-day average", group: "Averages", chip: "50-day average", pill: "50d avg", words: "the 50-day average", snapshot: true },
  { id: "sma150", label: "150-day average", group: "Averages", chip: "150-day average", pill: "150d avg", words: "the 150-day average", snapshot: true },
  { id: "sma200", label: "200-day average", group: "Averages", chip: "200-day average", pill: "200d avg", words: "the 200-day average", snapshot: true },
  { id: "high20", label: "20-day high", group: "Highs and lows", chip: "20-day high", pill: "20d high", words: "the 20-day high", snapshot: true },
  { id: "low20", label: "20-day low", group: "Highs and lows", chip: "20-day low", pill: "20d low", words: "the 20-day low", snapshot: true },
  { id: "high52", label: "52-week high", group: "Highs and lows", chip: "52-week high", pill: "52w high", words: "the 52-week high", snapshot: true },
  { id: "low52", label: "52-week low", group: "Highs and lows", chip: "52-week low", pill: "52w low", words: "the 52-week low", snapshot: true },
  // Wall Street's 12-month targets: a line a rule can watch, never a level of ours (2026-11-04).
  { id: "street_avg", label: "Street average target", group: "Wall Street", chip: "Street average", pill: "Street avg", words: "the Street's average target", street: true },
  { id: "street_high", label: "Street high target", group: "Wall Street", chip: "Street high", words: "the Street's high target", street: true },
  { id: "street_low", label: "Street low target", group: "Wall Street", chip: "Street low", words: "the Street's low target", street: true },
];

export const DATE_VARIABLES: readonly (VariableDef & { id: DateVariable })[] = [
  { id: "buy", label: "The buy", group: "Dates", chip: "the buy", pill: "buy", words: "the buy" },
  { id: "event", label: "The event date", group: "Dates", chip: "the event date", pill: "event", words: "the event date" },
];

/** Any filing of a tier, then every 8-K item and watched form the evaluator knows (lib/market-data/sec-events). */
export const FILING_VARIABLES: readonly (VariableDef & { id: FilingVariable })[] = [
  { id: "tier:MATERIAL", label: "Anything material", group: "Any filing", chip: "anything material", pill: "material", words: "something material with the SEC", slot: "tier" },
  { id: "tier:RED", label: "A red flag", group: "Any filing", chip: "a red flag", pill: "red flag", words: "a red-flag filing with the SEC", slot: "tier" },
  ...Object.entries(ITEM_NAMES)
    // Exhibits and the earnings release are not events a review waits on.
    .filter(([code]) => code !== "9.01" && code !== "2.02")
    .map(([code, name]) => ({
      id: `item:${code}` as FilingVariable,
      label: `${capitalise(name)} (8-K ${code})`,
      group: "8-K events",
      chip: `8-K ${code}`,
      words: `an 8-K ${code} (${name})`,
    })),
  ...Object.entries(FORM_NAMES).map(([form, name]) => ({
    id: `form:${form}` as FilingVariable,
    label: `${capitalise(name)} (${form})`,
    group: "Forms",
    chip: form,
    words: `a ${form} (${name})`,
  })),
];

const ALL: ReadonlyMap<string, VariableDef> = new Map(
  [...PRICE_VARIABLES, ...DATE_VARIABLES, ...FILING_VARIABLES].map((v) => [v.id, v]),
);

/** The definition for an id, or a plain fallback for one no list knows (an old form name). */
export function variableDef(id: VariableId): VariableDef {
  const known = ALL.get(id);
  if (known) return known;
  const code = id.includes(":") ? id.slice(id.indexOf(":") + 1) : id;
  return { id, label: code, group: "Other", chip: code, words: code };
}
