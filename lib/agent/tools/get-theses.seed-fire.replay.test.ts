/**
 * get-theses.seed-fire.replay.test.ts — a fired review on a watch with no
 * view is no situation: the stock has no case to review, so code sends it to
 * the Writer and no run is asked to. With a view, the same fire is a review.
 *
 * MA, 2026-10-09 13:30:17 UTC: its strength wake fired. MA had no view and no
 * claim, with a 45-day review clock of its own. MA's row and the fire's audit
 * row, as stored, through the real get_theses and its real model-output hook.
 */
import { replayTool, thesisRow, thesisUpdateRow } from "@/lib/replay";
import { situationText } from "@/lib/agent/situation-skills";
import { thesesIn } from "@/lib/agent/stock-table";

const NOW = new Date("2026-10-09T14:00:00Z");
const MA_ID = "cmum2tf9m000d04jfv0szuiap";
const WAKE = "e3c45d50-56de-4a17-9bf1-91e9c69c56ee";

/** MA as stored on 2026-10-09: the chat's mint of 09-29, never reviewed. */
const ma = (over: Record<string, unknown> = {}) =>
  thesisRow({
    id: MA_ID, ticker: "MA", status: "WATCHING", direction: null, horizon: "COMPOUNDER", setupId: null,
    coreBelief: null, keyAssumptions: [], invalidationConds: [], bullCase: null, bearCase: null, scoring: null, conviction: null, convictionRationale: null,
    entryPrice: null, targetPrice: null, stopLoss: null, researchUpdatedAt: null, lastReviewedAt: null, createdAt: new Date("2026-09-29T02:47:48.106Z"),
    triggers: [
      { id: WAKE, action: "REVIEW", source: "AGENT", predicate: { value: 0, watch: "strength", settings: { window: "6M" } }, rationale: "Mastercard's 6M RS vs SPY has recovered to flat or positive.", lastFiredAt: "2026-10-09T13:30:10.549Z"},
      { id: "a2e0f9b5-8b48-4e7a-b91e-7bc2bb350006", action: "REVIEW", source: "AGENT", predicate: { value: 45, watch: "repeat" }, rationale: "45-day housekeeping check."},
    ],
    triggerState: {},
    ...over,
  });
const fire = thesisUpdateRow({ id: "cmv1066rq000006jy8l2isbdq", thesisId: MA_ID, type: "TRIGGER_FIRED", triggerId: WAKE, runId: null, priceAtTime: 575.85, timestamp: new Date("2026-10-09T13:30:17.414Z") });

type Model = { stocks?: string[]; guidance?: Record<string, string> };
type TableRow = { id?: string; situations: string[]; thesis?: Record<string, unknown> };

async function read(
  runMode: string,
  row = ma(),
  args: Record<string, unknown> = { limit: 50, detail: "row" },
): Promise<{ screen: Array<Record<string, unknown>>; table: TableRow[]; model: Model; rows: Array<Record<string, unknown>> }> {
  const { result, crashed } = await replayTool("get-theses", "getTheses", { seed: { thesis: [row], thesisUpdate: [fire] } as never, args, ctx: { runMode }, quotes: { MA: 575.85 } });
  if (crashed) throw new Error(`get_theses crashed: ${JSON.stringify(result).slice(0, 1500)}`);
  const data = (result.data ?? {}) as Record<string, unknown>;
  let model: Model | undefined;
  let rows: Array<Record<string, unknown>> = [];
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    const mod = await import("./get-theses");
    // What the model's text is written from (thesesText): the read at its depth, and each thesis at it.
    model = mod.thesesForModel(data, args as never) as Model;
    rows = mod.rowsForModel(data, args as never);
  });
  // The read's one list: each stock's table row, with its thesis beside it at row or full.
  const table = ((data.stocks as { rows?: TableRow[] } | undefined)?.rows ?? []);
  return { screen: thesesIn(data), table, model: model!, rows };
}

describe("MA 10-09: the strength wake fired on a seed with its own clock", () => {
  beforeAll(() => jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask", "hrtime", "performance"] }));
  afterAll(() => jest.useRealTimers());

  it("the morning read doesn't list it: a watch with no view is in no situation, its line says none, and no text is sent", async () => {
    const { screen, table, model } = await read("MORNING_PLAN");
    // At row it comes with its thesis like any stock, in no situation.
    expect(table.find((r) => r.id === MA_ID)?.situations).toEqual([]);
    expect(screen.find((t) => t.id === MA_ID)?.situations).toEqual([]);
    expect(model.guidance).toBeUndefined();
    // In no situation: its line of the stock table carries none.
    // The note, the Watching group's name and its column names, then its line.
    const lines = await read("MORNING_PLAN", ma(), { limit: 50, detail: "line" });
    expect(lines.model.stocks?.[1]).toBe("Theses (1)");
    expect(String(lines.model.stocks?.[3])).toMatch(/^MA \| watch \| — \| [^|]+ \| not classified \| /);
    expect(lines.model.guidance).toBeUndefined();
  });

  it("the same fire on a stock with a view (MA's row with a LONG view, a variant) is a review: the morning run's list carries the skill's part for a watch", async () => {
    const withView = ma({ direction: "LONG" });
    const morning = await read("MORNING_PLAN", withView);
    expect(morning.screen.find((t) => t.id === MA_ID)?.situations).toEqual(["REVIEW_DUE"]);
    expect(morning.model.guidance).toEqual({ Review: situationText("REVIEW_DUE", false) });
    expect(morning.model.guidance?.Review).toContain("The case broke: stop watching.");
    expect(morning.model.guidance?.Review).not.toContain("A stock we hold.");
  });

  it("a trigger run's own read of it by name carries the name on its row, and what the situation asks, as any read at row or full does", async () => {
    // Its own read is by name (lib/agent/context/the-stock.ts).
    const trigger = await read("INTRADAY_TACTICAL", ma({ direction: "LONG" }), { tickers: ["MA"] });
    expect(trigger.model.guidance).toEqual({ Review: situationText("REVIEW_DUE", false) });
    expect(trigger.rows[0]?.situations).toEqual(["Review · ahead of the S&P by 0 points or more over 6 months"]);
  });
});
