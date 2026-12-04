/**
 * How a run ended (lib/agent/run-end.ts): one rule for every kind of run,
 * the shape agent frameworks share (a status, a short reason, one line).
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { COMPLETED, endingOf, hitStepLimit, isTimeout, refusedCloseOut } from "./run-end";
import { failedEnding } from "@/lib/runs/ending";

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

  it("the repeat guard's stop fails the run even with its output there: it was cut off", () => {
    expect(endingOf({ repeatRefusal: "edit_triggers refused three times: no such trigger", missing: null })).toEqual({
      failed: "repeat_refusal",
      note: "edit_triggers refused three times: no such trigger",
    });
  });

  it("a run that threw ended there, whatever it saved", () => {
    expect(endingOf({ error: "the model is down", missing: null })).toEqual({ failed: "error", note: "the model is down" });
  });

  it("a timeout is its own ending, with what was thrown as its line", () => {
    expect(endingOf({ timedOut: true, error: "Agent timed out after 770s", missing: "x" })).toEqual({ failed: "timeout", note: "Agent timed out after 770s" });
    expect(endingOf({ timedOut: true, missing: null })).toEqual({ failed: "timeout", note: "The run ran past its time budget." });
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
    expect(isTimeout(new Error("Request timed out"))).toBe(true);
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
});
