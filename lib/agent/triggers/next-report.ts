/**
 * A Review "after the next report" (the Writer's review_after_next_report, watch_stock's) written while the stock's
 * last report still counts: that report is the one the agent just read, so the Review remembers it as fired for
 * (`firedReports`) and waits for the next one. Without it the Review held at the save and fired on the next check, for
 * the report the Writer had just read (ORCL, Dec 15). Server-only: it reads the report reader.
 */
import { conditionsOf, shapeOf } from "./condition";
import { withinDaysAfterReport } from "./condition/read";
import { rememberReport, type EarningsReport } from "./earnings";
import type { Trigger } from "./types";

/** The trigger with `last` remembered when one of its after-report conditions holds for it now; the trigger itself otherwise. Pure. */
export function waitsForTheNextReport<T extends Pick<Trigger, "predicate" | "firedReports">>(
  t: T,
  last: Pick<EarningsReport, "reportDate" | "hour" | "epsActual"> | null | undefined,
  now: Date,
): T {
  if (!last || last.epsActual == null || t.firedReports?.includes(last.reportDate)) return t;
  const w = shapeOf(t.predicate);
  const counts = w != null && conditionsOf(w).some((c) => c.watch === "report" && c.is === "after" && c.value != null && withinDaysAfterReport(last, c.value, now));
  return counts ? { ...t, firedReports: rememberReport(t.firedReports, last.reportDate) } : t;
}
