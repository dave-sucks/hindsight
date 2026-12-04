/**
 * How a run ended, as a person reads it (no database here, so screens on
 * either side can import it). The reasons are written by endRun,
 * lib/agent/run-end.ts.
 */

/** Why a run did not complete: a short fixed list, the way `error.type` is. */
export type EndReason = "missing_output" | "step_limit" | "repeat_refusal" | "timeout" | "error";

/** Each reason as a person reads it, on the run page, the Runs list and the run's log. */
export const END_REASON_LABEL: Record<EndReason, string> = {
  missing_output: "Ended without its output",
  step_limit: "Hit its step limit",
  repeat_refusal: "Stopped: the same refused call three times",
  timeout: "Timed out",
  error: "Error",
};

/**
 * How long a run can be open before it has stopped without ending. Every
 * call stops at 800 seconds (the functions' limit on Vercel), so a run still
 * open 15 minutes after it started was killed before it could end itself.
 */
export const STALE_AFTER_MS = 15 * 60 * 1000;

/** The line a run left open ends with (endStaleRuns, lib/agent/run-end.ts). */
export const STALE_NOTE = "Still open 15 minutes after it started, past every run's time limit: the job running it stopped before it could end it.";

/**
 * How long a sent run can wait to start (PENDING: a Writer in the job's queue,
 * five at a time). Its 15 minutes start when it starts (startWaitingRun,
 * lib/agent/run-end.ts); one still waiting an hour after it was sent was never
 * picked up, and doesn't start late. The longest wait in 60 days was 44 s.
 */
export const WAIT_LIMIT_MS = 60 * 60 * 1000;

/** The line a run that never started ends with. */
export const WAIT_NOTE = "Still waiting to start an hour after it was sent: the job never picked it up, so it won't run. Send the stock again.";

type RunRow = { status: string; startedAt?: Date | string | null; endReason?: string | null; endNote?: string | null };

/** Whether a run is waiting to start: sent, in the job's queue. Its startedAt is when it was sent, until it starts. */
export function isWaiting(run: RunRow): boolean {
  return run.status === "PENDING";
}

/**
 * Whether a run is still open past its time limit: running 15 minutes after it
 * started, or waiting an hour after it was sent. It reads as timed out until
 * the 5-minute job ends it.
 */
export function leftOpen(run: RunRow, now: number = Date.now()): boolean {
  if (run.startedAt == null) return false;
  const age = now - new Date(run.startedAt).getTime();
  if (run.status === "RUNNING") return age > STALE_AFTER_MS;
  if (isWaiting(run)) return age > WAIT_LIMIT_MS;
  return false;
}

/** A failed run's ending: its reason's label and its line, a run left open's included. Null for a run that didn't fail, or one from before reasons were kept. */
export function failedEnding(run: RunRow, now: number = Date.now()): { title: string; note: string | null } | null {
  if (leftOpen(run, now)) return { title: END_REASON_LABEL.timeout, note: isWaiting(run) ? WAIT_NOTE : STALE_NOTE };
  if (run.status !== "FAILED" || !run.endReason) return null;
  const title = END_REASON_LABEL[run.endReason as EndReason] ?? "Failed";
  return { title, note: run.endNote ?? null };
}
