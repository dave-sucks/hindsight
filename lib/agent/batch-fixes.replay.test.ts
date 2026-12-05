/**
 * batch-fixes.replay.test.ts — DAV-332 and DAV-329, each through the real
 * entry point, each from a shape that exists on the book. DAV-328's halving
 * into a dated event went with sizing by risk (g-sizing-ways, Dec 4, 2026):
 * the Before an event playbook's rules say it buys half.
 */
import { replayWorkList } from "@/lib/replay/replay";
import {
  thesisRow,
  REPLAY_ANALYST_ID,
  REPLAY_RUN_ID,
} from "@/lib/replay";
import type { Trigger } from "@/lib/agent/triggers/types";

// ── DAV-332 ───────────────────────────────────────────────────────────────

describe("DAV-332 — a work-list check that could not run never passes the run", () => {
  it("the check fails closed: nothing passes as answered, the run stays open, and it says so on the run", async () => {
    // The production crash was an audit read that came back empty-handed.
    // Here the loader's activity read fails: whatever the cause, the point
    // is that the open fires could not be checked.
    const { owed, failed, missing, db } = await replayWorkList({
      seed: {
        researchRun: [
          {
            id: REPLAY_RUN_ID,
            status: "RUNNING",
            mode: "MORNING_PLAN",
            agentConfigId: REPLAY_ANALYST_ID,
            parameters: {},
            startedAt: new Date(),
            completedAt: null,
          },
        ],
        runEvent: [
          {
            id: "ev",
            runId: REPLAY_RUN_ID,
            type: "run_summary",
            title: "Run summary",
            message: "Reviewed the book.",
            payload: {},
            createdAt: new Date(),
          },
        ],
        thesis: [thesisRow({ id: "t1", ticker: "AAA", status: "HOLDING" })],
      },
      quotes: { AAA: 91 },
      mocks: {
        "@/lib/agent/work-inputs": () => {
          const real = jest.requireActual("@/lib/agent/work-inputs") as typeof import("@/lib/agent/work-inputs");
          return { ...real, loadWorkInputs: async (...a: Parameters<typeof real.loadWorkInputs>) => ({ ...(await real.loadWorkInputs(...a)), activityFailed: true }) };
        },
      },
    });

    // Was COMPLETE before DAV-332 — every obligation skipped in silence.
    expect(db.store.researchRun[0].status).toBe("RUNNING");
    expect(owed).toEqual([]);
    expect(failed).toMatch(/activity read failed/);
    // The run's ending names it, so the runner ends the run FAILED.
    expect(missing).toMatch(/work-list check did not run/);
    expect(
      (db.store.runEvent as Array<{ type: string }>).some((e) => e.type === "work_list_check_failed"),
    ).toBe(true);
  });
});

// ── DAV-329 ───────────────────────────────────────────────────────────────

