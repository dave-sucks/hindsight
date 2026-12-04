/**
 * complete-run.replay.test.ts — the preflight that decides whether a run may
 * finish, through its real execute (DAV-311).
 *
 * `complete_run` had no test through its entry point. Its preflight is the
 * highest-stakes gate in the system by blast radius: it is the last thing
 * between a run that did nothing and a run recorded as COMPLETE. It is also
 * pure reachability — a stack of checks that only fire if the ones above
 * them let the call through, which is the shape that has gone dead four times.
 *
 * Every case runs the real preflight against real rows. Only the database and
 * the quote vendor are doubled. The run summary and its action-word check
 * are gone (expert review 4.5-5): the check is that every stock on the work
 * list got its note or its trade (complete-run.listed-work.replay.test.ts).
 */
import {
  replayTool,
  thesisRow,
  thesisUpdateRow,
  REPLAY_ANALYST_ID,
  REPLAY_RUN_ID,
} from "@/lib/replay";

const runRow = (over: Record<string, unknown> = {}) => ({
  id: REPLAY_RUN_ID,
  status: "RUNNING",
  mode: "MORNING_PLAN",
  agentConfigId: REPLAY_ANALYST_ID,
  parameters: {},
  startedAt: new Date(),
  completedAt: null,
  ...over,
});

describe("complete_run's preflight runs for real", () => {
  it("a run owes no form: with every stock answered, it closes out without a summary", async () => {
    const { result, db, crashed } = await replayTool("complete-run", "completeRun", {
      seed: { researchRun: [runRow()], thesis: [], runEvent: [] },
      args: {},
    });
    expect(crashed).toBe(false);
    expect(result.summary).not.toMatch(/refused/i);
    expect((db.store.runEvent as Array<{ type: string }>).some((e) => e.type === "run_complete")).toBe(true);
    // No "briefing skipped" line on the run (expert review 4.5-1).
    expect((db.store.runEvent as Array<{ type: string }>).some((e) => e.type === "briefing_generated")).toBe(false);
  });

  it("a run that answered its stock is allowed to finish", async () => {
    const { result, db, crashed } = await replayTool("complete-run", "completeRun", {
      seed: {
        researchRun: [runRow()],
        thesis: [thesisRow({ id: "t1", ticker: "AAA" })],
        thesisUpdate: [thesisUpdateRow({ thesisId: "t1", runId: REPLAY_RUN_ID })],
      },
      args: {},
      quotes: { AAA: 101 },
    });

    // Without this the next two assertions both pass on a crash: the tool
    // catches its own exception.
    expect(crashed).toBe(false);
    expect(result.summary).not.toMatch(/failed/i);
    expect(result.summary).not.toMatch(/refused/i);
    // The close-out passed: "Run complete" is in its log, and the runner ends the run COMPLETE (endRun, lib/agent/run-end.ts).
    expect((db.store.runEvent as Array<{ type: string }>).some((e) => e.type === "run_complete")).toBe(true);
    // The tool never writes the status: the runner does, once, when the run
    // stops. ADI and HPE, Nov 24: complete_run marked each trigger run
    // COMPLETE, then the run's own end marked it FAILED for having no note.
    expect(db.store.researchRun[0].status).toBe("RUNNING");
  });

  it("an unscoped run skips the preflight — there is no book to check", async () => {
    const { result, crashed } = await replayTool("complete-run", "completeRun", {
      seed: { researchRun: [runRow({ agentConfigId: null })] },
      args: {},
      ctx: { analystId: undefined },
    });
    expect(crashed).toBe(false);
    expect(result.summary).not.toMatch(/refused/i);
  });
});
