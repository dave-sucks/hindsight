"use server";

/**
 * Agents can only raise a stop — save the account's switch (Settings →
 * Triggers). On, an agent may move a stop on a stock we hold up, never down
 * or off (lib/agent/triggers/ratchet.ts, run by applyTriggerOps); off, it may
 * lower one inside the analyst's Stop when buying %. An owner or editor
 * changes it on their own account; a viewer reads it.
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
