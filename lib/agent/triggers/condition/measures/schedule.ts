/**
 * Schedule: every N days, N days from a date, and a named day. docs/plans/TRIGGER_TYPES.md §3.3.
 *
 * Days after the buy are trading sessions, the unit every playbook thinks in
 * ("20 sessions to work"): a holiday week doesn't shift the review (gap g-session-counts).
 * The review clock and the event date count calendar days.
 *
 * A named day ("Review on Dec 7, 2026": an investor day, a conference) is true
 * from that day on, in New York, so like every trigger it fires once
 * (g-look-on-a-day: LLY, Dec 1, shortened its review clock to 7 days to land
 * near its Dec 7 R&D day, and the clock then fired every week).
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

const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

/** A day as a named day stores it: YYYY-MM-DD, a real date. */
export function isDay(v: unknown): v is string {
  return typeof v === "string" && DAY_FORMAT.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;
}

/** A named day's date, or null when the condition isn't one. */
export function namedDayOf(c: Condition): string | null {
  const d = c.settings?.date;
  return c.is === "on" && isDay(d) ? d : null;
}

/** "Dec 7, 2026". */
export function dayWords(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
}

/** How far ahead a named day may be: a review past two years out is a guess, not a date. */
export const NAMED_DAY_MAX_YEARS = 2;

/** True when the day is no more than two years from now. */
export function withinTwoYears(day: string, now: Date = new Date()): boolean {
  const cap = new Date(now.getTime());
  cap.setUTCFullYear(cap.getUTCFullYear() + NAMED_DAY_MAX_YEARS);
  return day <= cap.toISOString().slice(0, 10);
}

const count = (n: number, buy: boolean) => `${n} ${buy ? "trading " : ""}${n === 1 ? "day" : "days"}`;

export const repeat: MeasureDef = {
  id: "repeat",
  type: "schedule",
  label: "Repeat",
  word: "Every",
  value: { suffix: "days", placeholder: "30", range: { what: "A repeat", unit: " days", integer: true, min: 1, max: 365 } },
  timed: true,
  clock: true,
  fresh: () => ({ watch: "repeat" }),
  fits: (c) => c.value != null,
  takes: "value: that many calendar days since the stock's last review.",
  shape: "A repeat takes a number of days.",
  // Counted from the stock's last review (`lastReviewedAt`), whatever the trigger's action; its sentence comes from describe.ts ("Sell every 30 days").
};

export const fromDate: MeasureDef = {
  id: "from_date",
  type: "schedule",
  label: "From a date",
  buttons: [
    { is: "after", label: "After", means: "that many days have passed since the date in variable (from the buy: trading days, the buy's day being 0); with until after the buy, and no more than until trading days" },
    { is: "before", label: "Before", means: "the event date is that many days away or fewer; with until, and more than until days away" },
    { is: "on", label: "On", means: "the day in settings.date has come (New York), with no value and no variable; for an investor day or a conference, name the day after it" },
  ],
  value: {
    suffix: "days",
    placeholder: "60",
    range: { what: "A date count", unit: " days", integer: true, min: 1, max: 365 },
    // From the buy day itself, for a window: "the first 3 trading days after the buy" is 0 to 3.
    ranges: [{ is: "after", variables: ["buy"], range: { what: "Trading days after the buy", unit: " days", integer: true, min: 0, max: 260 } }],
    // A named day has no number: its day is the date setting.
    noneFor: ["on"],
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
    {
      // A named day: "On" Dec 7, 2026. The form's date input writes it.
      key: "date",
      label: "The day, YYYY-MM-DD (On only)",
      date: true,
      // Two days are two reviews: "Review on Jan 15" next to a spent "Review on Dec 7" is a second trigger, never an edit of the first.
      identity: true,
      words: (v) => (isDay(v) ? dayWords(v) : String(v)),
      // A sale on a later day protects less.
      looser: (was, now) => isDay(was) && isDay(now) && now > was,
    },
  ],
  timed: true,
  // A window says both its ends on the pill: "after · 30–60 days from buy".
  pillSays: (c) => {
    const until = untilOf(c) ?? afterBuyUntilOf(c);
    if (until == null || namedDayOf(c)) return null;
    const n = c.value ?? 0;
    const from = c.variable ? (variableDef(c.variable).pill ?? variableDef(c.variable).chip) : "a date";
    return { label: c.is ?? "after", value: `${Math.min(n, until)}–${Math.max(n, until)} days from ${from}` };
  },
  says: (c) => {
    const day = namedDayOf(c);
    if (day) return `on ${dayWords(day)}`;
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
  // After the buy, either side of the event date, or on a named day.
  // A date goes only with On, and On takes no number, no variable and no until; its day is within two years.
  fits: (c) =>
    c.is === "on"
      ? namedDayOf(c) != null && c.value == null && c.variable == null && c.settings?.until == null && withinTwoYears(namedDayOf(c)!)
      : c.settings?.date == null && c.value != null && (c.is === "after" || c.is === "before") && (c.variable === "event" || (c.variable === "buy" && c.is === "after")),
  takes: 'is after: value days since variable "buy" (trading days, its day 0) or "event"; before: value days or fewer to the event; settings.until shuts the window. on: the day in settings.date (YYYY-MM-DD), nothing more.',
  shape:
    "A date count runs after the buy, or before or after the event date, with no date; or on a named day within two years: { is: \"on\", settings: { date: \"YYYY-MM-DD\" } }, with no value, no variable and no until.",
  check: (c) => {
    if (c.variable === "buy" && c.is === "before") return "The buy is already in the past. Pick After.";
    if (c.is !== "on" && c.settings?.date != null) return "A day goes only with On.";
    if (c.is === "on" && c.settings?.until != null) return "On fires once, on its day: it takes no window.";
    const day = namedDayOf(c);
    if (day && !withinTwoYears(day)) return "Pick a day within two years.";
    return null;
  },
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
  // A named day is a day something happens on (an investor day, a conference): the same review as the day after an event.
  wakes: (c) => ((c.variable === "event" && c.is === "after") || namedDayOf(c) != null ? "NEWS" : null),
};
