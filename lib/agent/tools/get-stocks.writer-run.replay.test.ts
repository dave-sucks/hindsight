/**
 * get-stocks.writer-run.replay.test.ts — the newest writer run on a stock
 * reaches the row, and the row's words say a missing or failed write-up
 * (step 12, part 1). Nothing silent: in the 30 days to 2026-10-09, 42 writer
 * runs started and 31 completed, and a failed one left no mark on its stock.
 *
 * Through the real get_stocks execute against the doubled database, then the
 * one row builder, as the research-line test does. At a row's depth every
 * stock carries its thesis beside its table line, whether its row names a
 * situation or none; the fact rides on both.
 */
import { replayTool, thesisRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";

/** get-theses's pure row builder, loaded without a database. */
async function rowForModel(row: Record<string, unknown>, size: "row" | "full"): Promise<string | Record<string, unknown>> {
  let out: string | Record<string, unknown> = "";
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    out = (await import("@/lib/agent/row-for-model")).rowForModel(row, { depth: size });
  });
  return out;
}

const DAY = 86_400_000;
const NOW = new Date("2026-10-09T13:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const SEED_ID = "cmum2tf9m000d04jfv0szuiap";

/** A seed as the chat mints one: no view, no claim, a wake and a 45-day clock (MA's shape, 2026-09-29). `createdAgo` decides whether the clock is due. */
const seed = (createdAgo: number) =>
  thesisRow({
    id: SEED_ID, ticker: "MA", status: "WATCHING", direction: null, horizon: "COMPOUNDER", setupId: null,
    coreBelief: null, keyAssumptions: [], invalidationConds: [], bullCase: null, bearCase: null, scoring: null, conviction: null, convictionRationale: null,
    entryPrice: null, targetPrice: null, stopLoss: null, researchUpdatedAt: null, createdAt: ago(createdAgo), lastReviewedAt: null,
    triggers: [
      { id: "wake", action: "REVIEW", source: "AGENT", predicate: { watch: "strength", value: 0, settings: { window: "6M" } }, rationale: "r"},
      { id: "clock", action: "REVIEW", source: "AGENT", predicate: { watch: "repeat", value: 45 }, rationale: "r"},
    ],
  });

const writerRun = (id: string, status: string, startedAt: Date, parameters: Record<string, unknown>): Row => ({
  id, mode: "THESIS_WRITER", status, startedAt, completedAt: status === "RUNNING" ? null : startedAt, agentConfigId: REPLAY_ANALYST_ID, parameters, createdAt: startedAt,
});

type Read = { data: { stocks?: { rows?: Array<{ id?: string; situations: string[]; thesis?: Record<string, unknown> }> } } };

async function read(createdAgo: number, researchRun: Row[]): Promise<{ row: Record<string, unknown>; listed: boolean }> {
  const { result, crashed } = await replayTool("get-stocks", "getStocks", {
    seed: { thesis: [seed(createdAgo)], researchRun } as never,
    args: { limit: 50, detail: "row" },
    ctx: { runMode: "MORNING_PLAN" },
    quotes: { MA: 560 },
  });
  if (crashed) throw new Error(`get_stocks crashed: ${JSON.stringify(result).slice(0, 1500)}`);
  const data = (result as unknown as Read).data;
  // The read's one list: the seed's table row, with its thesis beside it; on the list = its row names a situation.
  const line = (data.stocks?.rows ?? []).find((r) => r.id === SEED_ID);
  if (!line?.thesis) throw new Error("the seed is not on the read");
  return { row: line.thesis, listed: line.situations.length > 0 };
}

describe("the newest writer run on a stock, on its row", () => {
  beforeAll(() => jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask", "hrtime", "performance"] }));
  afterAll(() => jest.useRealTimers());

  const failedNewer = () => [
    writerRun("w_old", "COMPLETE", ago(9), { thesisId: SEED_ID, ticker: "MA", mode: "refresh" }),
    writerRun("w_new", "FAILED", ago(2), { existingThesisId: SEED_ID, ticker: "MA", mode: "refresh", error: "model produced no submit_thesis call" }),
    writerRun("w_other", "FAILED", ago(1), { existingThesisId: "someone_else", ticker: "V", mode: "refresh" }),
  ];

  it("a watch with no view whose clock came due is still in no situation: code sends it to the Writer, and its row by name says the write-up failed and when", async () => {
    const { row, listed } = await read(50, failedNewer());
    expect(listed).toBe(false);
    expect(row.writerRun).toEqual({ status: "FAILED", startedAt: ago(2).toISOString() });
    const full = (await rowForModel(row, "full")) as Record<string, unknown>;
    expect(full.stock).toBe("MA · watch · no view · none");
    expect(full.research).toBe("No write-up yet; the last write-up failed 2026-10-07.");
  });

  it("a seed not yet due: in no situation, with the failed write-up and its date", async () => {
    const { row, listed } = await read(5, failedNewer());
    expect(listed).toBe(false);
    expect(row.writerRun).toEqual({ status: "FAILED", startedAt: ago(2).toISOString() });
  });

  it("no writer run at all: no write-up yet, on the line and on the row", async () => {
    const quiet = await read(5, []);
    expect(quiet.row.writerRun).toBeNull();
    const due = await read(50, []);
    expect(((await rowForModel(due.row, "full")) as Record<string, unknown>).research).toBe("No write-up yet.");
  });

  it("a completed run newer than the failed one: the failure is not said", async () => {
    const { row } = await read(5, [
      writerRun("w_fail", "FAILED", ago(3), { existingThesisId: SEED_ID, ticker: "MA", mode: "refresh" }),
      writerRun("w_ok", "COMPLETE", ago(1), { existingThesisId: SEED_ID, thesisId: SEED_ID, ticker: "MA", mode: "refresh" }),
    ]);
    expect(row.writerRun).toEqual({ status: "COMPLETE", startedAt: ago(1).toISOString() });
  });
});
