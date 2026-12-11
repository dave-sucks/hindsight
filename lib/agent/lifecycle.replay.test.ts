/**
 * lifecycle.replay.test.ts — a stock's whole life, end to end, after the
 * level columns went (2026-11-16): a stock has triggers and nothing else.
 *
 * HTFL's real Writer mint (2026-11-13 18:46 ET), then every step a stock
 * goes through, each one through the code path production takes, on one
 * database carried from step to step:
 *
 *   1. the mint lands WATCHING with its buy, its Stop watching triggers (on
 *      the close), its review and its playbook's watch clock (marked WATCH);
 *      what the agent reads back is the triggers' sentences, never a price
 *      key;
 *   2. the buy fires: place_trade with sell_if_below and sell_reason; the
 *      pending position saves them and the size reads the sell price;
 *   3. approved, then filled: the buy, the Stop watching trigger and the
 *      playbook's watch clock come off, the review written by hand stays,
 *      "Sell if below" goes on with its reason, the playbook's Trim goes on
 *      at the chart's prior high, the playbook's triggers written at the
 *      fill go on, the stock is HOLDING;
 *   4. the "Sell if below" line fires: the sale's label comes from it;
 *   5. a sale that keeps the stock on watch takes its Sell lines off;
 *   6. another watch's Stop watching line fires: it retires, and its waiting
 *      buy is withdrawn;
 *   7. the homepage Activity shows each of those once, with its label.
 *
 * Only the database, the broker, the quote vendors, the chart at the fill
 * and the clock are doubled.
 */
import type { z } from "zod";
import { ratedNow } from "@/lib/replay/rated";
import raw from "@/lib/agent/__fixtures__/lifecycle-htfl-2026-11-13.json";
import {
  replayTool,
  prismaDouble,
  oldLevelFieldsAsTriggerOps,
  triggerSentences,
  agentConfigRow,
  accountRow,
  thesisRow,
  positionRow,
  REPLAY_ANALYST_ID,
  REPLAY_USER_ID,
  REPLAY_ACCOUNT_ID,
  type Row,
} from "@/lib/replay";
import type { StoreSeed } from "@/lib/replay/prisma-double";
import { validateThesisDecision, type ThesisDecisionInput, type ValidatedThesisDecision } from "@/lib/agent/thesis-research/decision";
import { protectiveExitCloseReason } from "@/lib/agent/triggers/types";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import type { Trigger } from "@/lib/agent/triggers/types";
import type * as Writer from "@/lib/agent/run-thesis-writer";
import { PLAYBOOK_TEMPLATES } from "@/lib/agent/knowledge/playbook-templates";

const fx = raw as unknown as { run: { id: string; ticker: string; price: number }; decision: Record<string, unknown> };
const T = "HTFL";
const OLD_KEYS = /entry_?price|target_?price|stop_?loss/i;
/** A trigger run's model call on a fired buy: the sale comes with it. */
const SALE = 48.61;
const SALE_REASON = "Below $48.61 the 50-day failed as support and the pullback is a trend break: 1 ATR under the average.";
/** The chart a key is priced from (lib/proposals/fill-chart.ts): only the numbers the playbook's triggers read. */
jest.mock("@/lib/proposals/fill-chart", () => ({
  loadFillChart: async () => ({ price: 52.18, swings: { lastHigh: { price: 60.56, date: "2026-10-29" }, lastLow: null }, gaps: [], base: null, range: { high20: 60.56, low20: 47.9, high52w: 60.56, low52w: 30, pctBelow52wHigh: 14, pctAbove52wLow: 74 } }),
}));

// ── The one database the steps share ──────────────────────────────────────
let store: StoreSeed = {
  agentConfig: [agentConfigRow({ setupIds: ["MA_PULLBACK"], autoStopOnBuy: null, autoStopPct: null })],
  account: [accountRow({ autoStopOnBuy: false, requireApprovalBuysPaper: true, requireApprovalSellsPaper: true })],
};
const rows = (table: string) => (store[table as keyof StoreSeed] ?? []) as Row[];
const thesisOf = (ticker = T) => rows("thesis").find((t) => t.ticker === ticker && t.status !== "RETIRED") ?? rows("thesis").find((t) => t.ticker === ticker)!;
const triggersOf = (ticker = T) => (thesisOf(ticker).triggers ?? []) as Trigger[];

/** Run code against the shared database, with the broker and quotes doubled; keep what it wrote. */
async function onStore<R>(price: number, fn: () => Promise<R>): Promise<R> {
  const db = prismaDouble(store);
  let out!: R;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    jest.doMock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => ({ keyId: "PKTEST", secretKey: "s", baseUrl: "https://paper-api.alpaca.markets" }) }));
    jest.doMock("@/lib/alpaca", () => ({
      placeMarketOrder: async () => ({ id: `alpaca_${Math.random().toString(36).slice(2)}`, status: "accepted" }),
      closePositionPartial: async () => ({ id: "alpaca_close", status: "accepted" }),
      closePosition: async () => ({ id: "alpaca_close", status: "accepted" }),
      getLatestPrice: async () => price,
      // The account's cash: Use margin is off, so the approval checks the buy against it (lib/trading/margin.ts).
      getAccount: async () => ({ cash: "1000000" }),
      getLatestPrices: async () => ({ [T]: price }),
      getOrder: jest.fn(),
      getOrderByClientOrderId: jest.fn(),
    }));
    jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: jest.fn() } }));
    out = await fn();
  });
  store = db.store as StoreSeed;
  return out;
}

/** A tool through the replay harness, on the shared database. */
async function tool(module: string, exportName: string, args: Record<string, unknown>, ctx: Record<string, unknown>, price: number) {
  const r = await replayTool(module, exportName, { seed: store, args, ctx, quotes: { [T]: price } });
  if (r.crashed) throw new Error(`${exportName} crashed: ${JSON.stringify(r.result).slice(0, 1500)}`);
  store = r.db.store as StoreSeed;
  return r;
}

const proposalOf = (intent: string) => rows("order").filter((o) => o.symbol === T && o.intent === intent).at(-1)!;
/** The double joins nothing: an order carries its position inline, as the approval and the fill read it. */
function withItsPosition(order: Row): Row {
  const position = rows("position").find((p) => p.id === order.positionId);
  store = { ...store, order: rows("order").map((o) => (o.id === order.id ? { ...o, position } : o)) };
  return { ...order, position };
}

/** HTFL's recorded decision as the Writer sends it now: the thesis fields and its playbook; its levels are its own triggers, added after the save. */
function htflDecision(): { decision: ValidatedThesisDecision; own: unknown[] } {
  const { add_triggers, ...rest } = oldLevelFieldsAsTriggerOps(fx.decision, [], "LONG");
  const v = validateThesisDecision(ratedNow(rest as unknown as ThesisDecisionInput), { mode: "mint", existingStatus: null, currentPrice: fx.run.price });
  expect(v.errors).toEqual([]);
  expect("riskReward" in v).toBe(false);
  return { decision: v.decision as ValidatedThesisDecision, own: (add_triggers ?? []) as unknown[] };
}

/** The Writer's own save-call builder and result reader, and the save's schema. */
async function writerSave() {
  let w!: typeof Writer;
  let schema!: z.ZodTypeAny;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));
    w = await import("@/lib/agent/run-thesis-writer");
    const { recordThesis } = await import("@/lib/agent/tools/record-thesis");
    schema = (recordThesis({ runMode: "THESIS_WRITER" } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
  });
  return { build: w.buildWriterSaveCall, read: w.readWriterSaveResult, schema };
}

describe("HTFL's whole life, from the Writer's mint to the homepage", () => {
  afterAll(() => jest.useRealTimers());

  it("1. the Writer's real mint lands WATCHING; after the save it trades the playbook's pullback buy for its own on the close and adds its own Stop watching line and its review, and the playbook's Stop watching line stays while a buy does; the agent reads sentences back", async () => {
    const { build, schema } = await writerSave();
    const { decision, own } = htflDecision();
    const call = build({ childRunId: fx.run.id, analystId: REPLAY_ANALYST_ID, ticker: T, mode: "mint", reason: "discovery" } as never, { currentPrice: fx.run.price, priceStructure: null } as never, decision, null, (id) => PLAYBOOK_TEMPLATES[id as keyof typeof PLAYBOOK_TEMPLATES]);
    expect(call.toolName).toBe("record_thesis");
    expect(JSON.stringify(call.toolArgs)).not.toMatch(OLD_KEYS);
    const args = schema.parse(call.toolArgs) as Record<string, unknown>;

    const r = await tool("record-thesis", "recordThesis", args, { runMode: "THESIS_WRITER", analystId: REPLAY_ANALYST_ID }, fx.run.price);
    expect(r.refused).toBe(false);
    // The double joins nothing: the new row carries its run inline, as the database's join would give it.
    store = { ...store, thesis: rows("thesis").map((t) => (t.researchRun ? t : { ...t, researchRun: { agentConfigId: REPLAY_ANALYST_ID, environment: "PAPER", agentConfig: { name: "PEAD Specialist", setupIds: ["MA_PULLBACK"] } } })) };
    expect(thesisOf()).toMatchObject({ status: "WATCHING", direction: "LONG", setupId: "MA_PULLBACK" });
    expect(triggersOf().map((t) => t.playbook)).toEqual(["WATCH", "WATCH", "WATCH"]);
    // The Writer's tailoring after the save: edit_triggers, each change with its reason.
    const [near50, , under50] = triggersOf();
    const edited = await tool(
      "edit-triggers",
      "editTriggers",
      { thesis_id: thesisOf().id, remove: [{ id: near50.id, reason: "HTFL buys the reclaim on the close, not a touch of the 50-day." }, { id: under50.id, reason: "The watch ends under the last swing low." }], add: own },
      { runMode: "THESIS_WRITER", analystId: REPLAY_ANALYST_ID },
      fx.run.price,
    );
    expect(edited.refused).toBe(false);
    // A Stop watching line comes off only with the stock's buy (#1115): the new buy keeps the playbook's line on, and the rest of the call lands.
    const ops = (edited.result.data as { trigger_ops?: Array<{ id: string; ok: boolean }> }).trigger_ops ?? [];
    // The reply names each trigger by its short id (short-id.ts).
    expect(ops.find((o) => under50.id.startsWith(o.id))).toMatchObject({ ok: false });
    expect(triggerSentences(thesisOf())).toEqual([
      "Review every 7 days",
      "Stop watching if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close",
      "Buy if above $51.94 · only on the close",
      "Stop watching if below $46.50 · only on the close",
      "Review if above $60.56",
    ]);
    // The playbook's triggers carry its mark; the triggers the Writer wrote by hand don't.
    expect(triggersOf().map((t) => t.playbook ?? null)).toEqual(["WATCH", "WATCH", null, null, null]);
    expect(JSON.stringify(r.result)).not.toMatch(OLD_KEYS);
    expect(thesisOf()).not.toHaveProperty("entryPrice");
  });

  it("2. the buy fires: place_trade names its sale; the pending position holds it; the size is the analyst's trade size", async () => {
    const buy = triggersOf().find((t) => t.action === "ENTER")!;
    const r = await tool(
      "place-trade",
      "placeTrade",
      { ticker: T, direction: "LONG", entry_price: 52.1, thesis_id: thesisOf().id, entry_rationale: "HTFL closed back above its 50-day at $52.10 on volume: the pullback held. Buying at $52.10, sell if below $48.61.", sell_if_below: SALE, sell_reason: SALE_REASON, size: "full" },
      // The trigger run's tools carry the analyst's two settings (tactical-run.ts).
      { runMode: "INTRADAY_TACTICAL", analystId: REPLAY_ANALYST_ID, firedTrigger: { id: buy.id, action: buy.action, ticker: T }, tradeSize: 14000, maxPositionTotal: 28000 },
      52.1,
    );
    expect(r.refused).toBe(false);
    const order = proposalOf("OPEN");
    expect(order.status).toBe("AWAITING_APPROVAL");
    const position = rows("position").find((p) => p.id === order.positionId)!;
    expect(position).toMatchObject({ status: "PENDING_APPROVAL" });
    // The buy's floor and its reason are on its order; the fill writes them as the floor trigger (g-floor-copy).
    expect(order).toMatchObject({ floor: SALE, floorReason: SALE_REASON });
    expect(position).not.toHaveProperty("stopLoss");
    expect(position.targetPrice ?? null).toBeNull();
    // A full buy of the analyst's $14,000 trade size at $52.10; the sale decides when it sells, not how much.
    expect(position.quantity).toBe(268);
    // The reply opens with the position in the account's terms (expert review 4.1), then the size.
    const sizing = r.result.data?.sizing as string[];
    expect(sizing[0]).toBe("The position: 268 shares, $14,000, 14.0% of the account. Floor $48.61, 6.7% under the buy, set by the agent, not the playbook. It loses $935 at the floor ($48.61).");
    expect(sizing.join(" ")).toContain("A full buy: $14,000, this analyst's trade size, about 268 shares.");
    // The thesis is still a watch until the fill.
    expect(thesisOf().status).toBe("WATCHING");
  });

  it("3. approved, then filled: the watch's lines come off, Sell if below goes on with its reason, HOLDING; the playbook's other triggers are After the buy's", async () => {
    const order = proposalOf("OPEN");
    jest.useFakeTimers({ now: new Date("2026-11-17T15:00:00Z"), doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    withItsPosition(order);
    const outcome = await onStore(52.1, async () => (await import("@/lib/proposals/execute")).approveProposal(String(order.id), REPLAY_USER_ID));
    expect(outcome).toMatchObject({ ok: true, intent: "OPEN" });
    const approved = withItsPosition(rows("order").find((o) => o.id === order.id)!);
    await onStore(52.18, async () => {
      const { __test__ } = await import("@/lib/inngest/functions/reconcile-orders");
      await __test__.applyFillByIntent(approved as never, 52.18, Number(approved.quantity), new Date());
    });
    jest.useRealTimers();
    expect(thesisOf().status).toBe("HOLDING");
    const said = triggerSentences(thesisOf());
    expect(said.some((s) => s.startsWith("Buy if"))).toBe(false);
    expect(said.some((s) => s.startsWith("Stop watching"))).toBe(false);
    expect(said).toContain(`Sell if below $${SALE}`);
    expect(triggersOf().find((t) => sentenceOf(t) === `Sell if below $${SALE}`)!.rationale).toBe(SALE_REASON);
    // Nothing else is stamped: MA_PULLBACK's Trim, its reviews and its 50-day sale are After the buy's to put on
    // (lib/proposals/after-buy.ts). Every Review stays, the one written by hand and the watch's clock (Dave, Dec 9).
    expect(said.some((s) => s.startsWith("Trim"))).toBe(false);
    expect(said).toContain("Review if above $60.56");
    expect(triggersOf().filter((t) => t.playbook === "PROPOSAL" || t.playbook === "FILL")).toEqual([]);
    expect(triggersOf().filter((t) => t.playbook === "WATCH").map((t) => t.action)).toEqual(["REVIEW"]);
    expect(rows("position").find((p) => p.id === order.positionId)).toMatchObject({ status: "OPEN", avgCost: 52.18 });
  });

  it("4. the Sell if below line fires on the holding: the sale's label comes from it, whatever the agent called it", async () => {
    const sale = triggersOf().find((t) => t.action === "EXIT" && sentenceOf(t) === `Sell if below $${SALE}`)!;
    const label = protectiveExitCloseReason(sale.predicate, "LONG");
    expect(label).toBe("STOP");
    const r = await tool(
      "sell",
      "sell",
      { ticker: T },
      { runMode: "INTRADAY_TACTICAL", analystId: REPLAY_ANALYST_ID, protectiveExitReason: label, protectiveExitTriggerLabel: sentenceOf(sale), firedTrigger: { id: sale.id, action: sale.action, ticker: T } },
      48.2,
    );
    expect(r.refused).toBe(false);
    expect(proposalOf("CLOSE")).toMatchObject({ status: "AWAITING_APPROVAL", closeReason: "STOP" });
  });

  it("5. the sale approved: the stock retires as SOLD, for the next morning's Just sold look", async () => {
    const order = proposalOf("CLOSE");
    withItsPosition(order);
    const outcome = await onStore(48.2, async () => (await import("@/lib/proposals/execute")).approveProposal(String(order.id), REPLAY_USER_ID));
    expect(outcome).toMatchObject({ ok: true, intent: "CLOSE" });
    const approved = withItsPosition(rows("order").find((o) => o.id === order.id)!);
    await onStore(48.2, async () => {
      const { __test__ } = await import("@/lib/inngest/functions/reconcile-orders");
      await __test__.applyFillByIntent(approved as never, 48.2, Number(approved.quantity), new Date());
    });
    expect(rows("position").find((p) => p.id === order.positionId)).toMatchObject({ status: "CLOSED", closeReason: "STOP" });
    expect(thesisOf()).toMatchObject({ status: "RETIRED", retiredReason: "SOLD" });
  });

  it("6. another watch's Stop watching line closes below: it retires, and its waiting buy is withdrawn", async () => {
    const line = { id: "line-angx", action: "STOP_WATCHING", predicate: { watch: "price", is: "below", value: 4, settings: { close: true } }, rationale: "Below $4 the setup is over."} as Trigger;
    const watch = thesisRow({ id: "thesis_angx", ticker: "ANGX", status: "WATCHING", direction: "LONG", triggers: [line] });
    const pending = positionRow({ id: "pos_angx", symbol: "ANGX", status: "PENDING_APPROVAL" });
    store = {
      ...store,
      thesis: [...rows("thesis"), watch],
      position: [...rows("position"), pending],
      order: [...rows("order"), { id: "order_angx", positionId: pending.id, position: pending, userId: REPLAY_USER_ID, environment: "PAPER", symbol: "ANGX", side: "BUY", orderType: "MARKET", quantity: 100, status: "AWAITING_APPROVAL", intent: "OPEN", floor: 3.8, thesisId: watch.id, triggerIds: [], createdAt: new Date(), expiresAt: null }],
    };
    const out = await onStore(3.9, async () => (await import("@/lib/agent/triggers/stop-watching")).stopWatching({ thesisId: "thesis_angx", trigger: line, priceAtTime: 3.9 }));
    expect(out.retired).toBe(true);
    expect(rows("thesis").find((t) => t.id === "thesis_angx")).toMatchObject({ status: "RETIRED", retiredReason: "DROPPED", closeReason: "Stop watching if below $4 · only on the close" });
    expect(rows("order").find((o) => o.id === "order_angx")).toMatchObject({ status: "WITHDRAWN" });
    expect(rows("position").find((p) => p.id === "pos_angx")).toMatchObject({ status: "CANCELLED" });
  });

  it("7. the homepage Activity shows each step once, with its label", async () => {
    const { activityFeed } = await import("@/lib/thesis/activity-feed");
    const { accountActivityLine } = await import("@/lib/thesis/account-activity");
    const { wasProposed } = await import("@/lib/proposals/staged");
    // The rows loadAccountActivity reads: each stock's orders, the notes stamped with them, and its status lines (account-activity.server.ts).
    const orderIds = new Set(rows("order").map((o) => String(o.id)));
    const lines = rows("thesisUpdate").filter((u) => (u.fieldChanges as { status?: unknown } | null)?.status != null || (u.tradeId != null && orderIds.has(String(u.tradeId))));
    const feed = rows("thesis").flatMap((t) => {
      const items = activityFeed({
        updates: lines.filter((u) => u.thesisId === t.id) as never,
        orders: rows("order").filter((o) => o.thesisId === t.id) as never,
      });
      return items.flatMap((i) => accountActivityLine(i, String(t.ticker)) ?? []);
    });
    // Every proposal's steps, as the stock's tab shows them: its Proposed line, then how it ended.
    const proposals = rows("order").filter((o) => wasProposed(o as never));
    const of = (ticker: string, kind: string) => feed.filter((l) => l.ticker === ticker && l.kind === kind);
    // No line twice.
    expect(new Set(feed.map((l) => l.id)).size).toBe(feed.length);
    // 1. the mint: one watch line (5. the sale retires the stock; the Just sold look decides the rest).
    expect(of(T, "watching")).toHaveLength(1);
    // 2–3. the buy's proposal with its reason, then the buy once, at its fill; and the stock becoming a holding.
    // Its label says Trade · Buy; the text after it is the trade's sentence, at the fill.
    expect(of(T, "bought").map((l) => [l.trade, l.text])).toEqual([[{ action: "BUY", state: "filled" }, "Bought 268 shares, $13,984.24 cost"]]);
    const buy = rows("order").find((o) => o.symbol === T && o.intent === "OPEN")!;
    expect(feed.find((l) => l.id === `order:${String(buy.id)}:proposed`)?.detail).toContain("sell if below $48.61");
    expect(of(T, "proposed")).toHaveLength(proposals.filter((o) => o.symbol === T).length);
    expect(of(T, "holding")).toHaveLength(1);
    // 4. the sale, once, at its fill, with its loss on the $52.18 cost.
    const sold = of(T, "sold");
    expect(sold).toHaveLength(1);
    expect(sold[0].gain?.dollar).toBeCloseTo((48.2 - 52.18) * 268, 2);
    // 6. the other watch, ended by its own line.
    expect(of("ANGX", "stopped-watching").map((l) => l.text)).toEqual(["Trigger: Stop watching if below $4 · only on the close"]);
    // Nothing on the page names a level of ours.
    expect(JSON.stringify(feed)).not.toMatch(OLD_KEYS);
    // 5. the stock off Holding, once.
    expect(of(T, "closed")).toHaveLength(1);
    expect(feed).toHaveLength(6 + proposals.length);
  });
});

/**
 * The chat's discovery path, check-only. The owner's chat (no analyst
 * pinned) sends HTFL to the Writer for the analyst it names; the Writer's
 * model call is the recorded one, and its save goes through the Writer's
 * check (checkDecisionAgainstSave's three steps: the save call, the save's
 * schema, record_thesis in check-only mode). Nothing is saved.
 */
describe("the chat's discovery path, check-only", () => {
  it("dispatch_thesis_research from the chat starts a Writer for the analyst it names; the Writer's decision passes the save's check and nothing is saved", async () => {
    const sent: Array<{ name: string; data: Record<string, unknown> }> = [];
    const chatRun = { id: "run_chat", accountId: REPLAY_ACCOUNT_ID, status: "RUNNING", mode: "PRINCIPAL_CHAT", agentConfigId: null, parameters: {}, startedAt: new Date(), completedAt: null };
    const d = await replayTool("dispatch-thesis-research", "dispatchThesisResearch", {
      seed: { agentConfig: [agentConfigRow({ setupIds: ["MA_PULLBACK"] })], account: [accountRow()], researchRun: [chatRun] },
      args: { ticker: T, brief: "HTFL beat and raised, then sold off 17%. Write it on the 50-day pullback.", analyst_id: REPLAY_ANALYST_ID },
      ctx: { runId: chatRun.id, runMode: "PRINCIPAL_CHAT", analystId: undefined },
      mocks: {
        "@/lib/market-data/sec-filings": () => ({ ...jest.requireActual("@/lib/market-data/sec-filings"), fetchBookFilings: async () => ({ byTicker: new Map() }) }),
        "@/lib/inngest/client": () => ({ inngest: { createFunction: () => ({}), send: async (e: (typeof sent)[number]) => void sent.push(e) } }),
      },
    });
    expect(d.refused).toBe(false);
    expect(d.result.summary).toMatch(/^Dispatched thesis-writer for \$HTFL \(mint\)/);
    const writer = d.db.store.researchRun.find((r) => r.mode === "THESIS_WRITER")!;
    expect(writer).toMatchObject({ agentConfigId: REPLAY_ANALYST_ID, parentRunId: chatRun.id });
    expect(sent).toEqual([expect.objectContaining({ name: "app/thesis.write.requested", data: expect.objectContaining({ childRunId: writer.id, ticker: T, mode: "mint" }) })]);

    const { build, read, schema } = await writerSave();
    const call = build(sent[0].data as never, { currentPrice: fx.run.price, priceStructure: null } as never, htflDecision().decision, null, (id) => PLAYBOOK_TEMPLATES[id as keyof typeof PLAYBOOK_TEMPLATES]);
    expect(JSON.stringify(call.toolArgs)).not.toMatch(OLD_KEYS);
    const r = await replayTool("record-thesis", "recordThesis", {
      seed: d.db.store,
      args: schema.parse(call.toolArgs) as Record<string, unknown>,
      ctx: { runId: writer.id, runMode: "THESIS_WRITER", analystId: REPLAY_ANALYST_ID, dryRun: true },
      quotes: { [T]: fx.run.price },
    });
    expect(read("record_thesis", r.result as never)).toMatchObject({ wouldSave: true, error: null });
    expect(r.db.store.thesis ?? []).toEqual([]);
    expect(r.db.store.thesisUpdate ?? []).toEqual([]);
  });
});
