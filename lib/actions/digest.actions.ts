"use server";

/**
 * digest.actions.ts — the home page's read of the write-ups: the newest of
 * every agent whose record keeps one (lib/agent/writeups.ts, the one place
 * they are kept and read). The card shows the evening summary's and the
 * Market Reviewer's; its dialog opens any of them. Strictly read-only.
 */

import { prisma } from "@/lib/prisma";
import { getAccountId } from "@/lib/auth/account";
import type { AlpacaEnvironment } from "@/lib/actions/api-keys.actions";
import { getSessionUser } from "@/lib/auth/session";
import { SUGGESTION_EVENT, newestWriteups, suggestionOf, type Suggestion, type Writeup } from "@/lib/agent/writeups";
import { AGENTS } from "@/lib/agent/engine/agents";
import type { AgentId } from "@/lib/agent/engine/types";
import { runModeOf } from "@/lib/runs/agent-runs";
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
  /** The notes its run wrote on our stocks, high first. */
  notes: DigestNote[];
  /** The changes its run suggested to the owner, in the order made, each with its button. */
  suggestions: Suggestion[];
}

/** One note a write-up's run wrote beside it (lib/agent/shared-notes.ts). */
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

/** One agent's newest write-up: who wrote it, and the write-up, or null before its first. */
export interface LatestWriteup {
  agent: AgentId;
  /** The agent's name, as its record gives it. */
  name: string;
  writeup: LatestDigest | null;
}

/** A write-up as the card shows it, with the notes its run wrote. */
function digestOf(w: Writeup, notes: DigestNote[], suggestions: Suggestion[] = []): LatestDigest {
  return { id: w.runId, date: `${etDateOf(w.createdAt)}T00:00:00.000Z`, narrative: w.text, createdAt: w.createdAt.toISOString(), notes, suggestions };
}

/**
 * The newest write-up of every agent whose record keeps one, for the current
 * user's account and the requested book, in the records' order, each with the
 * notes its run wrote. Empty with no signed-in user or no account.
 *
 * PAPER and LIVE share one accountId; environment is the discriminator (same as
 * Position/ResearchRun), so a PAPER write-up never shows under the LIVE book.
 */
export async function getLatestWriteups(environment: AlpacaEnvironment = "PAPER"): Promise<LatestWriteup[]> {
  const accountId = await currentAccountId();
  if (!accountId) return [];
  const writers = AGENTS.filter((r) => r.writeup).map((r) => ({ agent: r.id, name: r.name, mode: runModeOf(r.id) }));
  const kept = await newestWriteups({ accountId, environment }, writers.map((w) => w.mode));
  const notes = kept.length
    ? await prisma.sharedNote
        .findMany({ where: { runId: { in: kept.map((k) => k.runId) } }, orderBy: { createdAt: "asc" }, select: { id: true, runId: true, tickers: true, impact: true, effect: true } })
        .catch(() => [])
    : [];
  const suggested = kept.length
    ? await prisma.runEvent
        .findMany({ where: { runId: { in: kept.map((k) => k.runId) }, type: SUGGESTION_EVENT }, orderBy: { createdAt: "asc" }, select: { runId: true, payload: true } })
        .catch(() => [])
    : [];
  return writers.map((w) => {
    const k = kept.find((x) => x.mode === w.mode);
    const its = notes
      .filter((n) => n.runId === k?.runId)
      .map(({ id, tickers, impact, effect }) => ({ id, tickers, impact, effect }))
      .sort((a, b) => (IMPACT_ORDER[a.impact ?? ""] ?? 3) - (IMPACT_ORDER[b.impact ?? ""] ?? 3));
    const suggestions = suggested.filter((x) => x.runId === k?.runId).flatMap((x) => suggestionOf(x.payload) ?? []);
    return { agent: w.agent, name: w.name, writeup: k ? digestOf(k, its, suggestions) : null };
  });
}
