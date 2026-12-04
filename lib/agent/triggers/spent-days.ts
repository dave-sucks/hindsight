/**
 * A review on a named day ("Review on Dec 7, 2026") is true from that day on,
 * so once it has fired it can never fire again. Like a filled order, it comes
 * off the stock at the first close pass after it fired, with one Activity line
 * (review of g-look-on-a-day). Mechanics, not a judgment: only a trigger whose
 * whole condition is the named day comes off; one with another condition
 * beside it can be found false at a close and fire again, so it stays.
 */

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { firedSinceFalseClose, sentenceOf, shapeOf } from "./condition";
import { isGroup } from "./condition/types";
import { namedDayOf } from "./condition/measures/schedule";
import { acceptedOps, applyTriggerOps } from "./ops";
import { parseTriggersResilient } from "./schema";
import type { Trigger } from "./types";

/** A trigger that is a named day alone, and has fired: it can't fire again. */
export function isSpentDay(t: Trigger): boolean {
  const w = shapeOf(t.predicate);
  return w != null && !isGroup(w) && namedDayOf(w) != null && firedSinceFalseClose(t);
}

/** Take the stock's spent named days off. Returns how many came off. */
export async function takeOffSpentDays(args: { thesisId: string; priceAtTime?: number | null }): Promise<number> {
  const done = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Thesis" WHERE id = ${args.thesisId} FOR UPDATE`;
    const thesis = await tx.thesis.findUnique({ where: { id: args.thesisId }, select: { id: true, direction: true, status: true, triggers: true } });
    if (!thesis) return null;
    const stored = parseTriggersResilient(thesis.triggers).triggers as Trigger[];
    const spent = stored.filter(isSpentDay);
    if (!spent.length) return null;
    const applied = applyTriggerOps({ stored, ops: spent.map((t) => ({ op: "remove" as const, id: t.id })), direction: thesis.direction, status: thesis.status, actor: "SYSTEM", mintId: () => randomUUID() });
    if (!applied.results.some((r) => r.ok)) return null;
    await tx.thesis.update({ where: { id: thesis.id }, data: { triggers: applied.triggers as unknown as object[] } });
    return { thesisId: thesis.id, spent, applied };
  });
  if (!done) return 0;
  await writeThesisUpdate({
    thesisId: done.thesisId,
    type: "UPDATED",
    summary: done.spent.map((t) => `${sentenceOf(t)} done, removed`).join("; "),
    fieldChanges: { triggerOps: { from: null, to: acceptedOps(done.applied.results) } },
    triggerId: done.spent[0].id,
    runId: null,
    priceAtTime: args.priceAtTime ?? null,
  });
  return done.applied.results.filter((r) => r.ok).length;
}
