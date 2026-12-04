/**
 * The chat hears why a writer failed (2026-09-24).
 *
 * Five writers were dispatched from the discovery chat; IBRX, BBIO and DYN
 * died in the writer and CORT timed out. The chat had said "all five
 * dispatched" and moved on, and wait_for_thesis_refresh — the only tool that
 * could have told it — said "refresh FAILED" with no reason, and described
 * itself as a refresh-only tool. Rows are the real IBRX and CORT child runs,
 * with the ending and reason a run has kept since the run endings (#1230):
 * the reply gives the run's own words, the ones its run page shows, and a
 * run still going reads "still working" (expert review 4.5-7).
 */
import { replayTool, REPLAY_RUN_ID } from "@/lib/replay";

const ibrx = {
  id: "cmugfung5000504jtclq53vki", mode: "THESIS_WRITER", status: "FAILED", parentRunId: REPLAY_RUN_ID,
  endReason: "missing_output", endNote: "It ended without saving a thesis: submit_thesis never passed validation (1 attempt).",
  parameters: { ticker: "IBRX", mode: "mint", agentSteps: 1, submitAttempts: 1, error: "submit_thesis never passed validation (1 attempt)" },
};
const cort = {
  id: "cmugfuqks000604jtv9qm1ja3", mode: "THESIS_WRITER", status: "FAILED", parentRunId: REPLAY_RUN_ID,
  endReason: "timeout", endNote: null,
  parameters: { ticker: "CORT", mode: "mint", agentSteps: 0, error: "The operation was aborted due to timeout" },
};
const running = { id: "child_running", mode: "THESIS_WRITER", status: "RUNNING", startedAt: new Date(), parentRunId: REPLAY_RUN_ID, parameters: { ticker: "BBIO", mode: "mint" } };

describe("wait_for_thesis_refresh with timeout_seconds: 0 — a status check, with the reason", () => {
  it("IBRX: FAILED, with how the run ended and its reason, in the summary and the data", async () => {
    // The tool reports the CHILD's failure in the refusal shape (status
    // FAILED), so the harness reads it as refused; that is the report, not
    // a gate on this call. Assert the report.
    const { result } = await replayTool("wait-for-thesis-refresh", "waitForThesisRefresh", {
      seed: { researchRun: [ibrx] },
      args: { child_run_id: ibrx.id, timeout_seconds: 0 },
    });
    expect(result.summary).toBe("Writer FAILED for IBRX: Ended without its output: It ended without saving a thesis: submit_thesis never passed validation (1 attempt).");
    expect(result.data?.status).toBe("FAILED");
    expect(result.data?.reason).toBe("Ended without its output: It ended without saving a thesis: submit_thesis never passed validation (1 attempt).");
  });

  it("CORT: the timeout is named as its ending", async () => {
    const { result } = await replayTool("wait-for-thesis-refresh", "waitForThesisRefresh", {
      seed: { researchRun: [cort] },
      args: { child_run_id: cort.id, timeout_seconds: 0 },
    });
    expect(result.data?.reason).toBe("Timed out");
  });

  it("a run from before reasons were kept says it has none, instead of guessing one from its log", async () => {
    const { result } = await replayTool("wait-for-thesis-refresh", "waitForThesisRefresh", {
      seed: {
        researchRun: [{ ...ibrx, id: "child_x", endReason: null, endNote: null, parameters: { ticker: "DYN", mode: "mint" } }],
        runEvent: [{ id: "e1", runId: "child_x", type: "run_failed", title: "Thesis-writer did not produce a thesis", message: "persist phase failed: boom", createdAt: new Date() }],
      },
      args: { child_run_id: "child_x", timeout_seconds: 0 },
    });
    expect(result.data?.reason).toBe("Failed, with no reason saved");
  });

  it("a failed run with a saved note but no ending kind still gives its note", async () => {
    const { result } = await replayTool("wait-for-thesis-refresh", "waitForThesisRefresh", {
      seed: { researchRun: [{ ...ibrx, id: "child_n", endReason: null, endNote: "it ended without saving a thesis", parameters: { ticker: "DYN", mode: "mint" } }] },
      args: { child_run_id: "child_n", timeout_seconds: 0 },
    });
    expect(result.data?.reason).toBe("Failed: it ended without saving a thesis");
  });

  it("a run left open past its limit reads as timed out, the way its run page shows it", async () => {
    const stale = { ...running, id: "child_stale", startedAt: new Date(Date.now() - 20 * 60 * 1000) };
    const { result } = await replayTool("wait-for-thesis-refresh", "waitForThesisRefresh", {
      seed: { researchRun: [stale] },
      args: { child_run_id: stale.id, timeout_seconds: 0 },
    });
    expect(result.data?.status).toBe("FAILED");
    expect(String(result.data?.reason)).toMatch(/^Timed out: Still open 15 minutes/);
  });

  it("still running: answers at once instead of waiting", async () => {
    const t0 = Date.now();
    const { result } = await replayTool("wait-for-thesis-refresh", "waitForThesisRefresh", {
      seed: { researchRun: [running] },
      args: { child_run_id: running.id, timeout_seconds: 0 },
    });
    expect(Date.now() - t0).toBeLessThan(1500);
    expect(result.data?.status).toBe("STILL_WORKING");
    expect(result.summary).toContain("still working (running)");
    expect(String(result.data?.note)).toContain("still working (running)");
  });

  it("still waiting in the Writer job's queue: says it hasn't started", async () => {
    const waiting = { ...running, id: "child_waiting", status: "PENDING" };
    const { result } = await replayTool("wait-for-thesis-refresh", "waitForThesisRefresh", {
      seed: { researchRun: [waiting] },
      args: { child_run_id: waiting.id, timeout_seconds: 0 },
    });
    expect(result.data?.status).toBe("STILL_WORKING");
    expect(result.summary).toContain("still working (waiting to start)");
    expect(String(result.data?.note)).toContain("waiting to start");
  });
});
