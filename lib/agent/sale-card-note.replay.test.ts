/**
 * sale-card-note.replay.test.ts — a sale card waiting for the principal
 * silences that sale, and nothing else on the stock.
 *
 * Production, Mon 2026-11-16, the 8:00 ET morning reads. The 7:30 Market
 * Reviewer wrote a high-impact note on NVDA and MU, pinned to 11-19, so each
 * stock was in "a note to answer" on the runs of the analyst that holds it
 * (PEAD Specialist, Secular Compounder). Both had a sale card waiting for the
 * principal, and a waiting sale took the whole stock off the list: each read
 * showed them as one quiet line, `situations: []`, and no analyst answered the
 * note. Since cards stopped expiring (#976) that is every stock with a card
 * open: NVDA, MU, IOT and PLTR, a third of the account, out of the morning
 * runs until the principal answers, with their review clocks, reports and notes.
 *
 * The rule: the card silences only that sale. The run does not propose it
 * again or argue it; every other situation on the stock still lists it, and
 * the stock table's Waiting cell says the card waits.
 *
 * The rows are production's, through get_stocks' real entry point and the
 * runner's work-list check (which replaced complete_run), with every price and count replaced by a round stand-in and no text
 * kept (lib/agent/__fixtures__/sale-card-pinned-note-2026-11-16.json).
 */
import type { StockTable } from "@/lib/agent/stock-table";
import { statSync } from "fs";
import fx from "@/lib/agent/__fixtures__/sale-card-pinned-note-2026-11-16.json";
import { replayWorkList } from "@/lib/replay/replay";
import { replayTool, thesisRow, positionRow, openingOrderRow, thesisUpdateRow, agentConfigRow, accountRow, REPLAY_ACCOUNT_ID, REPLAY_USER_ID, type Row } from "@/lib/replay";
import { rowForModel } from "@/lib/agent/row-for-model";

const FIXTURE = "lib/agent/__fixtures__/sale-card-pinned-note-2026-11-16.json";

interface Case {
  analyst: { id: string; name: string };
  price: number;
  thesis: Row & { id: string; ticker: string };
  position: Row;
  order: Row;
  activity: Row[];
}
const CASES: Array<[string, Case]> = [
  ["NVDA", fx.nvda as unknown as Case],
  ["MU", fx.mu as unknown as Case],
];

const dated = (r: Row, keys: string[]) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, keys.includes(k) && typeof v === "string" ? new Date(v) : v]));

interface Options {
  /** The sale card waiting for the principal (the production state). */
  card?: boolean;
  /** The stock's audit lines; the fixture's by default. */
  activity?: Row[];
  /** Orders the principal answered before, as the read counts them. */
  earlier?: Row[];
}

/**
 * MU's "Review if below $95" is left off: since a review fires when it is true (2026-11-17) it is due
 * on its own at this read, and these cases are about the card and the note.
 */
const MU_PRICE_REVIEW = "d9b6bc8d-017f-4355-8e8c-fe315084db87";

function seed(c: Case, { card = true, activity = c.activity, earlier = [] }: Options = {}): Record<string, Row[]> {
  const id = c.thesis.id;
  const position = positionRow({ ...dated(c.position, ["openedAt"]), analystId: c.analyst.id, symbol: c.thesis.ticker, environment: "LIVE" });
  // Every order has its position in production; its line (get_trades') joins it.
  const order = (o: Row): Row => ({ position: { ...position, analyst: { name: c.analyst.name } }, userId: REPLAY_USER_ID, accountId: REPLAY_ACCOUNT_ID, orderType: "MARKET", rejectionMessage: null, ...dated(o, ["createdAt", "expiresAt", "updatedAt"]), thesisId: id, positionId: c.order.positionId, environment: "LIVE", symbol: c.thesis.ticker, side: "SELL", intent: "CLOSE", closeReason: "STOP" });
  return {
    agentConfig: [agentConfigRow({ id: c.analyst.id, name: c.analyst.name })],
    thesis: [thesisRow({ ...dated(c.thesis, ["createdAt", "lastReviewedAt", "researchUpdatedAt"]), analystId: c.analyst.id, triggers: ((c.thesis.triggers ?? []) as Row[]).filter((t) => t.id !== MU_PRICE_REVIEW) })],
    position: [position],
    // Its opening order names its thesis, as every position's does (the one link, lib/trading/position-thesis.ts).
    order: [openingOrderRow(position, id), ...(card ? [order(c.order)] : []), ...earlier.map(order)],
    thesisUpdate: activity.map((u) => thesisUpdateRow({ ...dated(u, ["timestamp"]), thesisId: id })),
    sharedNote: [{ ...dated(fx.note as unknown as Row, ["pinnedUntil", "createdAt"]), userId: REPLAY_USER_ID, eventDate: null, analystId: null }],
  };
}

/** The clock at a production moment; the double's timers stay real. */
async function at<T>(iso: string, fn: () => Promise<T>): Promise<T> {
  jest.useFakeTimers({
    now: new Date(iso),
    doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"],
  });
  try {
    return await fn();
  } finally {
    jest.useRealTimers();
  }
}

const ctxOf = (c: Case, extra: Row = {}) => ({ analystId: c.analyst.id, runMode: "MORNING_PLAN", runEnvironment: "LIVE" as const, ...extra });

/** The 8:00 read of one analyst's stock: its thesis, listed or in no situation, and what the model reads of it. */
async function morningRead(rows: Record<string, Row[]>, c: Case) {
  const ticker = c.thesis.ticker;
  const { result, crashed } = await at(fx.at, () =>
    replayTool("get-stocks", "getStocks", { seed: rows, args: { detail: "row" }, ctx: ctxOf(c), quotes: { [ticker]: c.price } }),
  );
  if (crashed) throw new Error(`get_stocks crashed: ${JSON.stringify(result).slice(0, 2000)}`);
  // The read's one list: the stock's table row, its thesis beside it; listed = its row names a situation.
  const line = (result.data as { stocks?: StockTable }).stocks?.rows.find((r) => r.ticker === ticker) ?? null;
  const listed = (line?.situations.length ?? 0) > 0;
  const row = listed ? ((line?.thesis as Row | undefined) ?? null) : null;
  const quiet = line && !listed ? ((line.thesis as Row | undefined) ?? null) : null;
  return {
    row,
    quiet,
    // The stock's line of the stock table: what it says waits for the owner.
    waiting: line?.waiting ?? null,
    modelRow: row ? (rowForModel(row) as Row) : null,
  };
}

// One card per stock (2026-12-01): a sale card waiting for the owner silences nothing. The stock is
// listed for the sale while its price is past the line, card or not, and the row says the sale waits:
// the run leaves the card, withdraws it or replaces it. Before, the card made the stock a quiet line,
// and NVDA's and MU's analysts were never asked about their sales while the cards waited. The floor
// that fired is passed, so each has no working floor and is a floor to fix too (expert review 3.5-1).
describe.each(CASES)("%s at the 11-16 morning read: a sale card waits, and a high note is on the stock", (ticker, c) => {
  it("is listed for the sale, and its line says the sale card waits", async () => {
    const { row, waiting } = await morningRead(seed(c), c);

    expect(row?.situations).toEqual(["SALE_FIRED", "PROTECTION"]);
    expect(row?.needsAction).toMatchObject({ kind: "TRIGGER_MATCHING_NOW", action: "EXIT" });
    expect(waiting).toBe("Sell 10 sh");
  });

  it("with no card waiting, the same rows put the sale first the same way", async () => {
    const { row } = await morningRead(seed(c, { card: false }), c);

    expect(row?.situations).toEqual(["SALE_FIRED", "PROTECTION"]);
    expect(row?.needsAction).toMatchObject({ kind: "TRIGGER_MATCHING_NOW", action: "EXIT" });
  });

  it("a sale that fired and no run has answered leads, card or not", async () => {
    // The fire is open: no run has written on the stock since it.
    const open = c.activity.filter((u) => u.type === "TRIGGER_FIRED");
    const { row } = await morningRead(seed(c, { activity: open }), c);

    expect(row?.needsAction).toMatchObject({ kind: "TRIGGER_FIRED", action: "EXIT" });
  });

  it("a sale the principal declined before is not raised beside a new card, which is that sale asked again", async () => {
    const declined = { id: `declined_${ticker}`, status: "REJECTED", rejectionMessage: "not yet", quantity: 10, createdAt: "2026-11-10T15:00:00.000Z", updatedAt: "2026-11-10T16:00:00.000Z", expiresAt: null, triggerIds: [String((c.thesis.triggers as Row[]).find((t) => t.action === "EXIT")?.id)] };
    const waiting = await morningRead(seed(c, { earlier: [declined] }), c);
    expect(waiting.row?.needsAction).toMatchObject({ kind: "TRIGGER_MATCHING_NOW", action: "EXIT" });

    // The same history with no card waiting is the declined sale's, asked again.
    const none = await morningRead(seed(c, { card: false, earlier: [declined] }), c);
    expect((none.row?.situations as string[] | undefined)?.[0]).toBe("SALE_FIRED");
    expect(none.row?.needsAction).toMatchObject({ kind: "SALE_DECLINED" });
  });
});

describe("a stock whose price is still past its floor stays listed while its card waits", () => {
  it.each(CASES)("%s, a run has written since the note: still listed for the sale", async (_ticker, c) => {
    const answered = [...c.activity, { id: "act_answer", type: "REVIEWED", triggerId: null, timestamp: "2026-11-16T12:45:00.000Z", runId: "run_answered", priceAtTime: null, summary: "Reviewed", fieldChanges: {} }];
    const { row } = await morningRead(seed(c, { activity: answered }), c);

    expect(row?.situations).toEqual(["SALE_FIRED", "PROTECTION"]);
  });
});

describe("the work-list check owes the stocks the read lists, a sale card waiting or not", () => {
  const RUN = { id: "run_morning_1116", mode: "MORNING_PLAN", status: "RUNNING", agentConfigId: "", parameters: {}, startedAt: new Date(fx.at), completedAt: null };
  const summary = { id: "ev_summary", runId: RUN.id, type: "run_summary", title: "Run summary", message: "Reviewed the book.", payload: {}, createdAt: new Date("2026-11-16T13:02:00.000Z") };

  async function closeOut(c: Case, activity: Row[]) {
    const rows = { ...seed(c, { activity }), researchRun: [{ ...RUN, agentConfigId: c.analyst.id }], runEvent: [summary] };
    const { owed, failed, missing, db } = await at("2026-11-16T13:03:00.000Z", () =>
      replayWorkList({ seed: rows, ctx: ctxOf(c, { runId: RUN.id }), quotes: { [c.thesis.ticker]: c.price } }),
    );
    expect(failed).toBeNull();
    // The runner sets the status when the run stops.
    return { owed, missing, status: db.store.researchRun[0].status };
  }

  it.each(CASES)("%s: the read lists the stock for its sale, so a run that wrote nothing on it is asked to", async (ticker, c) => {
    const { owed, missing, status } = await closeOut(c, c.activity);

    expect(owed).toEqual([ticker]);
    expect(missing).toContain(ticker);
    expect(status).toBe("RUNNING");
  });

  it.each(CASES)("%s: a note from the run answers it, and the run closes", async (_ticker, c) => {
    const note = { id: "act_run_note", type: "REVIEWED", triggerId: null, timestamp: "2026-11-16T13:01:00.000Z", runId: RUN.id, priceAtTime: c.price, summary: "Reviewed", rationale: "The sale waiting for the owner still stands.", fieldChanges: {} };
    const { owed, missing } = await closeOut(c, [...c.activity, note]);

    expect(owed).toEqual([]);
    expect(missing).toBeNull();
  });
});

// One card per stock (lib/proposals/one-card.ts, 2026-12-01). Before it, the sell tool refused a
// second sale while the card waited (NVDA's run hit it on Nov 23), and a run that changed its mind
// had no way to change the card.
describe("one card per stock: a second sale leaves the card, a trim replaces it", () => {
  const approvalsOn = accountRow({ requireApprovalBuysLive: true, requireApprovalSellsLive: true, requireApprovalBuysPaper: true, requireApprovalSellsPaper: true });
  const sellNow = (c: Case, args: Row, card = true) =>
    at(fx.at, () => replayTool("sell", "sell", { seed: { ...seed(c, { card }), account: [approvalsOn] }, args: { ticker: c.thesis.ticker, ...args }, ctx: ctxOf(c, { runId: "run_sell" }), quotes: { [c.thesis.ticker]: c.price } }));

  // NVDA's trigger run, 2026-12-02: its reply and its run's line read "Close proposed" / "Proposed closing LONG NVDA"
  // beside the card that had waited since Nov 13. No card was made, so nothing says one was; the run's event still credits its EXIT.
  it.each(CASES)("%s: a second whole sale leaves the waiting card as it is, no second proposal is made, and nothing says one was", async (ticker, c) => {
    const { result, db } = await sellNow(c, {});
    const data = result.data as { success?: boolean; status?: string; message?: string; orderId?: string; items?: unknown[] };

    expect([data.success, data.status, data.orderId]).toEqual([true, "PROPOSED", c.order.id]);
    expect(data.message).toContain(`A sale of 10 shares of $${ticker}, ${c.analyst.name}'s proposal, already waits for the owner. It stays as it is: no second proposal is made.`);
    // The position's opening order, filled, and the card, as they were: nothing new.
    expect(db.store.order.map((o: Row) => [o.id, o.status])).toEqual([[`order_${c.position.id}`, "FILLED"], [c.order.id, "AWAITING_APPROVAL"]]);
    expect(result.summary).toBe(`$${ticker}: a sale already waits for the owner`);
    // Its row on the page is the waiting sale's, as get_trades draws it (this replay reads no stock table): the
    // replay's order carries its position, as every order does, so the reply finds the trade it names.
    const items = data.items as Array<{ kind: string; rows?: Array<{ ticker: string; actionIcon?: string; cells: unknown[] }> }>;
    expect(items.map((i) => i.kind)).toEqual(["table"]);
    expect(items[0].rows?.map((r) => [r.ticker, r.actionIcon, r.cells[0], r.cells[3], r.cells[8]])).toEqual([[ticker, "sell", "Sell 10 sh", "waiting for the owner", c.analyst.name]]);
    expect(db.store.runEvent.map((e: Row) => [e.type, e.title])).toEqual([["position_close_proposed", `A sale of ${ticker} already waits`]]);
  });

  it.each(CASES)("%s: a trim replaces the waiting sale: the sale comes down, named by the trim, and the trim waits", async (_ticker, c) => {
    const { db } = await sellNow(c, { percent: 50 });

    const card = db.store.order.find((o: Row) => o.id === c.order.id);
    expect(card).toMatchObject({ status: "WITHDRAWN", withdrawnReason: "replaced by a trim of 5 shares" });
    const waiting = db.store.order.filter((o: Row) => o.status === "AWAITING_APPROVAL");
    expect(waiting.map((o: Row) => [o.intent, o.quantity])).toEqual([["PARTIAL_CLOSE", 5]]);
  });

  it.each(CASES)("%s: with no card waiting, the sale is proposed", async (_ticker, c) => {
    const { result } = await sellNow(c, {}, false);
    expect(JSON.stringify(result)).not.toContain("already waits for the owner");
  });
});

it("the fixture holds only the rows the read uses, no text, under the cap", () => {
  expect(statSync(FIXTURE).size).toBeLessThan(12 * 1024);
  expect(fx.note.body).toBe("(not kept)");
  for (const c of [fx.nvda, fx.mu]) for (const t of c.thesis.triggers) expect(t.rationale).toBe("(not kept)");
});
