/**
 * Schedule: every N days, and N days from a date. docs/plans/TRIGGER_TYPES.md §3.3.
 *
 * Days after the buy are trading sessions, the unit every playbook thinks in
 * ("20 sessions to work"): a holiday week doesn't shift the look (gap g-session-counts).
 * The review clock and the event date count calendar days.
 */


import type { MeasureDef } from "../measure";
import type { Condition } from "../types";
import { DATE_VARIABLES, variableDef } from "../variables";

/** A window's near end: "70 to 21 days before the event date" shuts 21 days before it. Absent: it runs to the day. */
export function untilOf(c: Condition): number | null {
  const u = c.settings?.until;
  // Read only on a window before the event: anywhere else it means nothing, and the form (which doesn't show it) can't strand it.
  return typeof u === "number" && c.is === "before" && c.variable === "event" ? u : null;
}

/** A window after the buy's far end: "the first 3 trading days after the buy" shuts after session 3. Absent: it runs for the whole holding. */
export function afterBuyUntilOf(c: Condition): number | null {
  const u = c.settings?.until;
  return typeof u === "number" && c.is === "after" && c.variable === "buy" ? u : null;
}

const count = (n: number, buy: boolean) => `${n} ${buy ? "trading " : ""}${n === 1 ? "day" : "days"}`;

export const repeat: MeasureDef = {
  id: "repeat",
  type: "schedule",
  label: "Repeat",
  word: "Every",
  value: { suffix: "days", placeholder: "30", range: { what: "A repeat", unit: " days", integer: true, min: 1, max: 365 } },
  actions: ["REVIEW"],
  timed: true,
  clock: true,
  fresh: () => ({ watch: "repeat" }),
  fits: (c) => c.value != null,
  shape: "A repeat takes a number of days.",
  // Counted from the last review.
};

export const fromDate: MeasureDef = {
  id: "from_date",
  type: "schedule",
  label: "From a date",
  buttons: [
    { is: "after", label: "After", means: "that many days have passed since the date in variable (since the buy: trading days, the day of the buy being 0); with until after the buy, and no more than until trading days" },
    { is: "before", label: "Before", means: "the event date is that many days away or fewer (a window before it); with until, and more than until days away" },
  ],
  value: {
    suffix: "days",
    placeholder: "60",
    range: { what: "A date count", unit: " days", integer: true, min: 1, max: 365 },
    // From the buy day itself, for a window: "the first 3 trading days after the buy" is 0 to 3.
    ranges: [{ is: "after", variables: ["buy"], range: { what: "Trading days after the buy", unit: " days", integer: true, min: 0, max: 260 } }],
  },
  variables: { mode: "from", options: DATE_VARIABLES, title: "Counted from", word: () => "from", required: "Choose what to count from." },
  settings: [
    {
      // When a window shuts. Before the event, its near end: "70 to 21 days before the event date" is true only between the two.
      // After the buy, its far end: "the first 3 trading days after the buy" (expert review 1.2-5).
      // No options: an agent or a playbook writes it, and the form carries it unchanged.
      key: "until",
      label: "When the window shuts: days before the event (70 to 21 days before), or trading days after the buy (the first 3)",
      range: { what: "A window's end", unit: " days", integer: true, min: 1, max: 364 },
      // A sale window that is open for fewer days protects less. Before the event, a later near end (more days
      // before it) shuts it earlier; after the buy, a sooner far end does, and no far end means it never shuts.
      looser: (was, now, c) => {
        if (c.variable === "buy") {
          const end = (v: unknown) => (typeof v === "number" ? v : Infinity);
          return end(now) < end(was);
        }
        const start = (v: unknown) => (typeof v === "number" ? v : 0);
        return start(now) > start(was);
      },
    },
  ],
  actions: ["TRIM", "EXIT", "STOP_WATCHING", "REVIEW"],
  timed: true,
  says: (c) => {
    const buy = c.variable === "buy";
    const n = c.value ?? 0;
    const until = untilOf(c);
    const farEnd = afterBuyUntilOf(c);
    const days =
      farEnd != null ? (n === 0 ? `the first ${count(farEnd, true)}` : `${n} to ${count(farEnd, true)}`)
      : until != null ? `${n} to ${until} days`
      : count(n, buy);
    return `${days} ${c.is ?? "after"} ${c.variable ? variableDef(c.variable).words : "a date"}`;
  },
  fresh: () => ({ watch: "from_date", is: "after", variable: "buy" }),
  // After the buy, or either side of the event date.
  fits: (c) =>
    c.value != null && (c.is === "after" || c.is === "before") && (c.variable === "event" || (c.variable === "buy" && c.is === "after")),
  shape: "A date count runs after the buy, or before or after the event date.",
  check: (c) => (c.variable === "buy" && c.is === "before" ? "The buy is already in the past. Pick After." : null),
  rule: (c) => {
    const farEnd = afterBuyUntilOf(c);
    if (farEnd != null) return c.value != null && farEnd < c.value ? `A window after the buy shuts before it opens: ${c.value} to ${farEnd} trading days after the buy.` : null;
    const until = untilOf(c);
    if (until == null) return null;
    return c.value != null && until >= c.value ? `A window's near end comes after its far end: ${c.value} to ${until} days before the event shuts before it opens.` : null;
  },
  // True from N days before the event until it (or until its near end), or in the first N trading days after the buy:
  // inside an "and", the days the others may fire in.
  window: (c) => (c.variable === "event" && c.is === "before") || afterBuyUntilOf(c) != null,
  fromTheBuy: (c) => c.variable === "buy",
  // The day after an event (an FDA decision, a vote) is that stock's news; a window opening before it, or a count from the buy, is a review (expert review 3.4-3).
  wakes: (c) => (c.variable === "event" && c.is === "after" ? "NEWS" : null),
};
