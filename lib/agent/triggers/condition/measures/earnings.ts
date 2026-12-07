/** Earnings: before or after the report date. docs/plans/TRIGGER_TYPES.md §3.3. */


import type { MeasureDef } from "../measure";

const days = (n: number, trading = false) => `${n} ${trading ? "trading " : ""}${n === 1 ? "day" : "days"}`;

export const report: MeasureDef = {
  id: "report",
  reads: ["earnings"],
  type: "earnings",
  label: "Report date",
  buttons: [
    { is: "before", label: "Before earnings", means: "the next report is that many days away or fewer (a heads-up)" },
    {
      is: "after",
      label: "After earnings",
      means:
        "the last report's first trading day was that many trading days ago or fewer (0: that day itself: the report day for a report before the open, the next session for one after the close)",
    },
  ],
  // The calendar looks 14 days ahead; after a report, 5 sessions from the first one that traded it.
  value: {
    suffix: "days",
    placeholder: "3",
    range: { what: "Days around earnings", unit: " days", integer: true, min: 0, max: 14 },
    ranges: [
      { is: "before", range: { what: "Before earnings", unit: " days", integer: true, min: 1, max: 14, why: "The calendar looks 14 days ahead; for the day that trades the report, use after, from day 0." } },
      { is: "after", range: { what: "After earnings", unit: " days", integer: true, min: 0, max: 5, why: "The calendar looks back 5 trading days from the first one that traded the report." } },
    ],
  },
  actions: ["REVIEW"],
  says: (c) => {
    const n = c.value ?? 0;
    if (c.is === "after") return n === 0 ? "on the report's first trading day" : `within ${days(n, true)} after the report's first trading day`;
    return `within ${days(n)} before earnings`;
  },
  why: (c) => {
    const n = c.value ?? 0;
    if (c.is === "after") return n === 0 ? "trading its report today" : `traded its report in the last ${days(n, true)}`;
    return `earnings within ${days(n)}`;
  },
  wakes: (c) => (c.is === "before" ? "REPORT_AHEAD" : "REPORT"),
  fresh: () => ({ watch: "report", is: "before" }),
  fits: (c) => c.value != null && (c.is === "before" || c.is === "after"),
  takes: "is before: the next report is value days away or fewer (1 to 14); after: its first trading day was value trading days ago or fewer (0 to 5; 0 is that day).",
  shape: "Earnings is before or after the report, a number of days.",
};
