/**
 * The morning read lists a review on the price as true now exactly when the five-minute check would
 * fire it (2026-11-17): it holds, and it has not fired since a close last found it false. Only a sale
 * stays on the list after it fired.
 *
 * MU, Wednesday 2026-11-04 at 8:00 ET, the morning read (get_theses) with MU at Tuesday's $855.10 close,
 * under its "Review if below $878", last fired Nov 2; no close has been above $878 since. Rows in
 * lib/agent/__fixtures__/review-fires-2026-11.json (the review, MU's Nov 2 Activity, the closes).
 */
import raw from "@/lib/agent/__fixtures__/review-fires-2026-11.json";
import { replayTool, thesisRow, positionRow, agentConfigRow, accountRow, REPLAY_ACCOUNT_ID } from "@/lib/replay";

type Row = Record<string, unknown> & { id: string; timestamp: string; runId: string | null; runMode: string | null };
const fx = raw as unknown as {
  mu: {
    thesis: Record<string, unknown> & { id: string; createdAt: string };
    analyst: { id: string; name: string };
    position: { avgCost: number; openedAt: string };
    review: Record<string, unknown> & { id: string };
    closes: Record<string, number>;
    nov2: { rows: Row[] };
  };
};
const [MORNING_LINE, NOV2_FIRE, TRIGGER_RUN_LINE] = fx.mu.nov2.rows;
const WEDNESDAY_8AM = new Date("2026-11-04T13:00:00Z");
const FAKE = ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] as const;

/** MU in the morning read, with these Activity rows. */
async function morningRead(rows: Row[], falseAtCloseAt?: string) {
  const review = { ...fx.mu.review, lastFiredAt: NOV2_FIRE.timestamp, ...(falseAtCloseAt ? { falseAtCloseAt } : {}) };
  const lastAnswer = rows.filter((r) => r.runId).at(-1)!;
  jest.useFakeTimers({ now: WEDNESDAY_8AM, doNotFake: [...FAKE] });
  try {
    const { result } = await replayTool("get-theses", "getTheses", {
      seed: {
        thesis: [
          thesisRow({
            ...fx.mu.thesis,
            createdAt: new Date(fx.mu.thesis.createdAt),
            lastReviewedAt: new Date(lastAnswer.timestamp),
            // A working floor under the price, so the review is the only question (a holding with none is a floor to fix, 3.5-1).
            triggers: [review, { id: "mu-floor", action: "EXIT", predicate: { watch: "price", is: "below", value: 840 }, rationale: "floor", source: "AGENT" }],
            researchRun: { agentConfigId: fx.mu.analyst.id, agentConfig: { name: fx.mu.analyst.name, setupIds: [], enabled: true } },
          }),
        ],
        position: [positionRow({ analystId: fx.mu.analyst.id, symbol: "MU", quantity: 2, avgCost: fx.mu.position.avgCost, peakPrice: fx.mu.position.avgCost, openedAt: new Date(fx.mu.position.openedAt) })],
        agentConfig: [agentConfigRow({ id: fx.mu.analyst.id, accountId: REPLAY_ACCOUNT_ID, triggers: [], enabled: true })],
        account: [accountRow({ triggers: [], triggersSeededAt: new Date("2026-09-01T00:00:00Z") })],
        researchRun: rows.filter((r) => r.runId).map((r) => ({ id: r.runId, mode: r.runMode, status: "COMPLETE", createdAt: new Date(r.timestamp), agentConfigId: fx.mu.analyst.id })),
        thesisUpdate: rows.map(({ runMode: _m, ...r }) => ({ ...r, thesisId: fx.mu.thesis.id, timestamp: new Date(r.timestamp) })),
      },
      args: { detail: "row" },
      ctx: { analystId: fx.mu.analyst.id, runMode: "MORNING_PLAN" },
      quotes: { MU: fx.mu.closes["2026-11-03"] },
    });
    // The read's one list: MU's table row, with its thesis beside it at row. On the list = its row names a situation.
    const line = ((result.data as { stocks?: { rows?: Array<{ id?: string; situations: string[]; thesis?: Record<string, unknown> }> } }).stocks?.rows ?? []).find((r) => r.id === fx.mu.thesis.id);
    expect(line?.thesis).toBeDefined();
    return { listed: line!.situations.length > 0, situations: (line?.thesis?.situations as string[] | undefined) ?? [] };
  } finally {
    jest.useRealTimers();
  }
}

describe("MU, Wednesday 2026-11-04, 8:00 ET — the morning read", () => {
  it("with the Nov 2 fire answered by a run's line and no close above $878 since: it has fired, so it is not on the list", async () => {
    expect(await morningRead([MORNING_LINE, NOV2_FIRE, TRIGGER_RUN_LINE])).toEqual({ listed: false, situations: [] });
  });

  it("had a close gone back above $878 since (the Nov 3 close, say), it is true again and on the list", async () => {
    expect(await morningRead([MORNING_LINE, NOV2_FIRE, TRIGGER_RUN_LINE], "2026-11-03T21:20:05.000Z")).toEqual({ listed: true, situations: ["REVIEW_DUE"] });
  });

  it("with the Nov 2 fire unanswered, the review is on the list through its fire row", async () => {
    expect(await morningRead([MORNING_LINE, NOV2_FIRE])).toEqual({ listed: true, situations: ["REVIEW_DUE"] });
  });
});
