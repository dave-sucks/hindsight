"use server";

import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { getAccountId } from "@/lib/auth/account";
import { mintWatch } from "@/lib/thesis/mint-watch";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { editorOrWhy } from "@/lib/auth/editor";
import {
  WatchKept,
  YOU_REMOVED_THE_WATCH,
  cancelWorkingBuys,
  endTheWatchsBuys,
} from "@/lib/proposals/watch-ends";
import { reviewCadenceTrigger } from "@/lib/agent/triggers/defaults";
import { startWriterRun } from "@/lib/agent/thesis-writer-dispatch";
import { HELD_OR_WATCHED } from "@/lib/agent/watchlist-symbols";
import { opinionSummary } from "@/lib/agent/thesis-narrative";

// Watchlist collapse — Thesis is the single store. AnalystWatchlistItem is
// gone. The "watchlist" is now the query:
//   Thesis WHERE researchRun.agentConfigId = X AND status = 'WATCHING'
// Includes null-direction seeds (awaiting first research), LONG WATCHING
// (entry pending), SHORT WATCHING (entry pending). See
// docs/WATCHLIST_COLLAPSE_PLAN.md.

// ── Auth helper ──────────────────────────────────────────────────────────────

async function getCurrentUserId(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

// ── Types ────────────────────────────────────────────────────────────────────

/**
 * What the analyst page renders for each watchlist row. Sourced from a
 * `status='WATCHING'` Thesis. `direction` is `LONG|SHORT|null` (null = an
 * unresearched seed); PASS
 * theses never appear here (they're PASSED/ARCHIVED, off the watchlist).
 *
 * `id` is now the underlying Thesis id (was AnalystWatchlistItem.id pre-collapse).
 */
export interface WatchlistItemView {
  id: string;
  symbol: string;
  /** The underlying Thesis row id — used to open ThesisSheet on row click. Absent on optimistic temp rows. */
  thesisId?: string;
  reason: string;
  notes: string | null;
  addedBy: string;
  priority: string;
  status: string;
  thesisDirection: string | null;
  catalyst: string | null;
  lastReviewedAt: Date | null;
  createdAt: Date;
  thesisCount: number;
  latestThesis: {
    direction: string | null;
    createdAt: Date;
  } | null;
}

// ── Stock page: analyst watchlist status ─────────────────────────────────────

export interface AnalystWatchlistStatus {
  id: string;
  name: string;
  isWatched: boolean;
}

/** Get all analysts for the current user with whether each is watching this symbol. */
export async function getWatchlistStatusForSymbol(
  symbol: string,
): Promise<AnalystWatchlistStatus[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];
  const accountId = await getAccountId(userId);
  if (!accountId) return [];

  const upper = symbol.toUpperCase();

  const analysts = await prisma.agentConfig.findMany({
    where: { accountId },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  if (analysts.length === 0) return [];

  // One query: every WATCHING thesis for the user's analysts on this symbol.
  const watchingTheses = await prisma.thesis.findMany({
    where: {
      ticker: upper,
      status: "WATCHING",
      researchRun: { agentConfigId: { in: analysts.map((a) => a.id) } },
    },
    select: { researchRun: { select: { agentConfigId: true } } },
  });
  const watchingByAnalyst = new Set(
    watchingTheses
      .map((t) => t.researchRun.agentConfigId)
      .filter((id): id is string => id !== null),
  );

  return analysts.map((a) => ({
    id: a.id,
    name: a.name,
    isWatched: watchingByAnalyst.has(a.id),
  }));
}

// ── Queries ──────────────────────────────────────────────────────────────────

/**
 * Get all watchlist items for an analyst. The "watchlist" is `Thesis WHERE
 * status='WATCHING'` — includes PENDING (awaiting research), LONG WATCHING,
 * and SHORT WATCHING. PASS theses live at status='ARCHIVED' and are not on
 * the watchlist.
 */
export async function getWatchlistItems(
  analystId: string,
): Promise<WatchlistItemView[]> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Not authenticated");
  const accountId = await getAccountId(userId);
  if (!accountId) throw new Error("No account");

  const theses = await prisma.thesis.findMany({
    where: {
      accountId,
      status: "WATCHING",
      researchRun: { agentConfigId: analystId },
    },
    select: {
      id: true,
      ticker: true,
      direction: true,
      outlookReason: true,
      coreBelief: true,
      sourceKind: true,
      sourceRationale: true,
      catalystDate: true,
      createdAt: true,
      lastReviewedAt: true,
    },
    orderBy: [{ direction: "asc" }, { createdAt: "desc" }],
  });

  if (theses.length === 0) return [];

  // Count of historical theses per ticker for this analyst (any status,
  // any time). Surfaces "this is the 3rd time the analyst has looked at NVDA"
  // in the UI.
  const tickers = Array.from(new Set(theses.map((t) => t.ticker)));
  const allTheses = await prisma.thesis.findMany({
    where: {
      accountId,
      ticker: { in: tickers },
      researchRun: { agentConfigId: analystId },
    },
    select: { ticker: true, direction: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });

  const histBySymbol = new Map<
    string,
    { count: number; latest: (typeof allTheses)[0] | null }
  >();
  for (const t of allTheses) {
    const existing = histBySymbol.get(t.ticker);
    if (existing) existing.count++;
    else histBySymbol.set(t.ticker, { count: 1, latest: t });
  }

  return theses.map((t) => {
    const hist = histBySymbol.get(t.ticker);
    // Map source_kind → "addedBy" display string the UI expects.
    const addedBy =
      t.sourceKind === "BUILDER_SEED"
        ? "BUILDER"
        : t.sourceKind === "USER_ADDED"
          ? "USER"
          : t.sourceKind === "EDITOR_SEED"
            ? "BUILDER"
            : "AGENT";
    return {
      id: t.id,
      thesisId: t.id,
      symbol: t.ticker,
      reason: opinionSummary(t),
      notes: null,
      addedBy,
      priority: "NORMAL",
      status: "WATCHING", // legacy contract — UI ignores
      // An unresearched seed is direction=null: the row renders "Awaiting review".
      thesisDirection: t.direction,
      catalyst: t.catalystDate ? t.catalystDate.toISOString() : null,
      lastReviewedAt: t.lastReviewedAt,
      createdAt: t.createdAt,
      thesisCount: hist?.count ?? 1,
      latestThesis: hist?.latest
        ? {
            direction: hist.latest.direction,
            createdAt: hist.latest.createdAt,
          }
        : null,
    };
  });
}

// ── Mutations ────────────────────────────────────────────────────────────────

/**
 * Add a stock to an analyst's watchlist. Mints a `Thesis(direction:null,
 * status:'WATCHING', sourceKind:'USER_ADDED')` anchored to the analyst's
 * synthetic MANUAL ResearchRun. The 7-day cadence trigger stamped below
 * surfaces it as REVIEW_DUE (counted from createdAt — never reviewed).
 *
 * Idempotent: if any ACTIVE/WATCHING thesis already exists on (analyst,
 * ticker), returns the existing view.
 */
/**
 * The triggers a manual watchlist add is born with. Attention (the review
 * clock) and levels (the wakes) are independent — see WATCHLIST_STATES §2.
 */
function buildSeedTriggers(
  reviewCadenceDays: number | null,
  wake?: { below?: number | null; above?: number | null },
): unknown[] {
  const out: unknown[] = [];
  if (reviewCadenceDays != null && reviewCadenceDays > 0) {
    out.push({
      ...reviewCadenceTrigger(reviewCadenceDays),
      source: "PRINCIPAL",
    });
  }
  if (wake?.below != null) {
    out.push({
      id: randomUUID(),
      predicate: { watch: "price", is: "below", value: wake.below },
      action: "REVIEW",
      rationale: `Look again if it drops to $${wake.below}.`,
      source: "PRINCIPAL",
    });
  }
  if (wake?.above != null) {
    out.push({
      id: randomUUID(),
      predicate: { watch: "price", is: "above", value: wake.above },
      action: "REVIEW",
      rationale: `Look again if it reaches $${wake.above}.`,
      source: "PRINCIPAL",
    });
  }
  return out;
}

/**
 * Send a ticker to the thesis writer by hand (DAV-225).
 *
 * Fires the same `app/thesis.write.requested` event `dispatch_thesis_research`
 * emits — until now only agents and the promote dialog could dispatch.
 * `reviewCadenceDays` rides along and lands as an ordinary review-clock
 * rung, so the result comes back scheduled only when you asked for that.
 */
export async function sendToThesisWriter(
  analystId: string,
  symbol: string,
  /** Days, or null for no clock: the Writer writes the stock's lines. */
  reviewCadenceDays: number | null,
  mode: "mint" | "refresh" = "mint",
  existingThesisId: string | null = null,
): Promise<{ childRunId: string }> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Not authenticated");
  const accountId = await getAccountId(userId);
  if (!accountId) throw new Error("No account");

  const analyst = await prisma.agentConfig.findFirst({
    where: { id: analystId, accountId },
    select: { id: true, tradingEnvironment: true },
  });
  if (!analyst) throw new Error("Analyst not found");

  const upper = symbol.toUpperCase();
  const sent = await startWriterRun({
    userId,
    accountId,
    analystId,
    environment: analyst.tradingEnvironment as "PAPER" | "LIVE",
    ticker: upper,
    mode,
    existingThesisId,
    reviewCadenceDays,
    reason: `Sent to research by hand from the watchlist (${upper}).`,
    source: "USER",
    dispatchedBy: "manual",
  });

  revalidatePath(`/analysts/${analystId}`);
  return sent;
}

export async function addWatchlistItem(
  analystId: string,
  symbol: string,
  reason: string = "Added manually",
  addedBy: string = "USER",
  _priority: string = "NORMAL",
  /**
   * How often to review this name, in days — the review clock. Null (the
   * default) means no clock: the name sits on the list costing nothing, and
   * nothing looks at it until one of its own triggers fires (DAV-225).
   */
  reviewCadenceDays: number | null = null,
  /** Optional price wakes: "tell me if it drops to X / rises to Y". */
  wake?: { below?: number | null; above?: number | null },
): Promise<WatchlistItemView> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Not authenticated");
  const accountId = await getAccountId(userId);
  if (!accountId) throw new Error("No account");

  // Verify analyst ownership
  const analyst = await prisma.agentConfig.findFirst({
    where: { id: analystId, accountId },
    select: { id: true },
  });
  if (!analyst) throw new Error("Analyst not found");

  const upper = symbol.toUpperCase();

  // Idempotent — existing non-terminal thesis short-circuits.
  const existing = await prisma.thesis.findFirst({
    where: {
      ticker: upper,
      status: { in: [...HELD_OR_WATCHED] },
      researchRun: { agentConfigId: analystId },
    },
    select: {
      id: true,
      ticker: true,
      direction: true,
      outlookReason: true,
      coreBelief: true,
      sourceKind: true,
      createdAt: true,
      lastReviewedAt: true,
    },
  });
  if (existing) {
    const addedByDisplay =
      existing.sourceKind === "BUILDER_SEED"
        ? "BUILDER"
        : existing.sourceKind === "USER_ADDED"
          ? "USER"
          : "AGENT";
    return {
      id: existing.id,
      thesisId: existing.id,
      symbol: existing.ticker,
      reason: opinionSummary(existing),
      notes: null,
      addedBy: addedByDisplay,
      priority: "NORMAL",
      status: "WATCHING",
      thesisDirection: existing.direction,
      catalyst: null,
      lastReviewedAt: existing.lastReviewedAt,
      createdAt: existing.createdAt,
      thesisCount: 1,
      latestThesis: null,
    };
  }

  const sourceKind =
    addedBy === "BUILDER"
      ? "BUILDER_SEED"
      : addedBy === "AGENT"
        ? "WATCHLIST_REVIEW"
        : "USER_ADDED";

  // A clock buys AI attention on a schedule; no clock costs nothing and
  // stays out of every run's work list. An add with neither a clock nor
  // a wake is a name on a list — legal and deliberate.
  const thesis = await mintWatch({
    analystId,
    userId,
    accountId,
    ticker: upper,
    reason,
    sourceKind,
    triggers: buildSeedTriggers(reviewCadenceDays, wake) as object[],
    summary:
      reviewCadenceDays != null
        ? `Added ${upper} to watchlist (reviewed every ${reviewCadenceDays}d)`
        : `Added ${upper} to watchlist (no review schedule)`,
  });

  revalidatePath(`/analysts/${analystId}`);
  return {
    id: thesis.id,
    symbol: thesis.ticker,
    reason: opinionSummary(thesis),
    notes: null,
    addedBy,
    priority: "NORMAL",
    status: "WATCHING",
    thesisDirection: null,
    catalyst: null,
    lastReviewedAt: null, // just minted — never reviewed
    createdAt: thesis.createdAt,
    thesisCount: 1,
    latestThesis: null,
  };
}

/**
 * Remove a stock from an analyst's watchlist: its thesis retires as dropped
 * (not INVALIDATED, which says evidence disproved the view), and its buys go
 * with it (lib/proposals/watch-ends.ts). A buy that filled first keeps the
 * stock, a holding now, and comes back refused in words.
 */
export async function removeWatchlistItem(
  analystId: string,
  symbol: string,
  /** Your reason, when you gave one. */
  removeReason?: string,
): Promise<{ refused: string } | void> {
  // Owners and editors only: a working buy is cancelled with the watch, and only they move money (lib/auth/editor.ts).
  // A view-only member is told so in words (a thrown message is hidden from the screen outside dev).
  const who = await editorOrWhy();
  if (who.error !== undefined) return { refused: who.error };
  const { accountId } = who;

  const upper = symbol.toUpperCase();

  const target = await prisma.thesis.findFirst({
    where: {
      ticker: upper,
      status: "WATCHING",
      accountId,
      researchRun: { agentConfigId: analystId },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true, direction: true },
  });
  if (!target) return;

  // Its buys go with the watch (lib/proposals/watch-ends.ts): a working one is cancelled at the broker first, and
  // one that filled first keeps the stock, a holding now; a waiting one is withdrawn with the watch.
  const working = await cancelWorkingBuys(target.id, YOU_REMOVED_THE_WATCH);
  if ("refused" in working) return { refused: working.refused };
  const now = new Date();
  let ended: boolean;
  try {
    ended = await prisma.$transaction(async (tx) => {
      const { count } = await tx.thesis.updateMany({
        where: { id: target.id, status: "WATCHING" },
        data: {
          // P1-24 B3: walk-away removal retires with reason DROPPED.
          status: "RETIRED",
          retiredReason: "DROPPED",
          closedAt: now,
          closeReason: removeReason ?? "Removed manually",
        },
      });
      if (count > 0)
        await endTheWatchsBuys(tx, target.id, YOU_REMOVED_THE_WATCH, now);
      return count > 0;
    });
  } catch (err) {
    if (err instanceof WatchKept) return { refused: err.message };
    throw err;
  }
  if (!ended) return;

  await writeThesisUpdate({
    thesisId: target.id,
    type: "STATUS_CHANGED",
    summary: `Removed ${upper} from watchlist`,
    ...(removeReason ? { rationale: removeReason } : {}),
    fieldChanges: {
      status: { from: target.status, to: "RETIRED" },
      retiredReason: { from: null, to: "DROPPED" },
    },
  });

  revalidatePath(`/analysts/${analystId}`);
}

// markWatchlistReviewed was deleted with the cached review-date column
// (DAV-221) — it had no callers, and "reviewed" is the lastReviewedAt
// stamp update_thesis writes.
