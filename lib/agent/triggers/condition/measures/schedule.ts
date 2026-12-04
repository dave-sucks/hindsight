/** Schedule: every N days, and N days from a date. docs/plans/TRIGGER_TYPES.md §3.3. */


import type { MeasureDef } from "../measure";
import type { Condition } from "../types";
import { DATE_VARIABLES, variableDef } from "../variables";

/** A window's near end: "70 to 21 days before the event date" shuts 21 days before it. Absent: it runs to the day. */
export function untilOf(c: Condition): number | null {
  const u = c.settings?.until;
  // Read only on a window before the event: anywhere else it means nothing, and the form (which doesn't show it) can't strand it.
  return typeof u === "number" && c.is === "before" && c.variable === "event" ? u : null;
}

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
    { is: "after", label: "After", means: "that many days have passed since the date in variable" },
    { is: "before", label: "Before", means: "the event date is that many days away or fewer (a window before it); with until, and more than until days away" },
  ],
  value: { suffix: "days", placeholder: "60", range: { what: "A date count", unit: " days", integer: true, min: 1, max: 365 } },
  variables: { mode: "from", options: DATE_VARIABLES, title: "Counted from", word: () => "from", required: "Choose what to count from." },
  settings: [
    {
      // The near end of a window before the event: "70 to 21 days before the event date" is true only between the two.
      // No options: an agent or a playbook writes it, and the form carries it unchanged.
      key: "until",
      label: "The near end, in days before the event: the window shuts then (70 to 21 days before)",
      range: { what: "A window's near end", unit: " days", integer: true, min: 1, max: 364 },
      // A sale window that shuts earlier can miss the day it was for.
      looser: true,
    },
  ],
  actions: ["TRIM", "EXIT", "STOP_WATCHING", "REVIEW"],
  timed: true,
  says: (c) => {
    const until = untilOf(c);
    const days = until != null ? `${c.value ?? 0} to ${until} days` : `${c.value ?? 0} ${c.value === 1 ? "day" : "days"}`;
    return `${days} ${c.is ?? "after"} ${c.variable ? variableDef(c.variable).words : "a date"}`;
  },
  fresh: () => ({ watch: "from_date", is: "after", variable: "buy" }),
  // After the buy, or either side of the event date.
  fits: (c) =>
    c.value != null && (c.is === "after" || c.is === "before") && (c.variable === "event" || (c.variable === "buy" && c.is === "after")),
  shape: "A date count runs after the buy, or before or after the event date.",
  check: (c) => (c.variable === "buy" && c.is === "before" ? "The buy is already in the past. Pick After." : null),
  rule: (c) => {
    const until = untilOf(c);
    if (until == null) return null;
    return c.value != null && until >= c.value ? `A window's near end comes after its far end: ${c.value} to ${until} days before the event shuts before it opens.` : null;
  },
  // True from N days before the event until it (or until its near end): inside an "and", the days a buy may fire in.
  window: (c) => c.variable === "event" && c.is === "before",
  fromTheBuy: (c) => c.variable === "buy",
  // The day after an event (an FDA decision, a vote) is that stock's news; a window opening before it, or a count from the buy, is a review (expert review 3.4-3).
  wakes: (c) => (c.variable === "event" && c.is === "after" ? "NEWS" : null),
};
