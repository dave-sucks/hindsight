/**
 * What a refresh did to the stock's KPIs (expert review gap g-kpi-dropped).
 * A KPI is what must stay true for the trade to work. On a refresh the
 * Writer keeps each old line, strikes it with a reason, or adds a new one.
 * The save compares the old list with the new one: a line struck with a
 * reason becomes one Activity line; a line that left with no reason is named
 * in the save's reply, so the Writer can keep it or strike it. Nothing here
 * refuses a save or touches a trade.
 *
 * Why: the classic way a broken thesis hides is a KPI the report missed that
 * quietly leaves the list, the reasons rewritten instead of the stock sold.
 *
 * A KPI is matched by its name, the text before its first colon (the key
 * kpis_struck takes): each line carries its latest reading, so after a report
 * every line's text changes. A line with the same name and a new reading is
 * the same KPI, updated: kept, with no hand-back and no Activity line
 * (Hindsight Issues ER-137: on Dec 9, 8 of the 11 lines named in 6 of 9
 * Writer runs were the same KPI with its new reading). A line with no colon
 * is its own name. Pure.
 */

/** A KPI the Writer struck, with its reason. */
export interface StruckKpi {
  kpi: string;
  reason: string;
}

export interface KpiChanges {
  /** Old lines struck with a reason, in the old list's order, each in its old wording. */
  struck: StruckKpi[];
  /** Old lines missing from the new list with no reason given. */
  unexplained: string[];
}

/** One line, compared loosely: case, spacing and a closing period don't make a different KPI. */
const key = (s: string) => s.toLowerCase().replace(/\s+/g, " ").replace(/[.\s]+$/, "").trim();

/** A KPI's name: the text before its first colon, compared as `key` compares; a line with no colon is its own name. */
export const kpiName = (s: string) => key(s.includes(":") ? s.slice(0, s.indexOf(":")) : s);

/** A struck line names an old one when either holds the other, or both have one name: the Writer may quote only its name ("Net new ARR"). */
const names = (struck: string, old: string) => {
  const a = key(struck);
  const b = key(old);
  return a.length > 0 && (a === b || b.includes(a) || a.includes(b) || kpiName(struck) === kpiName(old));
};

/** The old list against the new one and the lines struck. Empty when there was no old list. */
export function kpiChanges(old: unknown, next: readonly string[], struck: readonly StruckKpi[] | undefined): KpiChanges {
  const before = Array.isArray(old) ? old.filter((x): x is string => typeof x === "string" && x.trim().length > 0) : [];
  const kept = new Set(next.map(key));
  const named = new Set(next.map(kpiName).filter((n) => n.length > 0));
  const reasons = (struck ?? []).filter((s) => s.kpi?.trim() && s.reason?.trim());
  const out: KpiChanges = { struck: [], unexplained: [] };
  for (const line of before) {
    // The same line, or the same KPI with its reading updated.
    if (kept.has(key(line)) || named.has(kpiName(line))) continue;
    const why = reasons.find((s) => names(s.kpi, line));
    if (why) out.struck.push({ kpi: line, reason: why.reason.trim() });
    else out.unexplained.push(line);
  }
  return out;
}

/** The save's words for the lines that left with no reason. Null when there are none. */
export function unexplainedKpiText(unexplained: readonly string[]): string | null {
  if (!unexplained.length) return null;
  return (
    `${unexplained.length === 1 ? "A KPI" : `${unexplained.length} KPIs`} from the last thesis ${unexplained.length === 1 ? "is" : "are"} not in the new list, with no reason: ` +
    unexplained.map((k) => `"${k}"`).join("; ") +
    ". Keep each in kpis, or strike it in kpis_struck with the reason: it missed, it is no longer what the case rests on, or its reading changed."
  );
}
