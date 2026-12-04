/**
 * The one rule for a run that never ended (endStaleRuns, lib/agent/run-end.ts):
 * running past every run's time limit, or waiting an hour and never picked
 * up, a run timed out; if a running one reports later, its own ending
 * replaces that guess. A Writer's clock starts when it starts
 * (startWaitingRun), not when it was sent. A chat is never touched.
 */
import { prismaDouble } from "@/lib/replay";

const db = prismaDouble();
jest.mock("@/lib/prisma", () => ({ prisma: db }));

import { CHAT_STATUS, STALE_AFTER_MS, STALE_ENDING, WAIT_ENDING, WAIT_LIMIT_MS, endRun, endStaleRuns, endingOf, startWaitingRun } from "./run-end";

const NOW = new Date("2026-12-04T15:30:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const run = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  status: "RUNNING",
  mode: "THESIS_WRITER",
  source: "AGENT",
  accountId: "acct",
  agentConfigId: "analyst_1",
  parameters: {},
  startedAt: ago(STALE_AFTER_MS + 60_000),
  completedAt: null,
  endReason: null,
  endNote: null,
  ...over,
});
const rows = () => db.store.researchRun as Array<Record<string, unknown>>;
const failLines = () => (db.store.runEvent as Array<{ runId: string; type: string; title: string }>).filter((e) => e.type === "run_failed");

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate"] });
  db.store.researchRun = [];
  db.store.runEvent = [];
});
afterEach(() => jest.useRealTimers());

describe("endStaleRuns: a run open past every run's time limit timed out", () => {
  it("ends the run with the timeout reason and its line, and says so in its log", async () => {
    db.store.researchRun = [run("stuck")];

    expect(await endStaleRuns({ agentConfigId: "analyst_1" })).toBe(1);

    expect(rows()[0]).toMatchObject({ status: "FAILED", endReason: "timeout", endNote: STALE_ENDING.failed && STALE_ENDING.note });
    expect(failLines()).toEqual([expect.objectContaining({ runId: "stuck", title: "Timed out" })]);
  });

  it("leaves a run still inside its time limit, and one that already ended", async () => {
    db.store.researchRun = [run("young", { startedAt: ago(STALE_AFTER_MS - 60_000) }), run("done", { status: "COMPLETE" })];

    expect(await endStaleRuns({ agentConfigId: "analyst_1" })).toBe(0);

    expect(rows().map((r) => r.status)).toEqual(["RUNNING", "COMPLETE"]);
    expect(failLines()).toEqual([]);
  });

  it("only the runs it was asked about", async () => {
    db.store.researchRun = [run("mine"), run("other", { agentConfigId: "analyst_2" })];

    await endStaleRuns({ agentConfigId: "analyst_1" });

    expect(rows().map((r) => r.status)).toEqual(["FAILED", "RUNNING"]);
  });

  it("never a chat: it is written once and never as running", async () => {
    db.store.researchRun = [run("chat", { mode: "PRINCIPAL_CHAT", status: CHAT_STATUS, startedAt: ago(10 * STALE_AFTER_MS) })];

    expect(await endStaleRuns({ accountId: "acct" })).toBe(0);
    expect(rows()[0].status).toBe(CHAT_STATUS);
  });
});

describe("a Writer's 15 minutes start when it starts, not when it was sent", () => {
  it("a Writer waiting in the job's queue 20 minutes is not timed out; started, its clock is from now, and it ends COMPLETE", async () => {
    db.store.researchRun = [run("queued", { status: "PENDING", startedAt: ago(20 * 60_000) })];

    expect(await endStaleRuns({})).toBe(0);
    expect(rows()[0].status).toBe("PENDING");

    expect(await startWaitingRun("queued")).toBe(true);
    expect(rows()[0]).toMatchObject({ status: "RUNNING", startedAt: NOW });

    jest.setSystemTime(new Date(NOW.getTime() + 6 * 60_000));
    expect(await endStaleRuns({})).toBe(0);
    expect(await endRun("queued", endingOf({ missing: null }))).toBe(true);
    expect(rows()[0]).toMatchObject({ status: "COMPLETE", endReason: null, endNote: null });
    expect(failLines()).toEqual([]);
  });

  it("a Writer still waiting an hour after it was sent was never picked up: it timed out, and doesn't start late", async () => {
    db.store.researchRun = [run("never", { status: "PENDING", startedAt: ago(WAIT_LIMIT_MS + 60_000) }), run("waiting", { status: "PENDING", startedAt: ago(WAIT_LIMIT_MS - 60_000) })];

    expect(await endStaleRuns({})).toBe(1);

    expect(rows().map((r) => [r.id, r.status, r.endReason, r.endNote])).toEqual([
      ["never", "FAILED", "timeout", WAIT_ENDING.failed && WAIT_ENDING.note],
      ["waiting", "PENDING", null, null],
    ]);
    expect(failLines()).toEqual([expect.objectContaining({ runId: "never", title: "Timed out" })]);
    expect(await startWaitingRun("never")).toBe(false);
    expect(rows()[0].status).toBe("FAILED");
  });

  it("a run made RUNNING before it was sent (from before this) just runs", async () => {
    db.store.researchRun = [run("old", { startedAt: ago(60_000) })];

    expect(await startWaitingRun("old")).toBe(true);
    expect(rows()[0]).toMatchObject({ status: "RUNNING", startedAt: ago(60_000) });
  });
});

describe("a late ending replaces the timeout guess", () => {
  it("a run retried past the limit that then leaves its output ends COMPLETE", async () => {
    db.store.researchRun = [run("retried")];
    await endStaleRuns({ id: "retried" });

    expect(await endRun("retried", endingOf({ missing: null }))).toBe(true);

    expect(rows()[0]).toMatchObject({ status: "COMPLETE", endReason: null, endNote: null });
  });

  it("a run's own timeout, or any other ending, stays: a run ends once", async () => {
    db.store.researchRun = [run("own_timeout"), run("failed", { status: "FAILED", endReason: "missing_output", endNote: "No note on NVDA." })];
    await endRun("own_timeout", endingOf({ timedOut: true, error: "Agent timed out after 770s", missing: "No note on NVDA." }));

    expect(await endRun("own_timeout", endingOf({ missing: null }))).toBe(false);
    expect(await endRun("failed", endingOf({ missing: null }))).toBe(false);

    expect(rows().map((r) => [r.status, r.endReason])).toEqual([["FAILED", "timeout"], ["FAILED", "missing_output"]]);
  });
});
