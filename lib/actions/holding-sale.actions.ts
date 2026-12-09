"use server";

/**
 * A holding must carry a sale — save the account's switch (Settings →
 * Triggers). On, a save that would leave a stock we own with no sell trigger,
 * its own or inherited, is refused with the fix; off, it saves and the reply
 * says the holding has no sale (lib/agent/triggers/enter-guard.ts, run by
 * checkLadder). The same for every stock, every analyst and the owner's own
 * edits. An owner or editor changes it on their own account; a viewer reads it.
 */

import { prisma } from "@/lib/prisma";
import { editorOrWhy } from "@/lib/auth/editor";

export async function saveHoldingMustCarrySale(on: boolean): Promise<{ ok: true; on: boolean } | { ok: false; error: string }> {
  if (typeof on !== "boolean") return { ok: false, error: "The setting is on or off." };
  try {
    const who = await editorOrWhy();
    if (who.error !== undefined) return { ok: false, error: who.error };
    const a = await prisma.account.update({ where: { id: who.accountId }, data: { holdingMustCarrySale: on }, select: { holdingMustCarrySale: true } });
    return { ok: true, on: a.holdingMustCarrySale };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't save the setting." };
  }
}
