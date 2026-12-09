/**
 * How old a stock's research is: when it was written and how many days ago. A fact on the stock's row
 * (get_theses, the run's preloaded rows, wait_for_thesis_refresh), never a verdict: no threshold, no
 * "stale". The agent reads the date and decides whether what it knows is out of date for the decision at
 * hand (rules.md, "Reading a stock"); the playbook's look trigger is the only clock.
 */

export interface ResearchAge {
  /** Whole days since the research was last written. Null when none was written. */
  daysOld: number | null;
  /** ISO timestamp of the last write. Null when none was written. */
  lastWrittenAt: string | null;
}

/** The research's age from the thesis's `researchUpdatedAt`. */
export function researchAgeOf(researchUpdatedAt: Date | null | undefined): ResearchAge {
  if (!researchUpdatedAt) return { daysOld: null, lastWrittenAt: null };
  return {
    daysOld: Math.floor((Date.now() - researchUpdatedAt.getTime()) / 86_400_000),
    lastWrittenAt: researchUpdatedAt.toISOString(),
  };
}
