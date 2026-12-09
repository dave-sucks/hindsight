/**
 * playbook-triggers.replay.test.ts — a playbook's triggers, written by the
 * Writer, the buy proposal and the fill, on real production calls.
 *
 *   1. The Writer. HTFL (2026-11-13): its decision names MA_PULLBACK, and
 *      the save writes exactly MA_PULLBACK's watch triggers, each marked,
 *      priced by code (T1: the decision carries no trigger). ZTS
 *      (2026-11-16): a view no playbook fits names none; the save writes
 *      nothing, and its reviews come after the save, through edit_triggers.
 *   2. AAPL (the trigger run's buy, 2026-11-13, BASE_BREAKOUT): place_trade
 *      names the sell price and nothing else; the pending position saves it
 *      and its targetPrice stays empty.
 *   3. Approved and filled: the buy, the Stop watching trigger and the
 *      playbook's watch triggers come off, the trigger written by hand
 *      stays, and "Sell if below" goes on; nothing else (2026-11-19). Then
 *      After the buy puts the playbook's holding triggers on by reference,
 *      each priced from the chart: the sale sent to the agent on a close
 *      back under the base's $355.38 pivot (beside the floor, review F2-6), a third off at 20% above it ($426.46), and the
 *      triggers written at the fill (review 1.3, 2026-12-03).
 *   4. Edit & Approve changes the sell price only; the pivot's sale and the
 *      Trim are the chart's, whatever the sell price.
 *
 * The AAPL call is the recorded one; the sell price and its reason are the
 * ones the run named that day, and the chart at the fill is the one its
 * get_stock_data read.
 */
import raw from "@/lib/agent/__fixtures__/playbook-triggers-2026-11.json";
import { ratedNow } from "@/lib/replay/rated";
import { replayTool, prismaDouble, triggerSentences, agentConfigRow, accountRow, thesisRow, REPLAY_ANALYST_ID, REPLAY_USER_ID, type Row } from "@/lib/replay";
import type { StoreSeed } from "@/lib/replay/prisma-double";
import { validateThesisDecision, type ThesisDecisionInput, type ValidatedThesisDecision } from "@/lib/agent/thesis-research/decision";
import { PLAYBOOK_TEMPLATES } from "@/lib/agent/knowledge/playbook-templates";
import { playbookRefs } from "@/lib/agent/knowledge/playbooks";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import type { Trigger } from "@/lib/agent/triggers/types";
import type { z } from "zod";

const fx = raw as unknown as {
  zts: { run: { id: string }; decision: Record<string, unknown> };
  htfl: { run: { id: string; price: number }; decision: Record<string, unknown> };
  aapl: {
    placeTrade: Record<string, unknown> & { entry_price: number; thesis_id: string };
    named: { stop_loss: number; stop_basis: string };
    chart: { swings: { lastHigh: { price: number; date: string }; lastLow: { price: number } }; base: { pivot: number; low: number } };
    thesis: { id: string; ticker: string; horizon: string; status: string; direction: string; conviction: string; setupId: string; triggers: Trigger[] };
  };
};
const T = "AAPL";
const BUY = fx.aapl.placeTrade.entry_price; // $359.36
const SALE = fx.aapl.named.stop_loss; // $325.33, the Nov 3 swing low
/** What the buy filled at: After the buy prices the holding's triggers from it. */
const FILL = 359.5;
/** The base's pivot on the chart AAPL's get_stock_data read: $355.38. */
const PIVOT = fx.aapl.chart.base.pivot;
// A third off at 20% above the pivot, what the buy expects (review 1.3).
const TRIM = Math.round(PIVOT * 1.2 * 100) / 100; // $426.46
const TRIM_REASON = "A third at what the buy expects. A stock that gets here within 3 weeks of the buy is a leader: hold it 8 weeks and leave this trim.";
/** BASE_BREAKOUT's sale on a close back under the pivot, as After the buy writes it. */
const PIVOT_SALE = `Sell if below $${PIVOT} · only on the close`;
const PIVOT_SALE_REASON = "A close back under the pivot is a failed breakout: sell it before the floor.";

/** The chart at the fill (lib/proposals/fill-chart.ts): AAPL's, as its get_stock_data read it that day, unless a test sets its own pivot. */
const aaplChart = (pivot?: number) => ({
  price: BUY,
  swings: fx.aapl.chart.swings,
  gaps: [],
  base: pivot == null ? fx.aapl.chart.base : { ...fx.aapl.chart.base, pivot },
  range: { high20: BUY, low20: SALE, high52w: BUY, low52w: 200, pctBelow52wHigh: 0, pctAbove52wLow: 80 },
});
let mockChart: unknown = aaplChart();
jest.mock("@/lib/proposals/fill-chart", () => ({ loadFillChart: async () => mockChart }));
/** The Writer's triggers as it writes them now: the breakout's watch clock, from the playbook. */
const WATCH_CLOCK: Trigger = { id: "clock-watch", action: "REVIEW", predicate: { watch: "repeat", value: 7 }, rationale: "The base can extend and its pivot move.", playbook: "WATCH" };

let store: StoreSeed;
const rows = (table: string) => (store[table as keyof StoreSeed] ?? []) as Row[];
const thesis = () => rows("thesis").find((t) => t.ticker === T)!;
const stockTriggers = () => (thesis().triggers ?? []) as Trigger[];
const triggerFor = (sentence: string) => stockTriggers().find((t) => triggerSentences({ triggers: [t] } as Row)[0] === sentence);

function seed() {
  store = {
    // The real $325.33 sale is 9.5% under the $359.36 buy: inside the analyst's widest stop, 10% (expert review 1.12-1).
    agentConfig: [agentConfigRow({ setupIds: ["BASE_BREAKOUT"], autoStopOnBuy: null, autoStopPct: 10 })],
    account: [accountRow({ autoStopOnBuy: false, requireApprovalBuysPaper: true })],
    thesis: [thesisRow({ ...fx.aapl.thesis, triggers: [...fx.aapl.thesis.triggers, WATCH_CLOCK] })],
  };
}

async function onStore<R>(price: number, fn: () => Promise<R>): Promise<R> {
  const db = prismaDouble(store);
  let out!: R;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    jest.doMock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => ({ keyId: "PKTEST", secretKey: "s", baseUrl: "https://paper-api.alpaca.markets" }) }));
    jest.doMock("@/lib/alpaca", () => ({ placeMarketOrder: async () => ({ id: "alpaca_buy", status: "accepted" }), getLatestPrice: async () => price, getLatestPrices: async () => ({ [T]: price }), getAccount: async () => ({ cash: "1000000" }), getOrder: jest.fn(), getOrderByClientOrderId: jest.fn() }));
    jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: jest.fn() } }));
    out = await fn();
  });
  store = db.store as StoreSeed;
  return out;
}

/** The trigger run's recorded buy, with the sell price it named. */
async function propose() {
  const buy = fx.aapl.thesis.triggers.find((t) => t.action === "ENTER")!;
  const r = await replayTool("place-trade", "placeTrade", {
    seed: store,
    args: { ...fx.aapl.placeTrade, sell_if_below: SALE, sell_reason: fx.aapl.named.stop_basis },
    // The trigger run's tools carry the analyst's two settings (tactical-run.ts): the replay row's.
    ctx: { runMode: "INTRADAY_TACTICAL", analystId: REPLAY_ANALYST_ID, firedTrigger: { id: buy.id, action: buy.action, ticker: T }, runStock: { ticker: T, thesisId: fx.aapl.thesis.id, triggerId: buy.id }, tradeSize: 14000, maxPositionTotal: 28000 },
    quotes: { [T]: BUY },
  });
  expect(r.refused).toBe(false);
  store = r.db.store as StoreSeed;
  return rows("order").find((o) => o.symbol === T && o.intent === "OPEN")!;
}

/** The holding's triggers in the stock's playbook, by reference, the floor's aside (it is on): what After the buy puts on. */
const holdingRefs = (templates = PLAYBOOK_TEMPLATES.BASE_BREAKOUT) =>
  playbookRefs(templates).filter((r) => r.template.writtenOn !== "WATCH" && !(r.template.action === "EXIT" && JSON.stringify(r.template.predicate).includes("{sellPrice}"))).map((r) => r.ref);

/** After the buy's edit_triggers, each holding trigger by its reference, as its run sends them (lib/proposals/after-buy.ts). */
async function afterTheBuy(refs = holdingRefs()) {
  const r = await replayTool("edit-triggers", "editTriggers", {
    seed: store,
    args: { add: refs.map((ref) => ({ playbook_trigger: ref })) },
    ctx: { runMode: "AFTER_BUY", analystId: REPLAY_ANALYST_ID, runStock: { ticker: T, thesisId: fx.aapl.thesis.id, triggerId: "" } },
    quotes: { [T]: FILL },
  });
  store = r.db.store as StoreSeed;
  return r;
}

/** Approve (with edits, if any), then fill, as production does. */
async function approveAndFill(order: Row, edits?: { stopLoss?: number }) {
  const withPosition = () => {
    const o = rows("order").find((x) => x.id === order.id)!;
    const position = rows("position").find((p) => p.id === o.positionId);
    store = { ...store, order: rows("order").map((x) => (x.id === o.id ? { ...x, position } : x)) };
    return { ...o, position } as Row;
  };
  withPosition();
  const outcome = await onStore(BUY, async () => (await import("@/lib/proposals/execute")).approveProposal(String(order.id), REPLAY_USER_ID, edits));
  expect(outcome).toMatchObject({ ok: true, intent: "OPEN" });
  const approved = withPosition();
  await onStore(FILL, async () => {
    const { __test__ } = await import("@/lib/inngest/functions/reconcile-orders");
    await __test__.applyFillByIntent(approved as never, FILL, Number(approved.quantity), new Date());
  });
}

/** A Writer's real call through the save path: the Writer's own save-call builder, the save's schema, record_thesis. */
async function writerMint(ticker: string, run: { id: string }, decision: Record<string, unknown>, price: number) {
  let w!: typeof import("@/lib/agent/run-thesis-writer");
  let schema!: z.ZodTypeAny;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));
    w = await import("@/lib/agent/run-thesis-writer");
    const { recordThesis } = await import("@/lib/agent/tools/record-thesis");
    schema = (recordThesis({ runMode: "THESIS_WRITER" } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
  });
  const v = validateThesisDecision(ratedNow(decision as ThesisDecisionInput), { mode: "mint", existingStatus: null, currentPrice: price });
  expect(v.errors).toEqual([]);
  const call = w.buildWriterSaveCall({ childRunId: run.id, analystId: REPLAY_ANALYST_ID, ticker, mode: "mint", reason: "discovery" } as never, { currentPrice: price, priceStructure: null } as never, v.decision as ValidatedThesisDecision, null, (id) => PLAYBOOK_TEMPLATES[id as keyof typeof PLAYBOOK_TEMPLATES]);
  const r = await replayTool("record-thesis", "recordThesis", {
    seed: { agentConfig: [agentConfigRow({ setupIds: ["PEAD", "EPISODIC_PIVOT", "MA_PULLBACK"] })], account: [accountRow()] },
    args: schema.parse(call.toolArgs) as Record<string, unknown>,
    ctx: { runMode: "THESIS_WRITER", analystId: REPLAY_ANALYST_ID },
    quotes: { [ticker]: price },
  });
  expect(r.refused).toBe(false);
  return r.db.store.thesis.find((t) => t.ticker === ticker)!;
}

describe("the Writer writes its playbook's watch triggers", () => {
  it("HTFL: naming MA_PULLBACK, the save writes exactly its watch triggers, each marked", async () => {
    const htfl = await writerMint("HTFL", fx.htfl.run, fx.htfl.decision, fx.htfl.run.price);
    expect(htfl).toMatchObject({ status: "WATCHING", direction: "LONG", setupId: "MA_PULLBACK" });
    const watch = PLAYBOOK_TEMPLATES.MA_PULLBACK.filter((t) => t.writtenOn === "WATCH");
    expect(triggerSentences(htfl)).toEqual(watch.map((t) => sentenceOf(t as unknown as Trigger)));
    expect((htfl.triggers as Trigger[]).map((t) => [t.playbook, t.source])).toEqual(watch.map(() => ["WATCH", "AGENT"]));
    // Each with the playbook's reason, and the on-fire choice the template names (none: the action's default).
    expect((htfl.triggers as Trigger[]).map((t) => t.rationale)).toEqual(watch.map((t) => t.rationale));
    expect((htfl.triggers as Trigger[]).map((t) => t.fireMode)).toEqual(["ASK_NOW", "NEXT_MORNING", "ASK_NOW"]);
  });

  it("ZTS 2026-11-16: a view no playbook fits names none, and the save writes no trigger: its reviews come after it", async () => {
    const zts = await writerMint("ZTS", fx.zts.run, fx.zts.decision, 83.84);
    expect(zts).toMatchObject({ status: "WATCHING", direction: "LONG", setupId: null });
    expect(zts.triggers).toEqual([]);
  });
});

describe("AAPL 2026-11-13: the breakout buy, its proposal and its fill", () => {
  beforeAll(seed);
  afterAll(() => jest.useRealTimers());

  it("2. the buy names the sell price and nothing else; its order saves it", async () => {
    await propose();
    const position = rows("position").find((p) => p.symbol === T)!;
    expect(position).toMatchObject({ status: "PENDING_APPROVAL" });
    // The buy's floor and its reason ride on its order to the fill (g-floor-copy).
    expect(rows("order").find((o) => o.symbol === T && o.intent === "OPEN")).toMatchObject({ floor: SALE, floorReason: fx.aapl.named.stop_basis });
    expect(position).not.toHaveProperty("stopLoss");
    expect(position.targetPrice ?? null).toBeNull();
    expect(position).not.toHaveProperty("buyTriggers");
    expect(thesis().status).toBe("WATCHING");
  });

  it("3. filled: the buy and Stop watching come off, every Review stays (the watch clock and the one written by hand), Sell if below goes on, and nothing else; After the buy then puts the holding's triggers on from the chart and the fill", async () => {
    jest.useFakeTimers({ now: new Date("2026-11-13T15:00:00Z"), doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    await approveAndFill(rows("order").find((o) => o.symbol === T && o.intent === "OPEN")!);
    jest.useRealTimers();
    expect(thesis().status).toBe("HOLDING");
    // The fill: the buy and the Stop watching trigger are gone; every Review stays, the watch clock and the one written by hand (Dave, Dec 9); the sale goes on.
    expect(triggerSentences(thesis()).sort()).toEqual(["Review every 7 days", "Review if above $406.68", `Sell if below $${SALE}`].sort());
    expect(triggerFor(`Sell if below $${SALE}`)!.rationale).toBe(fx.aapl.named.stop_basis);
    // After the buy: BASE_BREAKOUT's holding triggers by reference, priced from the chart.
    const r = await afterTheBuy();
    expect(r.refused).toBe(false);
    expect(triggerSentences(thesis()).sort()).toEqual(
      ["Review if above $406.68", `Sell if below $${SALE}`, PIVOT_SALE, `Trim 33% if above $${TRIM}`, "Review every 7 days", "Review 20 trading days after the buy"].sort(),
    );
    // The holding's clock is in the watch clock's slot: the reference changes that one in place (it keeps its mark), so the stock keeps one clock.
    expect(triggerFor("Review every 7 days")).toMatchObject({ id: "clock-watch" });
    expect(stockTriggers().filter((t) => (t.predicate as { watch?: string }).watch === "repeat")).toHaveLength(1);
    // Expert review F2-6: a sale on the close sent to the agent, beside the floor, which stays as the buy set it.
    expect(triggerFor(PIVOT_SALE)).toMatchObject({ action: "EXIT", fireMode: "ASK_NOW", playbook: "PROPOSAL", rationale: PIVOT_SALE_REASON });
    expect(triggerFor(`Sell if below $${SALE}`)).toMatchObject({ action: "EXIT", rationale: fx.aapl.named.stop_basis });
    // A third off at 20% above the $355.38 pivot: $426.46.
    expect(triggerFor(`Trim 33% if above $${TRIM}`)).toMatchObject({ action: "TRIM", trimPct: 33, playbook: "PROPOSAL", rationale: TRIM_REASON });
  });

  it("4. Edit & Approve changes the sell price only: yours goes on, and the pivot sale and the Trim are the chart's", async () => {
    seed();
    const order = await propose();
    jest.useFakeTimers({ now: new Date("2026-11-13T15:00:00Z"), doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    await approveAndFill(order, { stopLoss: 330 });
    jest.useRealTimers();
    expect(triggerFor("Sell if below $330")).toMatchObject({ action: "EXIT", source: "PRINCIPAL" });
    await afterTheBuy();
    // Neither reads the sell price: the pivot and 20% above it.
    expect(triggerFor(PIVOT_SALE)).toMatchObject({ playbook: "PROPOSAL" });
    expect(triggerFor(`Trim 33% if above $${TRIM}`)).toMatchObject({ playbook: "PROPOSAL", rationale: TRIM_REASON });
    // Your price is the buy's floor on its order, and the risk the position was opened with.
    expect(rows("order").find((o) => o.id === order.id)).toMatchObject({ floor: 330, floorReason: null });
    expect(rows("position").find((p) => p.id === order.positionId)).toMatchObject({ initialStop: 330 });
    expect(rows("position").find((p) => p.id === order.positionId)!.targetPrice ?? null).toBeNull();
  });

});


/**
 * #1003 fixed forward (2026-11-17), on the same AAPL rows: a playbook trigger
 * edited on the watch is still the playbook's at the fill; a trim size the
 * owner set reaches the holding (through After the buy since 2026-11-19); a
 * playbook trigger never overwrites the owner's; a sale back to watch keeps
 * what doesn't need a position and writes nothing.
 */
describe("AAPL 2026-11-13, fixed forward", () => {
  afterEach(() => jest.useRealTimers());
  const fillNow = () => jest.useFakeTimers({ now: new Date("2026-11-13T15:00:00Z"), doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  const setTriggers = (triggers: Trigger[]) => (store = { ...store, thesis: rows("thesis").map((t) => (t.ticker === T ? { ...t, triggers } : t)) });
  const buy = () => fx.aapl.thesis.triggers.find((t) => t.action === "ENTER")!;
  const proposeWith = async (args: Record<string, unknown>) => {
    const r = await replayTool("place-trade", "placeTrade", {
      seed: store,
      args,
      // The trigger run's stock, as tactical-run.ts hands it: its schema asks the model for none of it.
      ctx: { runMode: "INTRADAY_TACTICAL", analystId: REPLAY_ANALYST_ID, firedTrigger: { id: buy().id, action: buy().action, ticker: T }, runStock: { ticker: T, thesisId: fx.aapl.thesis.id, triggerId: buy().id }, tradeSize: 14000, maxPositionTotal: 28000 },
      quotes: { [T]: BUY },
    });
    expect(r.refused).toBe(false);
    store = r.db.store as StoreSeed;
    return rows("order").find((o) => o.symbol === T && o.intent === "OPEN")!;
  };
  const sale = { sell_if_below: SALE, sell_reason: fx.aapl.named.stop_basis };

  it("a watch Review of the playbook's, edited (its number, or into another kind by the owner), stays at the fill like every Review (Dave, Dec 9)", async () => {
    const { applyTriggerOps } = await import("@/lib/agent/triggers/ops");
    const ops = [
      { op: "edit" as const, id: WATCH_CLOCK.id, value: 14, rationale: "Every 14 days." },
      { op: "replace" as const, id: WATCH_CLOCK.id, trigger: { id: "", action: "REVIEW" as const, predicate: { watch: "report" as const, is: "before" as const, value: 5 }, rationale: "Five days before the report." } },
    ];
    for (const op of ops) {
      seed();
      const edited = applyTriggerOps({ stored: stockTriggers(), ops: [op], direction: "LONG", status: "WATCHING", actor: op.op === "edit" ? "AGENT" : "PRINCIPAL", mintId: () => "clock-edited" });
      expect(edited.results[0]).toMatchObject({ ok: true });
      const was = edited.triggers.find((t) => t.id === edited.results[0].id)!;
      expect(was.playbook).toBe("WATCH");
      setTriggers(edited.triggers);
      const order = await propose();
      fillNow();
      await approveAndFill(order);
      jest.useRealTimers();
      expect(stockTriggers().some((t) => t.id === was.id)).toBe(true);
    }
  });

  it("a trim size the owner set on the playbook reaches the holding: After the buy puts the Trim on at the owner's size", async () => {
    seed();
    // Settings → Playbook: the owner set BASE_BREAKOUT's Trim to 30%.
    const templates = PLAYBOOK_TEMPLATES.BASE_BREAKOUT.map((t) => (t.action === "TRIM" ? { ...t, trimPct: 30 } : t));
    store = { ...store, account: [accountRow({ autoStopOnBuy: false, requireApprovalBuysPaper: true, playbooks: { BASE_BREAKOUT: templates }, playbooksSeededAt: new Date("2026-11-10T00:00:00Z") })] };
    const order = await proposeWith({ ...fx.aapl.placeTrade, ...sale });
    fillNow();
    await approveAndFill(order);
    jest.useRealTimers();
    expect(stockTriggers().some((t) => t.action === "TRIM")).toBe(false);
    await afterTheBuy(holdingRefs(templates));
    expect(triggerFor(`Trim 30% if above $${TRIM}`)).toMatchObject({ action: "TRIM", trimPct: 30, playbook: "PROPOSAL", rationale: TRIM_REASON });
  });

  it("a playbook trigger never overwrites one the owner wrote: the fill writes none, and After the buy's Trim beside his is refused with why", async () => {
    seed();
    // The owner wrote a Trim himself; the playbook's Trim, at 20% above the pivot, would be one of the same kind.
    const his: Trigger = { id: "owners-trim", action: "TRIM", trimPct: 25, predicate: { watch: "price", is: "above", value: 400 }, rationale: "My own trim.", source: "PRINCIPAL" };
    setTriggers([...stockTriggers(), his]);
    const order = await proposeWith({ ...fx.aapl.placeTrade, ...sale });
    fillNow();
    await approveAndFill(order);
    jest.useRealTimers();
    expect(triggerFor(`Trim 33% if above $${TRIM}`)).toBeUndefined();
    const r = await afterTheBuy();
    expect(triggerFor("Trim 25% if above $400")).toMatchObject({ source: "PRINCIPAL" });
    expect(triggerFor(`Trim 33% if above $${TRIM}`)).toBeUndefined();
    const ops = (r.result.data?.trigger_ops ?? []) as Array<{ ok: boolean; text: string; reason?: string }>;
    const trimRef = playbookRefs(PLAYBOOK_TEMPLATES.BASE_BREAKOUT).find((x) => x.template.action === "TRIM")!.ref;
    expect(ops.find((o) => !o.ok && o.text.includes(`Trim 33% if above $${TRIM}`))?.reason).toBe(`The owner wrote Trim 25% if above $400 on $AAPL, and ${trimRef} would replace it: theirs stays. A trigger the owner set is theirs: you may only tighten their stop, by its id with your reason; say any other change in your note.`);
  });

  it("after an add, the Trim's reference re-prices the playbook's Trim already on the stock, from the chart's new pivot: the same trigger, a new number", async () => {
    seed();
    const order = await propose();
    fillNow();
    await approveAndFill(order);
    jest.useRealTimers();
    await afterTheBuy();
    const before = triggerFor(`Trim 33% if above $${TRIM}`)!;
    // An add after a new base: the average moves to $370 and the chart's pivot to $380, so 20% above it is $456.
    store = { ...store, position: rows("position").map((p) => (p.symbol === T ? { ...p, avgCost: 370 } : p)) };
    mockChart = aaplChart(380);
    let r!: Awaited<ReturnType<typeof afterTheBuy>>;
    try {
      r = await afterTheBuy([playbookRefs(PLAYBOOK_TEMPLATES.BASE_BREAKOUT).find((x) => x.template.action === "TRIM")!.ref]);
    } finally {
      mockChart = aaplChart();
    }
    expect(r.refused).toBe(false);
    expect(triggerFor("Trim 33% if above $456")).toMatchObject({ id: before.id, action: "TRIM", playbook: "PROPOSAL" });
    expect(stockTriggers().filter((t) => t.action === "TRIM")).toHaveLength(1);
  });

  it("a holding from before playbook marks: a reference whose slot holds an unmarked agent trigger re-prices it in place", async () => {
    seed();
    const order = await propose();
    fillNow();
    await approveAndFill(order);
    jest.useRealTimers();
    // An agent's clock written before the playbook marks: no mark, the same slot as the playbook's clock. A holding from
    // then has no marked watch clock beside it (one bought today keeps its watch's, which the fill no longer takes off).
    setTriggers([...stockTriggers().filter((t) => t.id !== WATCH_CLOCK.id), { id: "old-clock", action: "REVIEW", predicate: { watch: "repeat", value: 14 }, rationale: "Every two weeks.", source: "AGENT" }]);
    const clock = playbookRefs(PLAYBOOK_TEMPLATES.BASE_BREAKOUT).find((x) => x.template.writtenOn === "FILL" && (x.template.predicate as { watch?: string }).watch === "repeat")!.ref;
    const r = await afterTheBuy([clock]);
    expect(r.refused).toBe(false);
    expect(triggerFor("Review every 7 days")).toMatchObject({ id: "old-clock" });
    expect(stockTriggers().filter((t) => (t.predicate as { watch?: string }).watch === "repeat")).toHaveLength(1);
  });

  it("sold: it retires as SOLD with its triggers as they were, for the next morning's Just sold look", async () => {
    seed();
    const order = await propose();
    fillNow();
    await approveAndFill(order);
    jest.useRealTimers();
    await afterTheBuy();
    const owners: Trigger = { id: "owners-review", action: "REVIEW", predicate: { watch: "price", is: "below", value: 300 }, rationale: "Under $300 I look again.", source: "PRINCIPAL" };
    setTriggers([...stockTriggers(), owners]);
    const before = stockTriggers();
    const position = rows("position").find((p) => p.symbol === T)!;
    await onStore(430, async () =>
      (await import("@/lib/proposals/thesis-flips")).closeThesisForPosition({ analystId: REPLAY_ANALYST_ID, ticker: T, positionId: String(position.id), closeReason: "TARGET", rationale: null, priceAtTime: 430 }),
    );
    // A sale at a target is a sale like any other: the review decides whether it is watched again (watch_again takes the sale lines off then).
    expect(thesis()).toMatchObject({ status: "RETIRED", retiredReason: "SOLD" });
    expect(stockTriggers()).toEqual(before);
  });
});
