/**
 * A sale waiting for the principal's approval silences that sale and nothing
 * else on the stock (the owner's ruling, 2026-11-16; before it a waiting sale
 * took the whole stock off the work list, sale-card-note.replay.test.ts).
 *
 * On 2026-10-15 both morning runs worked a stock whose sale was waiting: NVDA
 * for stale research (a flag deleted since, so NVDA is only the card now: a
 * quiet line that says the sale waits), CEG for its "below the 200-day"
 * review, which fired after the sale did: the review is CEG's work, the sale
 * is not, and the row says the sale waits.
 *
 * The morning reads' own rows (sale-waiting-quiet-2026-10-15.json), through
 * get_theses' real entry point at the moment each run began.
 */
import type { StockTable } from "@/lib/agent/stock-table";
import { statSync } from "fs";
import fx from "@/lib/agent/__fixtures__/sale-waiting-quiet-2026-10-15.json";
import { healCase, replayTool, thesisRow, positionRow, openingOrderRow, thesisUpdateRow, agentConfigRow, REPLAY_ACCOUNT_ID, REPLAY_USER_ID, type Row } from "@/lib/replay";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import { rowForModel } from "@/lib/agent/row-for-model";
import type { Trigger } from "@/lib/agent/triggers/types";
// Its rows as the Dec 4 heal leaves them: no RSI or earnings-result trigger (expert review 1.2-6, 1.2-7); what the read said, in today's words.
healCase(fx);

type Case = (typeof fx)["ceg"] & { analystTriggers?: Row[] };
const dated = (r: Row, keys: string[]) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, keys.includes(k) && typeof v === "string" ? new Date(v) : v]));

function seed(c: Case, ticker: string): Record<string, Row[]> {
  const id = c.thesis.id;
  const position = positionRow({ ...dated(c.position, ["openedAt"]), analystId: c.run.analystId, symbol: ticker, environment: "LIVE" });
  return {
    agentConfig: [agentConfigRow({ id: c.run.analystId, triggers: c.analystTriggers ?? [] })],
    thesis: [thesisRow({ ...dated(c.thesis, ["createdAt", "lastReviewedAt", "researchUpdatedAt"]), analystId: c.run.analystId })],
    position: [position],
    // Every order has its position in production; its line (get_trades') joins it.
    // Its opening order names its thesis, as every position's does (the one link, lib/trading/position-thesis.ts).
    order: [openingOrderRow(position, id), { ...dated(c.order, ["createdAt", "expiresAt"]), userId: REPLAY_USER_ID, accountId: REPLAY_ACCOUNT_ID, environment: "LIVE", symbol: ticker, orderType: "MARKET", rejectionMessage: null, thesisId: id, position: { ...position, analyst: { name: "Replay Analyst" } } }],
    thesisUpdate: c.activity.map((u) => thesisUpdateRow({ ...dated(u, ["timestamp"]), thesisId: id })),
  };
}

async function morningRead(c: Case, ticker: string) {
  jest.useFakeTimers({
    now: new Date(c.run.startedAt),
    doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"],
  });
  try {
    const { result, crashed } = await replayTool("get-theses", "getTheses", {
      seed: seed(c, ticker),
      args: { detail: "row" },
      ctx: { runId: c.run.id, analystId: c.run.analystId, runEnvironment: "LIVE" },
      quotes: { [ticker]: c.price },
    });
    if (crashed) throw new Error(`get_theses crashed: ${JSON.stringify(result).slice(0, 2000)}`);
    // The read's one list: the stock's table row, its thesis beside it; listed = its row names a situation.
    const stock = (result.data as { stocks?: StockTable }).stocks?.rows.find((r) => r.ticker === ticker) ?? null;
    const listed = (stock?.situations.length ?? 0) > 0;
    const row = listed ? ((stock?.thesis as Row | undefined) ?? null) : null;
    return {
      row,
      // A quiet stock's line of the stock table says what waits for the owner.
      line: stock && !listed ? (stock.waiting ?? "") : null,
      waits: row ? ((rowForModel(row) as Row).proposal_waiting as string | undefined) : undefined,
    };
  } finally {
    jest.useRealTimers();
  }
}

/** The row's waiting sale: its line as get_trades gives it (the price now is the replay's), then its order. */
const SALE_WAITS = {
  NVDA: /^NVDA · Sell 33 sh · (?:\$[\d,]+, [\d.]+% of the account · )?Replay Analyst · proposed Oct 14 at a price not saved · waiting for the owner, until Oct 15's close · .* · id \S+; its order Market, Day$/,
  CEG: /^CEG · Sell 51 sh · (?:\$[\d,]+, [\d.]+% of the account · )?Replay Analyst · proposed Oct 14 at a price not saved · waiting for the owner, until Oct 15's close · .* · id \S+; its order Market, Day$/,
};

describe("NVDA at the 10-15 morning run, its sale waiting", () => {
  const c = fx.nvda as unknown as Case;

  it("the seed is the read's: each trigger says what the read showed, and the read worked the stock", () => {
    expect(c.thesis.triggers.map((t) => sentenceOf(t as Trigger))).toEqual(c.says);
    expect(c.read.needsAction.kind).toBe("RESEARCH_STALE");
  });

  // One card per stock (2026-12-01): the waiting sale no longer takes the sale off the list.
  it("is listed for the sale, with stale research no situation; the row says the sale waits", async () => {
    const { row, waits } = await morningRead(c, "NVDA");
    // Its floor fired and the price is still under it: no working floor, a floor to fix too (expert review 3.5-1).
    expect(row?.situations).toEqual(["SALE_FIRED", "PROTECTION"]);
    expect(waits).toMatch(SALE_WAITS.NVDA);
  });
});

describe("CEG at the 10-15 morning run, its sale waiting and its 200-day review fired", () => {
  const c = fx.ceg as unknown as Case;

  it("the seed is the read's: each trigger says what the read showed, and the read worked the stock", () => {
    expect(c.thesis.triggers.map((t) => sentenceOf(t as Trigger))).toEqual(c.says);
    expect(c.read.needsAction.kind).toBe("TRIGGER_FIRED");
    expect(c.read.situations).toEqual(["REVIEW_DUE"]);
  });

  it("is listed for the review, as the run's read was, and now for the sale too; the row says the sale waits", async () => {
    const { row, line, waits } = await morningRead(c, "CEG");
    expect(line).toBeNull();
    // The agent's floor that fired is passed, so its working floor is the analyst's 25%-off-the-peak sale, inherited:
    // the owner's rule, so no floor to fix (expert review F4-1, Dec 7; before it, the old risk-per-trade flag raised one).
    expect(row?.situations).toEqual([...c.read.situations, "SALE_FIRED"]);
    expect(row?.needsAction).toMatchObject({ kind: "TRIGGER_FIRED" });
    expect(waits).toMatch(SALE_WAITS.CEG);
  });
});

it("the fixture holds only the fields the read uses, under the cap", () => {
  expect(statSync("lib/agent/__fixtures__/sale-waiting-quiet-2026-10-15.json").size).toBeLessThan(10 * 1024);
});
