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
 *   Manager, After the buy, the Portfolio Digest, Discovery): its own save
 *   when it has one, else its reply;
 * - a podcast segment: its loop finishing.
 */
import { prisma } from "@/lib/prisma";
import { END_REASON_LABEL, type EndReason } from "@/lib/runs/ending";

export { END_REASON_LABEL, type EndReason };

/** How a run ended: completed, or failed with a reason and one line. */
export type RunEnding = { failed: null } | { failed: EndReason; note: string };

export const COMPLETED: RunEnding = { failed: null };

/** The facts a runner knows when its run stops; `endingOf` turns them into the ending. */
export interface StopFacts {
  /** The run threw, or its model call failed, with this message. */
  error?: string | null;
  /** The run hit its time budget. */
  timedOut?: boolean;
  /** The run was stopped for sending the same refused call a third time (repeatRefusalStop). */
  repeatRefusal?: string | null;
  /** The loop ran its last allowed step. */
  hitStepLimit?: boolean;
  /** What it owed and didn't leave, in a line; null when its output is there. */
  missing: string | null;
}

/**
 * The rule, the same for every kind of run, in order: a run that threw or
 * timed out ended there; one the repeat guard stopped was cut off; one
 * that owes its output and hasn't left it failed (at its step limit, if it
 * got there); everything else completed.
 */
export function endingOf(f: StopFacts): RunEnding {
  if (f.timedOut) return { failed: "timeout", note: f.error?.trim() || "The run ran past its time budget." };
  if (f.error) return { failed: "error", note: f.error.trim() };
  if (f.repeatRefusal) return { failed: "repeat_refusal", note: f.repeatRefusal };
  if (f.missing) return { failed: f.hitStepLimit ? "step_limit" : "missing_output", note: f.missing };
  return COMPLETED;
}

/** Whether a model loop ran its last allowed step (the step cap stopped it). */
export function hitStepLimit(steps: ReadonlyArray<unknown>, maxSteps: number | undefined): boolean {
  return typeof maxSteps === "number" && maxSteps > 0 && steps.length >= maxSteps;
}

/** Whether a model call ended on its time budget, from what it threw. */
export function isTimeout(err: unknown): boolean {
  return err instanceof Error && (err.name === "AbortError" || /aborted|timed out|timeout/i.test(err.message));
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
 * the line, and one "run_failed" line in its log. Ends only a run that is
 * still running; returns whether it ended it.
 */
export async function endRun(runId: string, ending: RunEnding): Promise<boolean> {
  const failed = ending.failed !== null;
  const note = ending.failed !== null ? ending.note.slice(0, 2000) : null;
  try {
    const res = await prisma.researchRun.updateMany({
      where: { id: runId, status: "RUNNING" },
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
