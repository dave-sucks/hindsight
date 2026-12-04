"use server";

/**
 * Agents can only tighten a stop or a Stop watching line — save the
 * account's switch (Settings → Triggers). On, an agent may move a stop on a
 * stock we hold up, never down or off, and a watch's Stop watching line only
 * tighter, never looser or off while the watch keeps a buy
 * (lib/agent/triggers/ratchet.ts, run by applyTriggerOps); off, it may lower
 * a stop inside the analyst's Stop when buying %, and loosen or remove a
 * Stop watching line. An owner or editor changes it on their own account; a
 * viewer reads it.
 */

import { prisma } from "@/lib/prisma";
import { editorOrWhy } from "@/lib/auth/editor";

export async function saveAgentsOnlyRaiseStops(on: boolean): Promise<{ ok: true; on: boolean } | { ok: false; error: string }> {
  if (typeof on !== "boolean") return { ok: false, error: "The setting is on or off." };
  try {
    const who = await editorOrWhy();
    if (who.error !== undefined) return { ok: false, error: who.error };
    const a = await prisma.account.update({ where: { id: who.accountId }, data: { agentsOnlyRaiseStops: on }, select: { agentsOnlyRaiseStops: true } });
    return { ok: true, on: a.agentsOnlyRaiseStops };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't save the setting." };
  }
}
