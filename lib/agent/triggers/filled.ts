/**
 * A trade a trigger led to uses it up, like a filled order: when a trim fills,
 * the trim trigger behind it comes off (an add's add trigger), with one
 * Activity line, and nothing else (Dave, Dec 9). Behind it: the trigger its
 * proposal answered; an order that names none (an Auto trade sent with no
 * card, or a trim the morning run or the chat made) used the stock's own of
 * that action that fired and hasn't been found false at a close since.
 * Never another action: a trim answering a floor's fire leaves the floor. A
 * buy's triggers come off at its fill (armHeldLadderOnFill); a sale closes the
 * position. A declined, expired or withdrawn proposal uses nothing up. A rule
 * inherited from the analyst or the account isn't the stock's to take off.
 */

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { firedSinceFalseClose, sentenceOf } from "./condition/describe";
import { acceptedOps, applyTriggerOps } from "./ops";
import { parseTriggersResilient } from "./schema";
import type { Trigger } from "./types";

/** The Activity line a filled trim or add writes, before the lines it took off (After the buy reads it, lib/proposals/after-buy.ts). */
export const CAME_OFF_AT_FILL = "Its order filled, so it came off";

/** Take the triggers a filled trim or add used up off the stock. Returns how many came off. */
export async function takeOffFilled(args: { thesisId: string; intent: "PARTIAL_CLOSE" | "ADD"; triggerIds: readonly string[]; priceAtTime?: number | null }): Promise<number> {
  const action = args.intent === "ADD" ? "ADD" : "TRIM";
  // The row is locked before it is read: the close pass writes the same list.
  const done = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Thesis" WHERE id = ${args.thesisId} FOR UPDATE`;
    const thesis = await tx.thesis.findUnique({ where: { id: args.thesisId }, select: { id: true, direction: true, status: true, triggers: true } });
    if (!thesis) return null;
    const stored = parseTriggersResilient(thesis.triggers).triggers as Trigger[];
    // The trigger whose fire the order answered; an order that names none (sent straight off an Auto fire, or made by a run
    // or the chat) used the stock's trigger of its action that fired, if any. Others of the same action stay.
    const named = args.triggerIds.length > 0;
    const used = stored.filter((t) => t.action === action && (named ? args.triggerIds.includes(t.id) : firedSinceFalseClose(t)));
    if (!used.length) return null;
    const applied = applyTriggerOps({ stored, ops: used.map((t) => ({ op: "remove" as const, id: t.id })), direction: thesis.direction, status: thesis.status, actor: "SYSTEM", mintId: () => randomUUID() });
    if (!applied.results.some((r) => r.ok)) return null;
    await tx.thesis.update({ where: { id: thesis.id }, data: { triggers: applied.triggers as unknown as object[] } });
    return { thesisId: thesis.id, used, applied };
  });
  if (!done) return 0;
  await writeThesisUpdate({
    thesisId: done.thesisId,
    type: "UPDATED",
    summary: `${CAME_OFF_AT_FILL}: ${done.used.map((t) => sentenceOf(t)).join("; ")}`,
    fieldChanges: { triggerOps: { from: null, to: acceptedOps(done.applied.results) } },
    triggerId: done.used[0].id,
    runId: null,
    priceAtTime: args.priceAtTime ?? null,
  });
  return done.applied.results.filter((r) => r.ok).length;
}
