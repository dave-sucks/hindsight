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

/** A failed run's ending: its reason's label and its line. Null for a run that didn't fail, or one from before reasons were kept. */
export function failedEnding(run: { status: string; endReason?: string | null; endNote?: string | null }): { title: string; note: string | null } | null {
  if (run.status !== "FAILED" || !run.endReason) return null;
  const title = END_REASON_LABEL[run.endReason as EndReason] ?? "Failed";
  return { title, note: run.endNote ?? null };
}
