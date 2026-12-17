/**
 * sale-waiting.replay.test.ts — a sale waiting for the principal's approval
 * is not the agent's work, as a waiting buy is not (the owner's ruling,
 * 2026-10-14). The principal's answer is the next step; when the proposal
 * expires, the floor fires again on its own. The ruling is the sale's alone
 * (2026-11-16): any other flag on the stock still lists it
 * (sale-card-note.replay.test.ts).
 *
 * A sale proposal lived a day, so the 8 AM run usually found yesterday's sale
 * still waiting. Until this, the stock stayed flagged; close_position handed
 * back the waiting order, and nothing the run could do answered the flag:
 *
 *  - MU, 2026-10-13 08:00 ET (PEAD Specialist): the 10-12 sale was waiting.
 *    complete_run (the finish tool then) refused the run over MU's lapsed sale; the run saved a
 *    conviction edit to get past it, its note saying it took the stop. Nothing
 *    sold.
 *  - NVDA, 2026-10-09 08:00 ET: its fired $236 sale was the stock's only work,
 *    its 10-08 proposal waiting. The run's note said it took the stop. Nothing
 *    sold.
 *
 * Production rows, read-only (sale-waiting-2026-10.json, with MU's row and
 * orders from sale-lapses-2026-10-13.json), through get_theses' real entry
 * point and the runner's work-list check (which replaced complete_run).
 */
import type { StockTable } from "@/lib/agent/stock-table";
import { statSync } from "fs";
import waiting from "@/lib/agent/__fixtures__/sale-waiting-2026-10.json";
import lapses from "@/lib/agent/__fixtures__/sale-lapses-2026-10-13.json";
import { replayWorkList } from "@/lib/replay/replay";
import { healCase, replayTool, thesisRow, positionRow, thesisUpdateRow, agentConfigRow, accountRow, REPLAY_ACCOUNT_ID, REPLAY_ANALYST_ID, REPLAY_USER_ID, type Row } from "@/lib/replay";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import { rowForModel } from "@/lib/agent/row-for-model";
import type { Trigger } from "@/lib/agent/triggers/types";
// Its rows as the Dec 4 heal leaves them: no RSI or earnings-result trigger (expert review 1.2-6, 1.2-7); what the read said, in today's words.
healCase(waiting);
healCase(lapses);

const FIXTURE = "lib/agent/__fixtures__/sale-waiting-2026-10.json";

type Run = { id: string; mode: string; startedAt: string };
type Event = { type: string; createdAt: string; payload: Row };
const fx = waiting as unknown as {
  analystTriggers: Row[];
  accountTriggers: Row[];
  accountTriggersSeededAt: string;
  mu: { run: Run; activity: Row[]; runRows: Row[]; events: Event[]; expired: { at: string; price: number; order: Row; activity: Row[] } };
  nvda: { run: Run; price: number; readSituations: string[]; says: string[]; thesis: Row & { id: string; triggers: Trigger[] }; position: Row; order: Row; activity: Row[]; events: Event[] };
};
const mu = lapses.mu as unknown as { at: string; price: number; thesis: Row & { id: string }; position: Row; orders: Array<Row & { id: string; status: string }>; readThen: Row };

const dated = (r: Row, keys: string[]) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, keys.includes(k) && typeof v === "string" ? new Date(v) : v]));
/** Every order carries its thesis in production; the lapse fixture left the id off. */
const orderRow = (thesisId: string, o: Row): Row => ({ userId: REPLAY_USER_ID, accountId: REPLAY_ACCOUNT_ID, orderType: "MARKET", rejectionMessage: null, ...dated(o, ["createdAt", "expiresAt", "updatedAt"]), thesisId });
const lines = (thesisId: string, rows: Row[]) => rows.map((u) => thesisUpdateRow({ ...dated(u, ["timestamp"]), thesisId }));
const runRow = (r: Run): Row => ({ id: r.id, status: "RUNNING", mode: r.mode, agentConfigId: REPLAY_ANALYST_ID, parameters: {}, startedAt: new Date(r.startedAt), completedAt: null });
const eventRows = (runId: string, events: Event[]): Row[] => events.map((e, i) => ({ id: `ev_${i}`, runId, type: e.type, title: e.type, message: null, payload: e.payload, createdAt: new Date(e.createdAt) }));
/** The analyst's and the account's rules, which every holding inherits. */
const ladders = () => ({
  agentConfig: [agentConfigRow({ triggers: fx.analystTriggers })],
  account: [accountRow({ triggers: fx.accountTriggers, triggersSeededAt: new Date(fx.accountTriggersSeededAt) })],
});

const MU_ID = mu.thesis.id;
const muPosition = () => ({ ...positionRow({ ...dated(mu.position, ["openedAt"]), symbol: "MU", environment: "LIVE" }), analyst: { name: "Replay Analyst" } });
const muSeed = (orders: Row[] = mu.orders, activity: Row[] = fx.mu.activity) => ({
  ...ladders(),
  thesis: [thesisRow(dated(mu.thesis, ["createdAt", "lastReviewedAt", "researchUpdatedAt", "catalystDate"]))],
  position: [muPosition()],
  // Every order has its position in production; a read that joins it (a trade's line, its history) finds it.
  order: orders.map((o) => ({ ...orderRow(MU_ID, o), position: muPosition() })),
  thesisUpdate: lines(MU_ID, activity),
});

const nv = fx.nvda;
const nvPosition = () => ({ ...positionRow({ ...dated(nv.position, ["openedAt"]), symbol: "NVDA", environment: "LIVE" }), analyst: { name: "Replay Analyst" } });
const nvSeed = () => ({
  ...ladders(),
  thesis: [thesisRow({ ...dated(nv.thesis, ["createdAt", "lastReviewedAt", "researchUpdatedAt"]), ticker: "NVDA" })],
  position: [nvPosition()],
  order: [{ ...orderRow(nv.thesis.id, nv.order), symbol: "NVDA", position: nvPosition() }],
  thesisUpdate: lines(nv.thesis.id, nv.activity),
});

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

type Read = { row: Row | null; quiet: Row | null; modelRow: Row | null; modelLine: string | null };

/** The morning read of one stock: its thesis, listed or in no situation, and what the model reads of it (the one row builder). */
async function morningRead(seed: Record<string, Row[]>, when: string, ticker: string, price: number): Promise<Read> {
  return at(when, async () => {
    const { result, crashed } = await replayTool("get-theses", "getTheses", { seed, args: { detail: "row" }, ctx: { runEnvironment: "LIVE" }, quotes: { [ticker]: price } });
    if (crashed) throw new Error(`get_theses crashed: ${JSON.stringify(result).slice(0, 2000)}`);
    // The read's one list: the stock's table row, its thesis beside it; listed = its row names a situation.
    const stock = (result.data as { stocks?: StockTable }).stocks?.rows.find((r) => r.ticker === ticker) ?? null;
    const listed = (stock?.situations.length ?? 0) > 0;
    const row = listed ? ((stock?.thesis as Row | undefined) ?? null) : null;
    const quiet = stock && !listed ? ((stock.thesis as Row | undefined) ?? null) : null;
    return {
      row,
      quiet,
      modelRow: row ? (rowForModel(row) as Row) : null,
      modelLine: stock && !listed ? (stock.waiting ?? "") : null,
    };
  });
}

/** When the run wrote its summary: its first close-out (then complete_run) came seconds after. */
const summaryAt = (events: Event[]) => events.find((e) => e.type === "run_summary")!.createdAt;

/** The runner's work-list check at that moment. */
async function checkAt(seed: Record<string, Row[]>, when: string, run: Run, quotes: Record<string, number>) {
  return at(when, () => replayWorkList({ seed: { ...seed, researchRun: [runRow(run)] }, ctx: { runId: run.id, runEnvironment: "LIVE" }, quotes }));
}

// One card per stock (2026-12-01): a sale waiting for the owner no longer takes the sale off the list.
// The run sees the card on the row and leaves it, withdraws it or replaces it.
describe("MU 10-13 08:00 ET: the 10-12 sale is waiting, and the run's work is its open review and the sale", () => {
  it("the read: MU is listed for the -4% day review and the sale, and the row says the sale waits", async () => {
    // The run's own read: MU flagged for the sale, with its review beside it.
    expect(mu.orders.map((o) => o.status)).toEqual(["EXPIRED", "EXPIRED", "EXPIRED", "EXPIRED", "AWAITING_APPROVAL"]);
    expect((mu.readThen.needsAction as Row).kind).toBe("SALE_DECLINED");

    // The waiting sale is the lapsed sale asked again, so the lapse is not raised beside it; the floor's fire and the -4% day's review are.
    // A review woken by a % move is news, a big move (expert review 3.3, 2026-12-03): the -4% day reads as news.
    const { row, quiet, modelRow } = await morningRead(muSeed(), fx.mu.run.startedAt, "MU", mu.price);
    expect(quiet).toBeNull();
    expect(row?.situations).toEqual(["NEWS", "SALE_FIRED"]);
    expect(row?.needsAction).not.toMatchObject({ kind: "SALE_DECLINED" });
    // Its line, as get_trades gives it, says it was proposed five times since the first sale on the holding (Sep 28).
    const waiting = String(modelRow?.proposal_waiting);
    expect(waiting).toMatch(/^MU · Sell 13 sh · (?:\$[\d,]+, [\d.]+% of the account · )?Replay Analyst · proposed Oct 12 at a price not saved · waiting for the owner, until Oct 13's close · proposed 5 times since Sep 28 · /);
    expect(waiting).toMatch(/ · would realize \+\$[\d,.]+ · id cmv5ai923000206jkdvqzvc20; its order Market, Day$/);
  });

  it("the work-list check owes nothing at the run's first close-out: its one note answered the review and the sale", async () => {
    const seed = { ...muSeed(mu.orders, [...fx.mu.activity, ...fx.mu.runRows]), runEvent: eventRows(fx.mu.run.id, fx.mu.events) };
    const { owed, failed, missing, db } = await checkAt(seed, summaryAt(fx.mu.events), fx.mu.run, { MU: mu.price });

    expect(failed).toBeNull();
    expect(owed).toEqual([]);
    expect(missing).toBeNull();
    // The runner sets the status when the run stops (endRun).
    expect(db.store.researchRun[0].status).toBe("RUNNING");
    // The REVIEWED note was all the run wrote on MU before that call.
    expect(fx.mu.runRows.map((r) => r.type)).toEqual(["REVIEWED"]);
  });

  it("with no line on MU at all, the work-list check asks for the review and the sale", async () => {
    const seed = { ...muSeed(), runEvent: eventRows(fx.mu.run.id, fx.mu.events) };
    const { owed, failed, message, db } = await checkAt(seed, summaryAt(fx.mu.events), fx.mu.run, { MU: mu.price });

    expect(failed).toBeNull();
    expect(owed).toEqual(["MU"]);
    // The -4% day's review reads as news or a big move (expert review 3.3).
    expect(message).toContain("MU (news or big move");
    expect(message).toMatch(/possible sell/);
    expect(db.store.researchRun[0].status).toBe("RUNNING");
  });
});

describe("MU 10-13 14:00:57 UTC: the 10-12 sale has expired, so the sale is back", () => {
  it("no sale waits: the lapsed sale leads again, now three lapses", async () => {
    const e = fx.mu.expired;
    const orders = mu.orders.map((o) => (o.status === "AWAITING_APPROVAL" ? { ...o, ...e.order } : o));
    const { row, modelRow } = await morningRead(muSeed(orders, [...fx.mu.activity, ...fx.mu.runRows, ...e.activity]), e.at, "MU", e.price);

    expect(row?.situations).toEqual(expect.arrayContaining(["SALE_FIRED"]));
    expect(row?.needsAction).toMatchObject({ kind: "SALE_DECLINED", declineCount: 0, lapseCount: 3, floorPrice: 1005 });
    expect(modelRow?.proposal_waiting).toBeUndefined();
  });
});

describe("NVDA 10-09 08:00 ET: the fired $236 sale is its work, with that sale waiting", () => {
  it("the row is the read's: each trigger says what the read showed", () => {
    expect(nv.thesis.triggers.map((t) => sentenceOf(t))).toEqual(nv.says);
    expect(nv.readSituations).toEqual(["SALE_FIRED"]);
  });

  it("the read: NVDA is listed for the sale, as the run's read was, and the row says the sale waits", async () => {
    const { row, modelRow } = await morningRead(nvSeed(), nv.run.startedAt, "NVDA", nv.price);
    expect(row?.situations).toEqual(nv.readSituations);
    expect(row?.needsAction).toMatchObject({ kind: "TRIGGER_FIRED", action: "EXIT" });
    expect(String(modelRow?.proposal_waiting)).toMatch(/^NVDA · Sell 33 sh · (?:\$[\d,]+, [\d.]+% of the account · )?Replay Analyst · proposed Oct 8 /);
  });

  it("the work-list check asks for NVDA when the run wrote nothing on it", async () => {
    const seed = { ...nvSeed(), runEvent: eventRows(nv.run.id, nv.events) };
    const { owed, failed, missing, db } = await checkAt(seed, summaryAt(nv.events), nv.run, { NVDA: nv.price });
    expect(failed).toBeNull();
    expect(owed).toEqual(["NVDA"]);
    expect(missing).toContain("NVDA");
    expect(db.store.researchRun[0].status).toBe("RUNNING");
  });
});

it("the fixture holds only the fields the read and the work-list check use, under the cap", () => {
  expect(statSync(FIXTURE).size).toBeLessThan(12 * 1024);
  for (const t of fx.analystTriggers) expect(t.rationale).toMatch(/not kept/);
});
