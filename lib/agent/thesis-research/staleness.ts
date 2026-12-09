/**
 * staleness.ts — single source of truth for "is this thesis's deep
 * research old enough to warrant a refresh before the next decision?"
 *
 * Used by:
 *   - lib/agent/tools/get-theses.ts — annotates every returned thesis
 *     with `researchAge` so the agent can see freshness at a glance.
 *   - lib/agent/run-input.ts — pre-loads `researchAge` into the
 *     per-thesis context block so the daily-run prompt has it without
 *     a get_theses round-trip.
 *   - lib/inngest/functions/tactical-run.ts — same, single-thesis.
 *   - lib/agent/tools/wait-for-thesis-refresh.ts — annotates the
 *     refreshed-thesis excerpt the agent reads after a refresh lands.
 *
 * Not used by place_trade. The Layer-1 staleness gate that lived at
 * place_trade was removed per docs/plans/REVIEW_REFRESH_CADENCE.md
 * (P1-1) — research-age decisions belong to the REVIEW flow, not the
 * TRADE flow, and the playbook's REVIEW cadence is the durable
 * mechanism that keeps research current. Staleness is now advisory
 * input to the agent's reasoning, not a tool-level veto.
 *
 * The threshold is the playbook's: each playbook in
 * `lib/agent/knowledge/setups.ts` says how old its research may get
 * (`researchAgeDays`), and a stock with no playbook uses
 * `NO_PLAYBOOK_RESEARCH_AGE_DAYS`. A stock we don't own is capped at
 * `WATCHLIST_STALE_DAYS_CAP` on top.
 */

import { getSetup, NO_PLAYBOOK_RESEARCH_AGE_DAYS, researchAgeDays } from "@/lib/agent/knowledge/setups";

/**
 * Hard cap on research age for a stock we do NOT own yet.
 *
 * The playbooks' numbers answer "how fast does this KIND of thesis
 * decay?" — a multi-year compounder genuinely can run a quarter between
 * deep refreshes once you hold it, because the thing you're re-checking is
 * a long arc.
 *
 * A watchlist name asks a different question: "should I buy this today?"
 * That decision is made against today's tape, and it should never rest on
 * research from three months ago. Before this cap, every Compounder watch
 * was unflaggable for 90 days — GD, GEV and VST sat at 80 days and ETN at
 * 77, all reported FRESH, all reviewed and waved through on 2026-08-28,
 * with GEV's buy level sitting AT the money on 11-week-old reasoning.
 *
 * 35 days ≈ one earnings cycle: long enough that a quiet name isn't
 * re-researched every week, short enough that no buy decision is made on
 * work from the previous quarter.
 */
export const WATCHLIST_STALE_DAYS_CAP = 35;

/**
 * Three-bucket freshness classification.
 *
 *   missing — `researchUpdatedAt` is null. The thesis exists but never
 *             went through the V2 thesis-writer pipeline. Common on
 *             legacy seeds (user-added watchlist items, pre-V2
 *             discovery mints).
 *   stale   — research exists but is older than its playbook's threshold.
 *   fresh   — research exists and is within its playbook's threshold.
 */
export type Freshness = "missing" | "stale" | "fresh";

export interface ResearchAge {
  /** Whole days since the research was last written. Null when missing. */
  daysOld: number | null;
  /** Bucket for prompt rendering. */
  freshness: Freshness;
  /** ISO timestamp of the last write. Null when missing. */
  lastWrittenAt: string | null;
  /**
   * Threshold (in days) used to bucket this row. Surfaced so prompts
   * can render "stale: 32d > 30d threshold" without re-deriving it.
   * Null when missing (no threshold applied — research absent entirely).
   */
  thresholdDays: number | null;
}

/**
 * Classify the age of a thesis's deep research from its
 * `researchUpdatedAt` column. Pure function; safe to call in any layer.
 *
 * Pass the thesis's playbook (`setupId`): its watch clock trigger (`researchAgeDays`, setups.ts) is the
 * threshold. No playbook (or one that no longer exists) uses
 * `NO_PLAYBOOK_RESEARCH_AGE_DAYS`.
 *
 * Examples:
 *   classifyResearchAge(null)
 *     → { daysOld: null, freshness: "missing", lastWrittenAt: null, thresholdDays: null }
 *   classifyResearchAge(<3 days ago>, "PRE_CATALYST")
 *     → { daysOld: 3, freshness: "fresh", ..., thresholdDays: 7 }
 *   classifyResearchAge(<60 days ago>, "COMPOUNDER_ACCUMULATION", "HOLDING")
 *     → { daysOld: 60, freshness: "fresh", ..., thresholdDays: 90 }
 */
export function classifyResearchAge(
  researchUpdatedAt: Date | null | undefined,
  setupId?: string | null,
  /**
   * Thesis status. Anything other than HOLDING is a name we don't own, so
   * the watchlist cap applies on top of the playbook's threshold. OMITTED =
   * the playbook's threshold only (for callers that can't see status).
   */
  status?: string | null,
): ResearchAge {
  if (!researchUpdatedAt) {
    return {
      daysOld: null,
      freshness: "missing",
      lastWrittenAt: null,
      thresholdDays: null,
    };
  }
  const daysOld = Math.floor(
    (Date.now() - researchUpdatedAt.getTime()) / 86_400_000,
  );
  const playbook = setupId ? getSetup(setupId) : undefined;
  const base = playbook ? researchAgeDays(playbook) : NO_PLAYBOOK_RESEARCH_AGE_DAYS;
  // Held names decay on their playbook's clock; anything we don't own yet is
  // additionally capped, because its next decision is "buy this today?".
  const threshold =
    status != null && status !== "HOLDING"
      ? Math.min(base, WATCHLIST_STALE_DAYS_CAP)
      : base;
  const freshness: Freshness = daysOld > threshold ? "stale" : "fresh";
  return {
    daysOld,
    freshness,
    lastWrittenAt: researchUpdatedAt.toISOString(),
    thresholdDays: threshold,
  };
}

/**
 * Short label for prompt rendering. Compact form the agent can grep on.
 * Examples: "fresh (3d / 7d)", "stale (32d / 30d)", "missing".
 */
export function formatResearchAge(age: ResearchAge): string {
  if (age.freshness === "missing") return "missing";
  const threshold = age.thresholdDays;
  return threshold != null
    ? `${age.freshness} (${age.daysOld}d / ${threshold}d)`
    : `${age.freshness} (${age.daysOld}d)`;
}
