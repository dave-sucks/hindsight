/**
 * Runs left open — every 5 minutes, around the clock.
 *
 * A run's own job ends it when it stops (endRun, lib/agent/run-end.ts). One
 * whose process was killed never does, so this job ends it by the one rule,
 * endStaleRuns: still open 15 minutes after it started, it timed out. If it
 * does report later, its own ending replaces that guess.
 *
 * The clock owns this, not a page: a page shows a run, it never ends one.
 */
import { inngest } from "@/lib/inngest/client";
import { endStaleRuns } from "@/lib/agent/run-end";

export const endStaleRunsJob = inngest.createFunction(
  { id: "end-stale-runs", name: "Runs left open", retries: 0 },
  { cron: "*/5 * * * *" },
  async ({ step }) => ({ ended: await step.run("end-stale-runs", () => endStaleRuns({})) }),
);
