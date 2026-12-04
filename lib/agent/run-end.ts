/**
 * How a run ended. The one place a run's ending is decided and written.
 *
 * This follows the shape agent frameworks share (the Claude Agent SDK's
 * result subtypes, OpenAI's response status with its error or incomplete
 * reason, LangGraph's run status, OpenTelemetry's `error.type`):
 * - The status says only how the run ended: COMPLETE, or FAILED with a
 *   short reason and one line saying what happened.
 * - The runner writes it once, when the run stops. A tool the model calls
 *   (complete_run) records what it checked, never the status.
 * - Every kind of run owes one output. A run that stops without it failed,
 *   the way a Claude run that owed a structured result and gave none ends
 *   in an error.
 * - Whether the work was good is judged elsewhere: the scored test runs and
 *   the run reviews. The status never grades it.
 *
 * What each kind of run owes, checked by its own runner when it stops:
 * - a morning run (the 10 AM job or the Run button): its close-out,
 *   complete_run passing its checks;
 * - a trigger run: its note on the stock (an Auto trade that was sent owes
 *   its order, which After the buy writes up at the fill);
 * - the Writer: a saved thesis;
 * - an agent on the shared runner (the Market Reviewer, the Portfolio
 *   Manager, After the buy, the Portfolio Digest, Discovery): its reply,
 *   and its own save when it has one;
 * - a podcast segment: its loop finishing.
 *
 * A chat has no status: it is a conversation, and each answer stands on its
 * own (a broken one shows its error in the chat). Its row is written once,
 * never as running, and nothing here ends it.
 *
 * A run that is sent to a job's queue (a Writer) starts PENDING, waiting,
 * and its clock starts when the job picks it up (`startWaitingRun`), the way
 * a queued job's start-to-close timeout does.
 *
 * A run that stops without ending (its process was killed) is ended by one
 * rule, `endStaleRuns`, which the 5-minute job runs (end-stale-runs.ts):
 * running past every run's time limit, or waiting an hour and never picked
 * up, it timed out. If a running one does report later, its own ending
 * replaces that guess; a waiting one doesn't start late. A page never ends a
 * run: it reads one left open as timed out (`leftOpen`, lib/runs/ending.ts).
 */
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { END_REASON_LABEL, STALE_AFTER_MS, STALE_NOTE, WAIT_LIMIT_MS, WAIT_NOTE, type EndReason } from "@/lib/runs/ending";

export { END_REASON_LABEL, STALE_AFTER_MS, WAIT_LIMIT_MS, type EndReason };

/**
 * A chat's status column, written once when the chat starts. A chat is a
 * conversation, not a run, so it has no ending; the column needs a value,
 * and this one keeps every reader of a run in progress (the stale rule, an
 * analyst's running runs) away from it. No screen shows a chat's status.
 */
export const CHAT_STATUS = "COMPLETE";

/** How a run ended: completed, or failed with a reason and one line. */
export type RunEnding = { failed: null } | { failed: EndReason; note: string };

export const COMPLETED: RunEnding = { failed: null };

/** The facts a runner knows when its run stops; `endingOf` turns them into the ending. */
export interface StopFacts {
  /** What it owed and didn't leave, in a line; null when its output is there. */
  missing: string | null;
  /** The run threw, or its model call failed, with this message. */
  error?: string | null;
  /** The run hit its time budget. */
  timedOut?: boolean;
  /** The run was stopped for sending the same refused call a third time (repeatRefusalStop). */
  repeatRefusal?: string | null;
  /** The loop ran its last allowed step. */
  hitStepLimit?: boolean;
}

/**
 * The rule, the same for every kind of run: a run that left what it owes
 * completed, whatever happened after. One that didn't failed, and the
 * reason is what stopped it, in order: it timed out, it threw, the repeat
 * guard cut it off, it ran its last step, or it just ended without it.
 */
export function endingOf(f: StopFacts): RunEnding {
  if (!f.missing) return COMPLETED;
  if (f.timedOut) return { failed: "timeout", note: f.error?.trim() || f.missing };
  if (f.error) return { failed: "error", note: f.error.trim() };
  if (f.repeatRefusal) return { failed: "repeat_refusal", note: f.repeatRefusal };
  return { failed: f.hitStepLimit ? "step_limit" : "missing_output", note: f.missing };
}

/** Whether a model loop ran its last allowed step (the step cap stopped it). */
export function hitStepLimit(steps: ReadonlyArray<unknown>, maxSteps: number | undefined): boolean {
  return typeof maxSteps === "number" && maxSteps > 0 && steps.length >= maxSteps;
}

/** Whether a model call ended on its time budget (its abort signal), from what it threw; a database's own wait is an error. */
export function isTimeout(err: unknown): boolean {
  return err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError" || /aborted/i.test(err.message));
}

/**
 * complete_run is the close-out of a morning run. When its last call was
 * refused and the model stopped there, this is the refusal, else null.
 */
export function refusedCloseOut(steps: ReadonlyArray<{ toolResults?: ReadonlyArray<unknown> }>): string | null {
  let last: string | null = null;
  for (const step of steps) {
    for (const r of step.toolResults ?? []) {
      const res = r as { toolName?: string; output?: unknown; result?: unknown };
      if (res.toolName !== "complete_run") continue;
      const out = (res.output ?? res.result) as { ok?: boolean; summary?: string; error?: string; data?: { ok?: boolean } } | undefined;
      last = out?.ok === false || out?.data?.ok === false ? out.summary ?? out.error ?? "complete_run refused" : null;
    }
  }
  return last;
}

/** Whether the run's close-out passed: complete_run writes "Run complete" once its checks pass. */
export async function closedOut(runId: string): Promise<boolean> {
  const ev = await prisma.runEvent.findFirst({ where: { runId, type: "run_complete" }, select: { id: true } });
  return ev !== null;
}

/**
 * What a morning run still owes when it stops: null once its close-out
 * passed, else why not, in a line.
 */
export async function closeOutMissing(runId: string, steps: ReadonlyArray<{ toolResults?: ReadonlyArray<unknown> }>): Promise<string | null> {
  if (await closedOut(runId)) return null;
  const refused = refusedCloseOut(steps);
  return refused ? `Its close-out was refused: ${refused}` : "It stopped before its close-out (complete_run).";
}

/**
 * Writes how the run ended: its status, when, and on a failure the reason,
 * the line, and one "run_failed" line in its log. Ends a run that is still
 * running or waiting, or one `endStaleRuns` took for timed out while running
 * (its real ending is better than that guess); returns whether it ended it.
 */
export async function endRun(runId: string, ending: RunEnding): Promise<boolean> {
  const failed = ending.failed !== null;
  const note = ending.failed !== null ? ending.note.slice(0, 2000) : null;
  try {
    const res = await prisma.researchRun.updateMany({
      where: { id: runId, OR: [{ status: "RUNNING" }, { status: "PENDING" }, { status: "FAILED", endReason: "timeout", endNote: STALE_NOTE }] },
      data: {
        status: failed ? "FAILED" : "COMPLETE",
        completedAt: new Date(),
        endReason: ending.failed,
        endNote: note,
      },
    });
    if (res.count === 0) return false;
  } catch (err) {
    console.error(`[run-end] run ${runId} couldn't be ended:`, err instanceof Error ? err.message : err);
    return false;
  }
  if (ending.failed !== null) {
    try {
      await prisma.runEvent.create({
        data: { runId, type: "run_failed", title: END_REASON_LABEL[ending.failed], message: note, payload: { reason: ending.failed } as object },
      });
    } catch {
      /* the run's own row says it; the log line is the trace */
    }
  }
  return true;
}

/** The endings `endStaleRuns` writes: running past every run's limit, or never picked up. */
export const STALE_ENDING: RunEnding = { failed: "timeout", note: STALE_NOTE };
export const WAIT_ENDING: RunEnding = { failed: "timeout", note: WAIT_NOTE };

/**
 * Starts a run that was waiting in a job's queue: RUNNING, its clock from now.
 * Returns whether the job should run it: not when it waited past its limit and
 * was ended (it was sent again or given up on). A run made RUNNING before it
 * was sent (one from before this existed) just runs.
 */
export async function startWaitingRun(runId: string): Promise<boolean> {
  const { count } = await prisma.researchRun.updateMany({
    where: { id: runId, status: "PENDING" },
    data: { status: "RUNNING", startedAt: new Date() },
  });
  if (count > 0) return true;
  const row = await prisma.researchRun.findUnique({ where: { id: runId }, select: { status: true, endNote: true } });
  return !(row?.status === "FAILED" && row.endNote === WAIT_NOTE);
}

/**
 * The one rule for a run that never ended: a run matching `where`, running
 * past STALE_AFTER_MS since it started, or waiting past WAIT_LIMIT_MS since it
 * was sent, timed out. Returns how many it ended.
 */
export async function endStaleRuns(where: Prisma.ResearchRunWhereInput): Promise<number> {
  const now = Date.now();
  const stale = await prisma.researchRun.findMany({
    where: {
      AND: [
        where,
        {
          OR: [
            { status: "RUNNING", startedAt: { lt: new Date(now - STALE_AFTER_MS) } },
            { status: "PENDING", startedAt: { lt: new Date(now - WAIT_LIMIT_MS) } },
          ],
        },
      ],
    },
    select: { id: true, status: true },
    take: 50,
  });
  let ended = 0;
  for (const { id, status } of stale) if (await endRun(id, status === "PENDING" ? WAIT_ENDING : STALE_ENDING)) ended += 1;
  if (ended > 0) console.warn(`[run-end] ${ended} run(s) left open ended as timed out.`);
  return ended;
}
