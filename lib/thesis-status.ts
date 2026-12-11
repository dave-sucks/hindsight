/**
 * Shared display config for Thesis.status — one source of truth for the
 * pill that appears on read-theses rows, the carousel mini-card, the
 * thesis card header, and the sheet header. All four surfaces render
 * the same neutral Badge with a status-colored dot.
 *
 * Mirrors lib/trade-status.ts.
 */

// P1-24 clean model. The legacy values (ACTIVE / CLOSED / INVALIDATED /
// ARCHIVED / SUPERSEDED) were removed in the contract PR — nothing reads or
// writes them anymore; the DB enum drops them in the paired schema migration.
export type ThesisStatus =
  | "WATCHING"
  | "PROMOTED"
  | "HOLDING"
  | "PASSED"
  | "RETIRED";

/** The statuses of a stock we hold or watch. */
export const LIVE_STATUSES = ["HOLDING", "WATCHING", "PROMOTED"] as const;
/** The statuses of a stock passed on or dropped. */
export const ENDED_STATUSES = ["PASSED", "RETIRED"] as const;
/** Every status a thesis can have. */
export const THESIS_STATUSES = [...LIVE_STATUSES, ...ENDED_STATUSES] as const;

export interface ThesisStatusDisplay {
  label: string;
  /** Tailwind class for the colored dot. */
  dotClass: string;
  /** Tooltip text shown on hover. */
  tooltip: string;
}

/**
 * Safe accessor — returns a neutral "Unknown" display when the input isn't a
 * known ThesisStatus. Use this everywhere instead of direct
 * `THESIS_STATUS_DISPLAY[x]` indexing. Direct indexing was the source of a
 * production crash ("Cannot read properties of undefined (reading
 * 'dotClass')") that took down every run-detail page when a card was
 * rendered with a missing or unexpected status string. The runtime type
 * is `string | null | undefined`; TypeScript's index-into-Record is too
 * permissive to catch it.
 *
 * P1-24: the fallback used to return the ACTIVE display. ACTIVE no longer
 * exists, and silently labeling an unknown status "Active" (blue pulse =
 * holding) was a lie. A genuinely-unknown status now renders a neutral gray
 * "Unknown" pill instead.
 */
export function getThesisStatusDisplay(
  status: string | null | undefined,
  retiredReason?: string | null,
): ThesisStatusDisplay {
  if (status === "RETIRED" && retiredReason && retiredReason in RETIRED_LABEL) {
    return { ...THESIS_STATUS_DISPLAY.RETIRED, label: RETIRED_LABEL[retiredReason] };
  }
  if (status && status in THESIS_STATUS_DISPLAY) {
    return THESIS_STATUS_DISPLAY[status as ThesisStatus];
  }
  return UNKNOWN_THESIS_STATUS_DISPLAY;
}

/**
 * A retired thesis says how it ended, in the one word every screen uses for it (expert review 5.10-1): sold,
 * stopped watching, or replaced by a newer thesis on a new premise. A pass on a watch ends it as stopped
 * watching; the old stored INVALIDATED was relabeled Dec 8 (prisma/manual-sql/2026-12-08-retired-invalidated.sql).
 */
export const RETIRED_LABEL: Readonly<Record<string, string>> = {
  SOLD: "Sold",
  DROPPED: "Stopped watching",
  REPLACED: "Replaced",
};

const UNKNOWN_THESIS_STATUS_DISPLAY: ThesisStatusDisplay = {
  label: "Unknown",
  dotClass: "bg-muted-foreground/40",
  tooltip: "Unrecognized status",
};

export const THESIS_STATUS_DISPLAY: Record<ThesisStatus, ThesisStatusDisplay> = {
  WATCHING: {
    label: "Watching",
    // Gray = passive monitoring. Distinct from blue (live) and from the
    // terminal grays used by Closed/Superseded — slightly brighter to
    // signal "still being watched, not archived."
    dotClass: "bg-muted-foreground",
    tooltip: "On the watchlist — promotion triggers govern entry",
  },
  PROMOTED: {
    label: "Promoted",
    // Amber pulse = action required this run. The conviction-pause state
    // after PAPER→LIVE promotion: thesis was held, position force-closed,
    // next live run must place_trade (re-enter) or downgrade to WATCHING.
    // Label is the literal enum name; the prior "Awaiting live entry" read
    // as passive informational copy and the daily-run agent skipped these
    // rows on the 2026-05-26 first-live morning run.
    dotClass: "bg-amber-500 animate-pulse",
    tooltip:
      "Held in paper, just promoted to live — next run must re-enter or downgrade to watching",
  },
  HOLDING: {
    label: "Holding",
    // Unlike the old ACTIVE, HOLDING never lies: it means an open position
    // backs this thesis (execution-owned). The foreground pulsing = live holding.
    dotClass: "bg-foreground animate-pulse",
    tooltip: "Holding an open position",
  },
  PASSED: {
    label: "Passed",
    dotClass: "bg-muted-foreground/40",
    tooltip: "Researched and declined — institutional memory",
  },
  RETIRED: {
    label: "Retired",
    dotClass: "bg-muted-foreground/60",
    tooltip: "No longer tracked: sold, stopped watching, or replaced",
  },
};

/**
 * The thesis a stock's page shows, from its theses newest first: the live one (holding, watching,
 * promoted), else the newest, read as history with its status (Passed, Stopped watching, Sold). Null only
 * for a stock never researched. P on 2026-11-19 had a full PASS and the page showed "No research yet".
 */
export function thesisToShow<T extends { status: string }>(newestFirst: T[]): T | null {
  return newestFirst.find((t) => t.status === "HOLDING" || t.status === "WATCHING" || t.status === "PROMOTED") ?? newestFirst[0] ?? null;
}
