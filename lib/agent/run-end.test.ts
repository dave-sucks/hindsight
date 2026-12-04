/**
 * How a run ended (lib/agent/run-end.ts): one rule for every kind of run,
 * the shape agent frameworks share (a status, a short reason, one line).
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { COMPLETED, endingOf, hitStepLimit, isTimeout, refusedCloseOut } from "./run-end";
import { failedEnding, leftOpen, STALE_AFTER_MS, STALE_NOTE, WAIT_LIMIT_MS, WAIT_NOTE } from "@/lib/runs/ending";

describe("endingOf: the one rule, in order", () => {
  it("a run that left what it owes completed", () => {
    expect(endingOf({ missing: null })).toEqual(COMPLETED);
  });

  it("a run that owes its output and hasn't left it failed, saying what was missing", () => {
    expect(endingOf({ missing: "No note on NVDA." })).toEqual({ failed: "missing_output", note: "No note on NVDA." });
  });

  it("at its step limit, a missing output is the step limit's", () => {
    expect(endingOf({ hitStepLimit: true, missing: "It stopped before its close-out (complete_run)." })).toEqual({
      failed: "step_limit",
      note: "It stopped before its close-out (complete_run).",
    });
  });

  it("a run that used its last step and left its output completed: the limit didn't stop anything it owed", () => {
    expect(endingOf({ hitStepLimit: true, missing: null })).toEqual(COMPLETED);
  });

  it("a run that left what it owes completed, whatever stopped it after: a morning run past its close-out that then timed out", () => {
    expect(endingOf({ timedOut: true, error: "Agent timed out after 770s", missing: null })).toEqual(COMPLETED);
    expect(endingOf({ error: "the model is down", missing: null })).toEqual(COMPLETED);
    expect(endingOf({ repeatRefusal: "edit_triggers refused three times", missing: null })).toEqual(COMPLETED);
  });

  it("without its output, the reason is what stopped it: the repeat guard", () => {
    expect(endingOf({ repeatRefusal: "edit_triggers refused three times: no such trigger", missing: "No note on NVDA." })).toEqual({
      failed: "repeat_refusal",
      note: "edit_triggers refused three times: no such trigger",
    });
  });

  it("without its output, the reason is what stopped it: an error, with its message as the line", () => {
    expect(endingOf({ error: "the model is down", missing: "No note on NVDA." })).toEqual({ failed: "error", note: "the model is down" });
  });

  it("without its output, a timeout comes first, with what was thrown as its line, else what was missing", () => {
    expect(endingOf({ timedOut: true, error: "Agent timed out after 770s", missing: "x" })).toEqual({ failed: "timeout", note: "Agent timed out after 770s" });
    expect(endingOf({ timedOut: true, error: "boom", repeatRefusal: "r", hitStepLimit: true, missing: "x" }).failed).toBe("timeout");
    expect(endingOf({ timedOut: true, missing: "It stopped before its close-out (complete_run)." })).toEqual({ failed: "timeout", note: "It stopped before its close-out (complete_run)." });
  });
});

describe("the facts a runner reads", () => {
  it("hitStepLimit: the loop ran its last allowed step", () => {
    expect(hitStepLimit(new Array(15), 15)).toBe(true);
    expect(hitStepLimit(new Array(14), 15)).toBe(false);
    expect(hitStepLimit(new Array(15), undefined)).toBe(false);
  });

  it("isTimeout: an abort or a timed-out call", () => {
    const abort = new Error("This operation was aborted");
    expect(isTimeout(abort)).toBe(true);
    const signal = new Error("The operation was aborted due to timeout");
    signal.name = "TimeoutError";
    expect(isTimeout(signal)).toBe(true);
    // A database pool's wait is an error, not the run's time budget.
    expect(isTimeout(new Error("Timed out fetching a new connection from the connection pool"))).toBe(false);
    expect(isTimeout(new Error("rate limit"))).toBe(false);
    expect(isTimeout("timed out")).toBe(false);
  });

  it("refusedCloseOut: complete_run's last answer, when it was a refusal", () => {
    const call = (ok: boolean, summary: string) => ({ toolResults: [{ toolName: "complete_run", output: { summary, data: { ok } } }] });
    expect(refusedCloseOut([call(false, "complete_run refused: NVDA unanswered")])).toBe("complete_run refused: NVDA unanswered");
    expect(refusedCloseOut([call(false, "refused"), call(true, "done")])).toBeNull();
    expect(refusedCloseOut([])).toBeNull();
  });
});

describe("failedEnding: what the run page and the Runs list say", () => {
  it("a failed run with a reason reads its label and its line", () => {
    expect(failedEnding({ status: "FAILED", endReason: "missing_output", endNote: "No note on NVDA." })).toEqual({ title: "Ended without its output", note: "No note on NVDA." });
  });

  it("a completed run, or a failed one from before reasons were kept, has none", () => {
    expect(failedEnding({ status: "COMPLETE", endReason: null, endNote: null })).toBeNull();
    expect(failedEnding({ status: "FAILED", endReason: null, endNote: null })).toBeNull();
  });

  it("a run still open past every run's time limit reads as timed out, before the job writes it: a page only reads", () => {
    const now = Date.parse("2026-12-04T15:30:00Z");
    const open = { status: "RUNNING", startedAt: new Date(now - STALE_AFTER_MS - 1000), endReason: null, endNote: null };
    const young = { ...open, startedAt: new Date(now - STALE_AFTER_MS + 1000) };
    expect(leftOpen(open, now)).toBe(true);
    expect(failedEnding(open, now)).toEqual({ title: "Timed out", note: STALE_NOTE });
    expect(leftOpen(young, now)).toBe(false);
    expect(failedEnding(young, now)).toBeNull();
    expect(leftOpen({ ...open, status: "COMPLETE" }, now)).toBe(false);
  });

  it("a run waiting to start (a Writer in its job's queue) has an hour from when it was sent, not 15 minutes", () => {
    const now = Date.parse("2026-12-04T15:30:00Z");
    const waiting = { status: "PENDING", startedAt: new Date(now - 20 * 60_000), endReason: null, endNote: null };
    const never = { ...waiting, startedAt: new Date(now - WAIT_LIMIT_MS - 1000) };
    expect(leftOpen(waiting, now)).toBe(false);
    expect(failedEnding(waiting, now)).toBeNull();
    expect(leftOpen(never, now)).toBe(true);
    expect(failedEnding(never, now)).toEqual({ title: "Timed out", note: WAIT_NOTE });
  });
});
