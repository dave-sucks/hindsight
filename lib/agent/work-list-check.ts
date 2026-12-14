/**
 * The morning run's work-list check, done by its runner when the model stops
 * (expert review 5.3-5). Every stock the run's read listed as work owes a note
 * or a trade. When the model stops on its own with a stock still owed, the
 * runner sends it one message naming them and lets it go on; when it stops
 * again, the run ends, failed with the stocks named if any are still owed.
 *
 * This is the shape of the Claude Agent SDK's Stop hook: the loop is about to
 * end, the harness checks what the run owes, and blocks the stop once with a
 * reason the model reads as a message. The agent has no finish tool to call
 * (complete_run is gone); the check reads the run's own rows.
 *
 * What counts is the stocks get_theses lists (loadStockFacts, listsTheStock),
 * nothing of its own.
 *
 * A trigger run owes one note, on its stock, and its runner checks it the same
 * way: one message when the model stops on its own without it (noteReminder).
 */
import { isNotelessEdit } from "@/lib/agent/no-note";
import { loadStockFacts, type FactsContext } from "@/lib/agent/stock-facts";
import { listsTheStock, situationsFor, SITUATIONS } from "@/lib/agent/situations";
import { hitStepLimit } from "@/lib/agent/run-end";
import { repeatRefusalStop } from "@/lib/agent/repeat-refusal";
import { prisma } from "@/lib/prisma";
import { ordersOfRun } from "@/lib/proposals/run-orders";

/** The run's own scope, the same get_theses reads the book with (stock-facts.ts). */
export type WorkScope = Pick<FactsContext, "userId" | "runEnvironment" | "alpacaCreds" | "accountId" | "maxOpenPositions">;

/** A stock the read listed that this run has not answered. */
export interface OwedStock {
  id: string;
  ticker: string;
  status: string;
  /** Why it is on the list: its situations' names. */
  why: string;
}

/** The stocks this run's read listed as work and it has not answered with a note or a trade. Throws when the read can't see the activity. */
export async function owedStocks(runId: string, analystId: string, work?: WorkScope): Promise<OwedStock[]> {
  // Status is the truth: a stock sold and put back on watch keeps its old closedAt.
  const theses = await prisma.thesis.findMany({
    where: { researchRun: { agentConfigId: analystId }, status: { in: ["HOLDING", "WATCHING", "PROMOTED"] } },
    select: {
      id: true,
      ticker: true,
      status: true,
      direction: true,
      triggers: true,
      catalystDate: true,
      createdAt: true,
      researchRun: { select: { agentConfigId: true } },
    },
  });
  if (theses.length === 0) return [];

  // Any audit row this run except TRIGGER_FIRED answers a stock, a note-only
  // REVIEW included: the analyst's call stands, a declined sale's too. A
  // change saved with no note answers nothing (isNotelessEdit).
  const runUpdates = await prisma.thesisUpdate.findMany({
    where: { runId, thesisId: { in: theses.map((t) => t.id) }, NOT: { type: "TRIGGER_FIRED" } },
    select: { thesisId: true, fieldChanges: true },
  });
  const answered = new Set<string>(
    runUpdates.filter((u: { fieldChanges: unknown }) => !isNotelessEdit(u.fieldChanges)).map((u: { thesisId: string }) => u.thesisId),
  );
  // A trade this run made answers its stock too: the run's own orders
  // (ordersOfRun), made since it started, never one it found already waiting.
  const runOrders = [...(await ordersOfRun(runId))];
  if (runOrders.length > 0) {
    const run = await prisma.researchRun.findUnique({ where: { id: runId }, select: { startedAt: true } });
    const traded = await prisma.order.findMany({
      where: { id: { in: runOrders }, thesisId: { in: theses.map((t) => t.id) }, ...(run?.startedAt ? { createdAt: { gte: run.startedAt } } : {}) },
      select: { thesisId: true },
    });
    for (const o of traded) if (o.thesisId) answered.add(o.thesisId);
  }

  const facts = await loadStockFacts(theses, { ...work, analystId, slots: "rows" });
  // A read that could not see the activity is a check that didn't run, not "nothing fired".
  if (facts.load.activityFailed) throw new Error("the activity read failed, so the work list could not be checked");

  return theses.flatMap((t) => {
    const sources = facts.sources.get(t.id);
    if (!sources || !listsTheStock(sources) || answered.has(t.id)) return [];
    const names = situationsFor(sources).map((c) => SITUATIONS[c].name);
    return [{ id: t.id, ticker: t.ticker, status: t.status, why: names.length > 0 ? names.join(", ") : "on your work list" }];
  });
}

/** The work list as the check found it: the stocks owed, or why it couldn't look. */
export type WorkListCheck = { owed: OwedStock[]; failed: null } | { owed: []; failed: string };

/** Checks the work list; a check that couldn't run is said on the run (its log) and returned, never thrown. */
export async function checkWorkList(runId: string, analystId: string, work?: WorkScope): Promise<WorkListCheck> {
  try {
    return { owed: await owedStocks(runId, analystId, work), failed: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[work-list] run ${runId}: the check did not run: ${msg}`);
    try {
      await prisma.runEvent.create({
        data: { runId, type: "work_list_check_failed", title: "The work-list check did not run", message: msg, payload: { error: msg } as object },
      });
    } catch {
      /* the run's ending names it */
    }
    return { owed: [], failed: msg };
  }
}

const list = (owed: OwedStock[]) => owed.map((o) => `${o.ticker} (${o.why})`).join("; ");

/** The one message the runner sends when the model stops with stocks owed. */
export function workListMessage(owed: OwedStock[]): string {
  const n = owed.length;
  const promoted = owed.some((o) => o.status === "PROMOTED");
  return (
    `${n === 1 ? "One stock" : `${n} stocks`} on your work list ${n === 1 ? "has" : "have"} no note or trade from this run: ${list(owed)}. ` +
    `Answer ${n === 1 ? "it" : "each"} with a note` +
    (promoted ? " (a promoted stock: re-enter it with place_trade, or defer it with watch_again)" : "") +
    ", then end with your few lines."
  );
}

/** What a morning run still owes when it ends, in a line; null when nothing. */
export function workListMissing(check: WorkListCheck): string | null {
  if (check.failed !== null) return `Its work-list check did not run: ${check.failed}`;
  if (check.owed.length === 0) return null;
  const n = check.owed.length;
  return `It ended with ${n} stock${n === 1 ? "" : "s"} on its work list unanswered: ${list(check.owed)}.`;
}

/**
 * The message to send when the model stopped on its own with stocks owed,
 * else null: a loop the step cap or the repeat guard stopped has no turn left
 * to give.
 */
export function workListReminder(check: WorkListCheck, steps: ReadonlyArray<{ toolResults?: ReadonlyArray<unknown> }>, maxSteps: number): string | null {
  if (check.owed.length === 0) return null;
  if (hitStepLimit(steps, maxSteps) || repeatRefusalStop(steps as never)) return null;
  return workListMessage(check.owed);
}

/**
 * The one message the trigger run's runner sends when the model stopped on its
 * own without its note on the stock, else null: a run that wrote it owes
 * nothing, and one the step cap or the repeat guard stopped has no turn left.
 */
export function noteReminder(f: { answered: boolean; ticker: string; steps: ReadonlyArray<{ toolResults?: ReadonlyArray<unknown> }>; maxSteps: number }): string | null {
  if (f.answered) return null;
  if (hitStepLimit(f.steps, f.maxSteps) || repeatRefusalStop(f.steps as never)) return null;
  return `This run has no note on ${f.ticker} yet: a trigger run answers its fire with a note (write_note). Write it now; on a trade this run made, it is the reason the owner reads.`;
}
