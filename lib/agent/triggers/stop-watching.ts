/**
 * Stop watching — what a STOP_WATCHING trigger does.
 *
 * "Stop watching if below $X" (or whatever its condition is) is its own
 * action, on a stock we only watch. When it fires, on the timing it saved
 * (`settings.close`: only on the close), the thesis retires as dropped:
 * status RETIRED, reason DROPPED, one Activity line naming the trigger. No
 * run starts and nothing waits for approval. Its buys go with it
 * (lib/proposals/watch-ends.ts): one waiting for approval is withdrawn, one
 * working at the broker is cancelled there first, and one that filled first
 * keeps the watch, since the stock is a holding now. It never sells: a
 * holding's sale is a "Sell if" line (EXIT), written at the fill from the
 * approved price.
 *
 * It replaced setting "the plan" down (removing the buy, floor and target and
 * leaving the stock on watch): a stock has its triggers and nothing else, so a
 * line that says the setup is wrong ends the watch.
 */

import { prisma } from "@/lib/prisma";
import { sentenceOf } from "./condition";
import { ruleOnTheLine, writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { WatchKept, cancelWorkingBuys, endTheWatchsBuys } from "@/lib/proposals/watch-ends";
import type { Trigger } from "./types";

/**
 * Retire a WATCHING thesis because one of its Stop watching lines fired. Anything not
 * WATCHING (a holding, a promoted row, one already retired) is left alone and
 * comes back `retired: false`, so the caller writes the fire down instead. So is a
 * watch whose working buy could not be cancelled (`kept` says why, for the log).
 */
export async function stopWatching(args: {
  thesisId: string;
  trigger: Pick<Trigger, "id" | "action" | "predicate">;
  priceAtTime?: number | null;
}): Promise<{ retired: boolean; kept?: string }> {
  const thesis = await prisma.thesis.findUnique({ where: { id: args.thesisId }, select: { id: true, status: true } });
  if (thesis?.status !== "WATCHING") return { retired: false };
  const line = sentenceOf(args.trigger);
  // A buy working at the broker is cancelled before the watch ends; one that filled first keeps it.
  const working = await cancelWorkingBuys(thesis.id, line);
  if ("refused" in working) return { retired: false, kept: working.refused };
  const now = new Date();
  let count: number;
  try {
    count = await prisma.$transaction(async (tx) => {
      const { count: n } = await tx.thesis.updateMany({
        where: { id: thesis.id, status: "WATCHING" },
        data: { status: "RETIRED", retiredReason: "DROPPED", closedAt: now, closeReason: line },
      });
      // Its waiting buys withdrawn; one approved or filled since the cancel rolls this back.
      if (n > 0) await endTheWatchsBuys(tx, thesis.id, line, now);
      return n;
    });
  } catch (err) {
    if (err instanceof WatchKept) return { retired: false, kept: err.message };
    throw err;
  }
  if (count === 0) return { retired: false };
  await writeThesisUpdate({
    thesisId: thesis.id,
    type: "TRIGGER_FIRED",
    summary: line,
    triggerId: args.trigger.id,
    ...ruleOnTheLine(args.trigger),
    signalIds: [],
    runId: null,
    priceAtTime: args.priceAtTime ?? null,
    fieldChanges: { status: { from: "WATCHING", to: "RETIRED" }, retiredReason: { from: null, to: "DROPPED" } },
  });
  return { retired: true };
}
