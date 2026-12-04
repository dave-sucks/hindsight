/**
 * batch-fixes.replay.test.ts — DAV-332 and DAV-329, each through the real
 * entry point, each from a shape that exists on the book. DAV-328's halving
 * into a dated event went with sizing by risk (g-sizing-ways, Dec 4, 2026):
 * the Before an event playbook's rules say it buys half.
 */
import {
  replayTool,
  prismaDouble,
  thesisRow,
  REPLAY_ANALYST_ID,
  REPLAY_RUN_ID,
} from "@/lib/replay";
import type { Trigger } from "@/lib/agent/triggers/types";

// ── DAV-332 ───────────────────────────────────────────────────────────────

describe("DAV-332 — a crashed preflight no longer completes the run", () => {
  it("the checks throw, the run stays open, and it says so on the run", async () => {
    // The production crash was an audit read that came back empty-handed.
    // Here the loader's activity read fails: whatever the cause, the point
    // is that the open fires could not be checked.
    const { result, db } = await replayTool("complete-run", "completeRun", {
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
      args: {},
      quotes: { AAA: 91 },
      mocks: {
        "@/lib/agent/work-inputs": () => {
          const real = jest.requireActual("@/lib/agent/work-inputs") as typeof import("@/lib/agent/work-inputs");
          return { ...real, loadWorkInputs: async (...a: Parameters<typeof real.loadWorkInputs>) => ({ ...(await real.loadWorkInputs(...a)), activityFailed: true }) };
        },
      },
    });

    // Was COMPLETE before this change — every obligation skipped in silence.
    expect(db.store.researchRun[0].status).toBe("RUNNING");
    expect(result.summary).toMatch(/refused/i);
    expect(
      (db.store.runEvent as Array<{ type: string }>).some(
        (e) => e.type === "complete_run_preflight_failed",
      ),
    ).toBe(true);
  });
});

describe("DAV-332 — a run that owes no checks still completes", () => {
  it("a podcast segment run whose first write fails is completed by the second, as before", async () => {
    // A podcast segment skips the preflight by design. Nothing was owed, so
    // nothing was skipped: when the close-out line ("Run complete", which the
    // runner reads to end the run) fails once on a dropped connection, the
    // second try must still land, and the run must not say its checks "did
    // not run".
    const db = prismaDouble({
      researchRun: [
        {
          id: REPLAY_RUN_ID,
          status: "RUNNING",
          mode: "PODCAST_SEGMENT",
          agentConfigId: null,
          parameters: {},
          startedAt: new Date(),
          completedAt: null,
        },
      ],
    });
    const events = (db as unknown as { runEvent: { create: (a: { data: { type: string } }) => Promise<unknown> } }).runEvent;
    const realCreate = events.create;
    let calls = 0;
    events.create = async (a: { data: { type: string } }) => {
      if (a.data.type === "run_complete") {
        calls += 1;
        if (calls === 1) throw new Error("connection reset");
      }
      return realCreate(a);
    };

    const { result } = await replayTool("complete-run", "completeRun", {
      ctx: { analystId: undefined, podcastSegmentId: "segment_replay" },
      args: {},
      mocks: { "@/lib/prisma": () => ({ prisma: db }) },
    });

    expect(calls).toBe(2);
    expect((db.store.runEvent as Array<{ type: string }>).some((e) => e.type === "run_complete")).toBe(true);
    expect(String((result as { summary?: string }).summary ?? "")).not.toMatch(/checks could not run/i);
    expect(
      (db.store.runEvent as Array<{ type: string }>).some((e) => e.type === "complete_run_preflight_failed"),
    ).toBe(false);
  });
});

// ── DAV-329 ───────────────────────────────────────────────────────────────

