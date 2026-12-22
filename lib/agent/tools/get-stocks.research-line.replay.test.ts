/**
 * get-stocks.research-line.replay.test.ts — the research line's date and
 * price come from the same row.
 *
 * Production, SYK on 2026-10-08: the writer wrote the research on 2026-08-12
 * at $348.15; a morning save on 10-07 touched a research field. The line read
 * "Written 2026-10-07 at $348.15, 1 days ago": an October date, an August
 * price, with the stock at $277.
 */
import { replayTool, thesisRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import { thesesIn } from "@/lib/agent/stock-table";

/** get-theses's pure row builder, loaded without a database. */
async function rowForModel(row: Record<string, unknown>, named: boolean): Promise<Record<string, unknown>> {
  let out: Record<string, unknown> = {};
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    out = (await import("@/lib/agent/row-for-model")).rowForModel(row, { depth: named ? "full" : "row" }) as Record<string, unknown>;
  });
  return out;
}

const WRITER_RUN = "cmspl439a000c04jt2pd0r17b";
const MORNING_RUN = "cmuy27qla001604leogd6f51o";

const syk = () =>
  thesisRow({
    id: "cmsplgpal000f04l71yixvmrl", ticker: "SYK", status: "WATCHING", direction: "LONG", horizon: "COMPOUNDER",
    researchRunId: WRITER_RUN, researchUpdatedAt: new Date("2026-10-07T16:04:54.903Z"),
    entryPrice: 300, targetPrice: 420, stopLoss: 260,
  });

/**
 * Production, DOCU on 2026-12-21: the research is from 12-04 at $92.29 and a
 * review rewrote the opinion on 12-11 at $82.80. The row dated only the
 * research, under the opinion, and PEAD rewrote the same call at $79 (ER-223).
 */
it("DOCU: an opinion a review rewrote has its own date and price, beside the research's", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-21T15:00:00Z"), doNotFake: ["nextTick", "setImmediate", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask", "hrtime", "performance"] });
  try {
    const opinion = "Bullish on DocuSign, but still not a buy for me at about $82.8.";
    const line = (over: Row): Row => ({ thesisId: "t_docu", type: "UPDATED", runId: MORNING_RUN, summary: "Updated DOCU", fieldChanges: {}, run: { id: MORNING_RUN, mode: "MORNING_PLAN" }, ...over });
    const read = async (updates: Row[]) => {
      const { result } = await replayTool("get-stocks", "getStocks", {
        seed: { thesis: [thesisRow({ id: "t_docu", ticker: "DOCU", outlookReason: opinion, researchUpdatedAt: new Date("2026-12-04T15:00:00Z") })], thesisUpdate: updates } as never,
        args: { detail: "full", tickers: ["DOCU"] },
        ctx: { runMode: "MORNING_PLAN" },
        quotes: { DOCU: 79.4 },
      });
      return (await rowForModel(thesesIn(result.data).find((t) => t.ticker === "DOCU")!, false)).research;
    };
    const written = line({ id: "w", type: "CREATED", runId: WRITER_RUN, timestamp: new Date("2026-12-04T15:00:00Z"), priceAtTime: 92.29, run: { id: WRITER_RUN, mode: "THESIS_WRITER" } });
    const rewrote = line({ id: "o", timestamp: new Date("2026-12-11T15:00:00Z"), priceAtTime: 82.8, fieldChanges: { outlookReason: { from: "Bullish.", to: opinion } } });
    const later = line({ id: "n", timestamp: new Date("2026-12-18T15:00:00Z"), priceAtTime: 80.1, fieldChanges: { conviction: { from: "HIGH", to: "MEDIUM" } } });
    expect(await read([written, rewrote, later])).toBe("Written 2026-12-04 at $92.29, 17 days ago. The opinion was written 2026-12-11 at $82.80, 10 days ago.");
    // An opinion nothing has rewritten came with the research: one date.
    expect(await read([written, later])).toBe("Written 2026-12-04 at $92.29, 17 days ago.");
    // So did one the Writer's refresh rewrote, which it saves seconds before its last line (ICE, 2026-12-21).
    const refresh = line({ id: "r", runId: WRITER_RUN, timestamp: new Date("2026-12-04T14:59:51Z"), priceAtTime: 92.27, fieldChanges: { outlookReason: { from: "Bullish.", to: opinion } }, run: { id: WRITER_RUN, mode: "THESIS_WRITER" } });
    expect(await read([refresh, written, later])).toBe("Written 2026-12-04 at $92.29, 17 days ago.");
  } finally {
    jest.useRealTimers();
  }
});

it("SYK: written on the writer's date at the writer's price, and the later edit said as an edit", async () => {
  jest.useFakeTimers({ now: new Date("2026-10-08T13:00:00Z"), doNotFake: ["nextTick", "setImmediate", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask", "hrtime", "performance"] });
  try {
    const { result } = await replayTool("get-stocks", "getStocks", {
      seed: {
        thesis: [syk()],
        researchRun: [
          { id: WRITER_RUN, mode: "THESIS_WRITER", agentConfigId: REPLAY_ANALYST_ID, createdAt: new Date("2026-08-12T08:30:00Z") },
          { id: MORNING_RUN, mode: "MORNING_PLAN", agentConfigId: REPLAY_ANALYST_ID, createdAt: new Date("2026-10-07T12:00:00Z") },
        ] as Row[],
        thesisUpdate: [
          { id: "w", thesisId: "cmsplgpal000f04l71yixvmrl", type: "CREATED", runId: WRITER_RUN, timestamp: new Date("2026-08-12T08:33:41.433Z"), priceAtTime: 348.15, summary: "LONG thesis on SYK", fieldChanges: {}, run: { id: WRITER_RUN, mode: "THESIS_WRITER" } },
          { id: "m", thesisId: "cmsplgpal000f04l71yixvmrl", type: "UPDATED", runId: MORNING_RUN, timestamp: new Date("2026-10-07T16:04:55.184Z"), priceAtTime: 278.2, summary: "Updated SYK", fieldChanges: {}, run: { id: MORNING_RUN, mode: "MORNING_PLAN" } },
        ] as Row[],
      } as never,
      args: { detail: "full", tickers: ["SYK"] },
      ctx: { runMode: "MORNING_PLAN" },
      quotes: { SYK: 277 },
    });
    const row = thesesIn(result.data).find((t) => t.ticker === "SYK");
    expect(row).toBeDefined();
    expect((await rowForModel(row!, true)).research).toBe("Written 2026-08-12 at $348.15, 57 days ago, edited 2026-10-07.");
  } finally {
    jest.useRealTimers();
  }
});

it("no writer save on record: the research date alone, as before", async () => {
  const line = (await rowForModel({ researchUpdatedAt: "2026-10-07T16:04:54.903Z", researchWritten: null, researchAge: { daysOld: 1 } }, true)).research;
  expect(line).toBe("Written 2026-10-07, 1 day ago.");
});

it("the research's age is its date and days alone: no clock, no verdict (the owner, Dec 8)", async () => {
  const line = async (row: Record<string, unknown>) => (await rowForModel({ researchUpdatedAt: "2026-11-14T16:00:00.000Z", researchWritten: null, ...row }, true)).research;
  for (const [setupId, status] of [["EPISODIC_PIVOT", "HOLDING"], ["COMPOUNDER_ACCUMULATION", "WATCHING"], ["NONE", "HOLDING"]]) {
    expect(await line({ setupId, status, researchAge: { daysOld: 20 } })).toBe("Written 2026-11-14, 20 days ago.");
  }
});
