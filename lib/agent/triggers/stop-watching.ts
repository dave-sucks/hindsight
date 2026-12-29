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

import { sentenceOf } from "./condition";
import { ruleOnTheLine } from "@/lib/agent/thesis-updates";
import { endWatch } from "@/lib/proposals/watch-ends";
import type { Trigger } from "./types";

/**
 * Retire a WATCHING thesis because one of its Stop watching lines fired, through the one write that ends a watch
 * (`endWatch`, which your Stop watching uses too). Anything not WATCHING (a holding, a promoted row, one already
 * retired) is left alone and comes back `retired: false`, so the caller writes the fire down instead. So is a
 * watch whose working buy could not be cancelled (`kept` says why, for the log).
 */
export async function stopWatching(args: {
  thesisId: string;
  trigger: Pick<Trigger, "id" | "action" | "predicate">;
  priceAtTime?: number | null;
}): Promise<{ retired: boolean; kept?: string }> {
  const line = sentenceOf(args.trigger);
  const out = await endWatch({
    thesisId: args.thesisId,
    reason: line,
    buysWhy: line,
    fromApp: false,
    line: {
      type: "TRIGGER_FIRED",
      summary: line,
      triggerId: args.trigger.id,
      ...ruleOnTheLine(args.trigger),
      signalIds: [],
      runId: null,
      priceAtTime: args.priceAtTime ?? null,
    },
  });
  return { retired: out.ended, ...(out.refused ? { kept: out.refused } : {}) };
}
