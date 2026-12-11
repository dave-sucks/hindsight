"use server";

/**
 * digest.actions.ts — read-only access to the two digests the homepage card
 * shows (Feature A; see docs/plans/PORTFOLIO_DIGEST.md).
 *
 * Both are write-ups (lib/agent/writeups.ts), the one place every reader reads
 * them: the evening summary's, written after the close by the
 * `portfolio-digest` Inngest cron, and the Market Reviewer's digest, written
 * at 9:00 AM ET. Each action surfaces the newest for the current user's
 * account and the requested book (PAPER vs LIVE). Strictly read-only.
 */

import { prisma } from "@/lib/prisma";
import { getAccountId } from "@/lib/auth/account";
import type { AlpacaEnvironment } from "@/lib/actions/api-keys.actions";
import { getSessionUser } from "@/lib/auth/session";
import { newestWriteup, type Writeup } from "@/lib/agent/writeups";
import { etDateOf } from "@/lib/market-data/intraday-window";

export interface LatestDigest {
  /** The run that wrote it. */
  id: string;
  /** The day it was written in New York, ISO string (midnight UTC of that date). */
  date: string;
  /** Markdown narrative with inline reference tokens. */
  narrative: string;
  /** When it was written, ISO string. */
  createdAt: string;
  /** The market digest's notes: the ones its run wrote on our stocks, high first. Absent on the portfolio digest. */
  notes?: DigestNote[];
}

/** One note the Market Reviewer's run wrote beside its digest (lib/agent/shared-notes.ts). */
export interface DigestNote {
  id: string;
  tickers: string[];
  impact: string | null;
  effect: string | null;
}

const IMPACT_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };

/** The signed-in user's account, or null with no user or no account. */
async function currentAccountId(): Promise<string | null> {
  const user = await getSessionUser();
  if (!user) return null;
  return getAccountId(user.id);
}

/** A write-up as the card shows it. */
function digestOf(w: Writeup): LatestDigest {
  return { id: w.runId, date: `${etDateOf(w.createdAt)}T00:00:00.000Z`, narrative: w.text, createdAt: w.createdAt.toISOString() };
}

/**
 * The newest evening summary for the current user's account and the requested
 * book. Null when there is no signed-in user, no account, or none written yet
 * for that book.
 *
 * PAPER and LIVE share one accountId; environment is the discriminator (same as
 * Position/ResearchRun). Filtering by it is what keeps a PAPER digest from
 * rendering under the LIVE book.
 */
export async function getLatestDigest(
  environment: AlpacaEnvironment = "PAPER",
): Promise<LatestDigest | null> {
  const accountId = await currentAccountId();
  if (!accountId) return null;
  const { DIGEST_RUN_MODE } = await import("@/lib/agent/digest-writer");
  const w = await newestWriteup({ accountId, environment }, DIGEST_RUN_MODE);
  return w ? digestOf(w) : null;
}

/**
 * The newest market digest for the current user's account and the requested
 * book, in the same shape as the portfolio digest, with the notes its run
 * wrote. Null when there is no signed-in user, no account, or none written
 * yet for that book.
 */
export async function getLatestMarketDigest(
  environment: AlpacaEnvironment = "PAPER",
): Promise<LatestDigest | null> {
  const accountId = await currentAccountId();
  if (!accountId) return null;
  const { REVIEWER_RUN_MODE } = await import("@/lib/agent/market-reviewer/run");
  const w = await newestWriteup({ accountId, environment }, REVIEWER_RUN_MODE);
  if (!w) return null;

  // The notes the same run wrote: one call writes the digest and its notes, and each note keeps the run's id.
  const notes = await prisma.sharedNote
    .findMany({ where: { runId: w.runId, author: "MARKET_REVIEWER" }, orderBy: { createdAt: "asc" }, select: { id: true, tickers: true, impact: true, effect: true } })
    .catch(() => []);

  return { ...digestOf(w), notes: notes.sort((a, b) => (IMPACT_ORDER[a.impact ?? ""] ?? 3) - (IMPACT_ORDER[b.impact ?? ""] ?? 3)) };
}
