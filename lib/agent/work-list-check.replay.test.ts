/**
 * work-list-check.replay.test.ts — the check that decides whether a morning
 * run still owes its work list, run for real against real rows (DAV-311).
 *
 * The check is the highest-stakes gate in the system by blast radius: it is
 * the last thing between a run that did nothing and a run recorded as
 * COMPLETE. The runner does it when the model stops (expert review 5.3-5);
 * the finish tool it used to live in (complete_run) is gone.
 *
 * Only the database and the quote vendor are doubled. The check is that every
 * stock on the work list got its note or its trade
 * (work-list-check.listed-work.replay.test.ts).
 */
import { replayWorkList } from "@/lib/replay/replay";
import {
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

describe("the work-list check runs for real", () => {
  it("a run with no stocks owes nothing, and writes nothing on the run", async () => {
    const { owed, failed, missing, message, db } = await replayWorkList({
      seed: { researchRun: [runRow()], thesis: [], runEvent: [] },
    });
    expect(failed).toBeNull();
    expect(owed).toEqual([]);
    expect(missing).toBeNull();
    expect(message).toBeNull();
    // No "briefing skipped" line on the run (expert review 4.5-1).
    expect((db.store.runEvent as Array<{ type: string }>).some((e) => e.type === "briefing_generated")).toBe(false);
  });

  it("a run that answered its stock owes nothing", async () => {
    const { owed, failed, missing, db } = await replayWorkList({
      seed: {
        researchRun: [runRow()],
        thesis: [thesisRow({ id: "t1", ticker: "AAA" })],
        thesisUpdate: [thesisUpdateRow({ thesisId: "t1", runId: REPLAY_RUN_ID })],
      },
      quotes: { AAA: 101 },
    });

    // Without this the next assertions pass on a check that never ran.
    expect(failed).toBeNull();
    expect(owed).toEqual([]);
    expect(missing).toBeNull();
    // The check never writes the status: the runner does, once, when the run
    // stops (endRun, lib/agent/run-end.ts). ADI and HPE, Nov 24: the old
    // finish tool marked each trigger run COMPLETE, then the run's own end
    // marked it FAILED for having no note.
    expect(db.store.researchRun[0].status).toBe("RUNNING");
  });
});
