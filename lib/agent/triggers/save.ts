/**
 * The one write of a stock's own triggers once the stock exists (docs/plans/TOOLS.md §5). Every change to the list
 * is ops through `applyTriggerOps` (./ops.ts, pure); what the ops leave is saved here, with the save's other columns
 * in the same update when there are any (a fill's move onto Holding, an agent's save). Whoever applies the ops reads
 * the list first, under the lock when it takes one, and writes its Activity line after.
 *
 * Not here: a stock's first list, written with the row it is created with (a watch, a seed, a new thesis); the
 * trigger check's fire-state stamps (`lastFiredAt`, `falseAtCloseAt`, the filings and reports a trigger fired for:
 * lib/inngest/functions/trigger-evaluator.ts), which are state, not a change of list; and the rules a stock inherits
 * from its analyst and the account (lib/actions/level-triggers.ts).
 */
import type { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { Trigger } from "./types";

/** The client the triggers are written with: the client, or the transaction the save belongs to. */
export type TriggerWriter = Pick<typeof prisma, "thesis">;

/** Save the list the ops left on the stock, with the save's other columns in the same update. */
export async function saveTriggers(
  db: TriggerWriter,
  thesisId: string,
  triggers: readonly Trigger[],
  also: Omit<Prisma.ThesisUpdateInput, "triggers"> = {},
): Promise<void> {
  await db.thesis.update({ where: { id: thesisId }, data: { ...also, triggers: triggers as unknown as Prisma.InputJsonValue } });
}
