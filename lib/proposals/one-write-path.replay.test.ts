/**
 * One write path per record (docs/plans/TOOLS.md §5, PR 6): every entry point writes the same rows it wrote before
 * the writes moved into saveTriggers, the level rules' own write, one card-ending writer, writeThesisUpdate's
 * transaction form and endWatch. The snapshots were taken on the code before the move and are the proof: a fill,
 * the order reconcile, an expiry, the close pass, approve and reject, a Settings edit (a stock's trigger and an
 * analyst's rule), an agent's trigger edit, stop_watching and withdraw_trade.
 *
 * The rows are production's as of 2026-12-10, with fake ids and made-up share counts and dollars: AAON and LUXE
 * watched (LUXE with its waiting limit buy), GEV held (with its waiting sale), AGIO watched with its named-day
 * review, and Tech Leaders' give-back rule. Prices, levels and dates are as they were. Only the database, the
 * broker, the quote vendors, Inngest, the mail and the clock are doubled.
 */
import { prismaDouble, thesisRow, positionRow, agentConfigRow, accountRow, type PrismaDouble, type Row } from "@/lib/replay";

const NOW = new Date("2026-12-10T19:00:00.000Z");
let mockDb: PrismaDouble;
let mockUuid = 0;
let before: Record<string, Row[]> = {};
const mockSql: Array<{ sql: string; values: unknown[] }> = [];
jest.mock("node:crypto", () => ({ ...jest.requireActual("node:crypto"), randomUUID: () => `uuid-${++mockUuid}` }));
jest.mock("@/lib/prisma", () => ({ get prisma() { return mockDb; } }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: (_c: unknown, _t: unknown, fn: unknown) => fn, send: jest.fn(async () => undefined) } }));
jest.mock("@/lib/alpaca", () => ({
  MARKET_DATA_FEED: "sip",
  getLatestPrice: async () => 100,
  getAccount: async () => ({ cash: "1000000", equity: "1000000", buying_power: "1000000", portfolio_value: "1000000" }),
  placeMarketOrder: async () => ({ id: "alpaca_order_1", status: "accepted" }),
  placeOrder: async () => ({ id: "alpaca_order_1", status: "accepted" }),
  closePositionPartial: async () => ({ id: "alpaca_order_2", status: "accepted" }),
  closePosition: async () => ({ id: "alpaca_order_2", status: "accepted" }),
  cancelOrder: async () => undefined,
  getOrder: async () => null,
  getOrderByClientOrderId: async () => null,
  getPositions: async () => [],
  getOpenOrders: async () => [],
}));
jest.mock("@/lib/market-data/live-quote", () => {
  const q = (c: number) => ({ quote: { c, d: 0, dp: 0, h: c, l: c, o: c, pc: c, t: Math.floor(Date.now() / 1000) }, source: "alpaca" });
  const price = (s: string) => ({ AAON: 86.4, LUXE: 10.5, GEV: 735.31, AGIO: 41.2 })[s.toUpperCase() as "AAON"] ?? 100;
  return { ...jest.requireActual("@/lib/market-data/live-quote"), getLiveQuote: async (s: string) => q(price(s)), getLiveQuotes: async (s: string[]) => Object.fromEntries(s.map((x) => [x.toUpperCase(), q(price(x))])) };
});
jest.mock("@/lib/actions/finnhub.actions", () => ({ getStockQuote: async () => null, getCompanyProfile: async () => null, getCompanyNews: async () => [] }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => undefined }));
jest.mock("@/lib/emails/card-ended", () => ({ sendCardEndedEmail: async () => true }));
jest.mock("@/lib/emails/proposal-pending", () => ({ sendProposalPendingEmail: async () => undefined }));
jest.mock("@/lib/notify/proposal-push", () => ({ sendProposalPendingPush: async () => undefined }));
jest.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

beforeAll(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate", "setTimeout", "setInterval", "clearTimeout", "clearInterval", "queueMicrotask", "hrtime", "performance"] });
  (globalThis as { fetch: unknown }).fetch = async () => {
    throw new Error("no network in a replay");
  };
});
afterAll(() => jest.useRealTimers());

const ACCOUNT = "account_replay";
const USER = "user_replay";
const TECH = "analyst_tech";
const PEAD = "analyst_pead";
const COMP = "analyst_compounder";

const AAON = [
  { id: "t-aaon-buy", action: "ENTER", source: "AGENT", fireMode: "ASK_NOW", playbook: "WATCH", predicate: { is: "above", value: 85.99, watch: "price" }, rationale: "A close above the November 10 gap-day high." },
  { id: "t-aaon-stop", action: "STOP_WATCHING", source: "AGENT", fireMode: "ASK_NOW", playbook: "WATCH", predicate: { is: "below", value: 67.72, watch: "price", settings: { close: true } }, rationale: "A close below the gap-day low fills the gap." },
  { id: "t-aaon-weekly", action: "REVIEW", source: "AGENT", fireMode: "NEXT_MORNING", playbook: "WATCH", predicate: { value: 14, watch: "repeat" }, rationale: "Every two weeks: is a base forming above the gap." },
  { id: "t-aaon-before", action: "REVIEW", source: "AGENT", fireMode: "NEXT_MORNING", predicate: { is: "before", value: 7, watch: "report" }, rationale: "A week before the Q4 report." },
  { id: "t-aaon-after", action: "REVIEW", source: "AGENT", fireMode: "NEXT_MORNING", predicate: { is: "after", value: 1, watch: "report" }, rationale: "The day after the report." },
];
const LUXE = [
  { id: "t-luxe-weekly", action: "REVIEW", source: "AGENT", fireMode: "NEXT_MORNING", playbook: "WATCH", predicate: { value: 7, watch: "repeat" }, rationale: "Weekly: is the 50-day still rising." },
  { id: "t-luxe-buy", action: "ENTER", source: "AGENT", fireMode: "ASK_NOW", playbook: "WATCH", predicate: { match: "all", conditions: [{ is: "near", value: 2, watch: "move", variable: "sma50" }, { is: "above", watch: "price", variable: "sma200" }, { is: "above", value: 1, watch: "move", variable: "prev_close" }] }, rationale: "The day it turns up off the 50-day in a long uptrend." },
  { id: "t-luxe-stop", action: "STOP_WATCHING", source: "AGENT", fireMode: "ASK_NOW", playbook: "WATCH", predicate: { match: "all", conditions: [{ is: "below", watch: "price", settings: { close: true }, variable: "sma50" }, { value: 1.5, watch: "volume" }, { is: "below", value: 1, watch: "move", variable: "prev_close" }] }, rationale: "A close below the 50-day on volume ends the pullback." },
];
const GEV = [
  { id: "t-gev-30", action: "REVIEW", source: "DEFAULT", fireMode: "NEXT_MORNING", predicate: { value: 30, watch: "repeat" }, rationale: "Look at this every 30 days, counting from the last real review." },
  { id: "t-gev-floor", action: "EXIT", source: "PRINCIPAL", fireMode: "ASK_NOW", predicate: { is: "below", value: 730, watch: "price" }, rationale: "Sell if below $730. You set this." },
  { id: "t-gev-add", action: "ADD", source: "AGENT", fireMode: "ASK_NOW", predicate: { is: "above", watch: "price", settings: { close: false }, variable: "sma50" }, rationale: "Back over the 50-day average.", lastFiredAt: "2026-12-09T15:00:00.000Z" },
  { id: "t-gev-low", action: "REVIEW", source: "AGENT", fireMode: "ASK_NOW", predicate: { is: "below", value: 671.79, watch: "price" }, rationale: "The Nov. 25 swing low." },
];
const AGIO = [
  { id: "t-agio-day", action: "REVIEW", source: "AGENT", fireMode: "ASK_NOW", predicate: { is: "on", watch: "from_date", settings: { date: "2026-12-16" } }, rationale: "Read the ASH oral data on Dec 16.", lastFiredAt: "2026-12-09T14:35:00.000Z" },
  { id: "t-agio-after", action: "REVIEW", source: "AGENT", fireMode: "NEXT_MORNING", predicate: { is: "after", value: 1, watch: "report" }, rationale: "The day after the fourth-quarter report." },
];
const GIVE_BACK = { id: "r-tech-giveback", action: "EXIT", source: "PRINCIPAL", fireMode: "ASK_NOW", predicate: { match: "all", conditions: [{ is: "below", value: 20, watch: "move", variable: "peak" }, { is: "above", value: 1, watch: "move", variable: "entry" }] }, rationale: "A leader's give-back: 20% off the high since we bought, while we are still up on the buy." };

const OPENED = new Date("2026-11-30T14:30:00.000Z");
const luxeBuy = positionRow({ id: "pos_luxe", openedAt: OPENED, accountId: ACCOUNT, analystId: PEAD, symbol: "LUXE", status: "PENDING_APPROVAL", environment: "LIVE", quantity: 50, initialQty: 50, avgCost: 10.345, analyst: { name: "PEAD Specialist", tradingEnvironment: "LIVE" } });
const gevHeld = positionRow({ id: "pos_gev", openedAt: OPENED, accountId: ACCOUNT, analystId: COMP, symbol: "GEV", status: "OPEN", environment: "LIVE", quantity: 4, initialQty: 4, avgCost: 800, analyst: { name: "Secular Compounder", tradingEnvironment: "LIVE" } });
const card = (o: Row): Row => ({ userId: USER, environment: "LIVE", status: "AWAITING_APPROVAL", createdAt: new Date("2026-12-07T21:05:20.318Z"), proposedAt: new Date("2026-12-07T21:05:20.318Z"), expiresAt: new Date("2026-12-10T21:00:00.000Z"), rejectionMessage: null, withdrawnReason: null, ...o });
const LUXE_CARD = card({ id: "order_luxe", positionId: "pos_luxe", symbol: "LUXE", side: "BUY", orderType: "LIMIT", limitPrice: 10.66, timeInForce: "DAY", quantity: 50, intent: "OPEN", proposedPrice: 10.345, floor: 9.6, floorReason: "Below the Nov. 20 swing low.", idempotencyKey: "idem-luxe", thesisId: "thesis_luxe", triggerIds: ["t-luxe-buy"], rationale: "The pullback to the 50-day held.", position: luxeBuy });
const GEV_CARD = card({ id: "order_gev", positionId: "pos_gev", symbol: "GEV", side: "SELL", orderType: "MARKET", quantity: 4, intent: "CLOSE", proposedPrice: 735.31, idempotencyKey: "idem-gev", thesisId: "thesis_gev", triggerIds: ["t-gev-floor"], rationale: "Near the owner's floor.", createdAt: new Date("2026-12-07T19:35:19.632Z"), proposedAt: new Date("2026-12-07T14:35:19.632Z"), position: gevHeld });

function seed(over: { thesis?: Record<string, Row>; order?: Row[]; position?: Row[]; thesisUpdate?: Row[]; account?: Row } = {}): void {
  mockUuid = 0;
  mockSql.length = 0;
  const thesis = (id: string, r: Row) => thesisRow({ id, accountId: ACCOUNT, userId: USER, createdAt: new Date("2026-11-18T05:11:42.836Z"), ...r, ...over.thesis?.[id] });
  mockDb = prismaDouble({
    account: [accountRow({ id: ACCOUNT, autoStopOnBuy: true, autoStopPct: 6, holdingMustCarrySale: true, agentsOnlyRaiseStops: true, cardWaitDays: 3, triggers: [], ...over.account })],
    agentConfig: [
      agentConfigRow({ id: TECH, name: "Tech Leaders", accountId: ACCOUNT, triggers: [GIVE_BACK], autoStopOnBuy: true, autoStopPct: 8 }),
      agentConfigRow({ id: PEAD, name: "PEAD Specialist", accountId: ACCOUNT, autoStopOnBuy: null, autoStopPct: 8 }),
      agentConfigRow({ id: COMP, name: "Secular Compounder", accountId: ACCOUNT, autoStopOnBuy: null, autoStopPct: 10 }),
    ],
    thesis: [
      thesis("thesis_aaon", { ticker: "AAON", status: "WATCHING", direction: "LONG", setupId: "EPISODIC_PIVOT", triggers: AAON, analystId: TECH }),
      thesis("thesis_luxe", { ticker: "LUXE", status: "WATCHING", direction: "LONG", setupId: "MA_PULLBACK", triggers: LUXE, analystId: PEAD }),
      thesis("thesis_gev", { ticker: "GEV", status: "HOLDING", direction: "LONG", setupId: "COMPOUNDER_ACCUMULATION", triggers: GEV, analystId: COMP }),
      thesis("thesis_agio", { ticker: "AGIO", status: "WATCHING", direction: "LONG", setupId: null, triggers: AGIO, analystId: PEAD }),
    ],
    position: over.position ?? [gevHeld, luxeBuy].map((p) => ({ ...p })),
    order: over.order ?? [],
    thesisUpdate: over.thesisUpdate ?? [],
  });
  before = asStored();
  (mockDb as unknown as Record<string, unknown>).$executeRaw = async (s: TemplateStringsArray, ...values: unknown[]) => {
    mockSql.push({ sql: [...s].join("?"), values });
    return 0;
  };
}

/** A ThesisUpdate column left out of a create is stored as its default: null, or the schema's `@default`. */
const LINE_DEFAULTS: Row = { fieldChanges: {}, priceAtTime: null, positionAtTime: null, rationale: null, triggerId: null, signalIds: [], runId: null, tradeId: null, verdict: null, answersUpdateId: null, triggerAction: null, triggerCondition: null };

const asStored = (): Record<string, Row[]> => {
  const store = JSON.parse(JSON.stringify(mockDb.store)) as Record<string, Row[]>;
  store.thesisUpdate = (store.thesisUpdate ?? []).map((u) => ({ ...LINE_DEFAULTS, ...u }));
  return store;
};

/** Every row the write made or changed, by model, in the store's order, as Postgres stores it, and the raw SQL it ran. */
const written = () => {
  const after = asStored();
  const rows = Object.fromEntries(
    Object.entries(after)
      .map(([model, list]) => [model, list.filter((r) => JSON.stringify(r) !== JSON.stringify((before[model] ?? []).find((b) => b.id === r.id)))] as const)
      .filter(([, list]) => list.length > 0),
  );
  return { rows, sql: mockSql };
};
const step = { run: async (_n: string, f: () => unknown) => f(), sendEvent: async () => undefined };
const ctx = { accountId: ACCOUNT, actorUserId: USER };
const toolCtx = (analystId: string) => ({ runId: "run_replay", userId: USER, accountId: ACCOUNT, analystId, runMode: "MORNING_PLAN", runEnvironment: "LIVE", groupId: (p: string) => p });

describe("each entry point writes the rows it wrote before the writes moved (2026-12-10)", () => {
  it("a fill: AAON's buy approved at $86.40, filled at $87.10; the fill arms its floor and moves it to the stock", async () => {
    const pos = positionRow({ id: "pos_aaon", openedAt: OPENED, accountId: ACCOUNT, analystId: TECH, symbol: "AAON", status: "PENDING_APPROVAL", environment: "LIVE", quantity: 20, initialQty: 20, avgCost: 86.4, analyst: { name: "Tech Leaders", tradingEnvironment: "LIVE" } });
    seed({ position: [pos, { ...gevHeld }], order: [card({ id: "order_aaon", positionId: "pos_aaon", symbol: "AAON", side: "BUY", orderType: "MARKET", quantity: 20, intent: "OPEN", floor: 79.1, floorReason: "Under the gap.", idempotencyKey: "idem-aaon", thesisId: "thesis_aaon", triggerIds: ["t-aaon-buy"], expiresAt: new Date("2026-12-11T21:00:00.000Z"), position: pos })] });
    const { approveProposal } = await import("./execute");
    const { __test__: reconcile } = await import("@/lib/inngest/functions/reconcile-orders");
    await approveProposal("order_aaon", USER);
    const o = (mockDb.store.order as Row[])[0];
    await reconcile.applyFillByIntent({ ...o, position: undefined } as never, 87.1, 20, NOW);
    expect(written()).toMatchSnapshot();
  });

  it("the order reconcile: GEV's stop when buying, set 10% under $800 at the approval, moves 10% under the $812 paid", async () => {
    const floor = { id: "t-gev-auto", action: "EXIT", source: "PRINCIPAL", fireMode: "DO_IT", predicate: { watch: "price", is: "below", value: 720 }, rationale: "Sell if below $720." };
    seed({
      thesis: { thesis_gev: { triggers: [...GEV.filter((t) => t.action !== "EXIT"), floor] } },
      thesisUpdate: [{ id: "update_promoted", thesisId: "thesis_gev", type: "STATUS_CHANGED", summary: "Promoted GEV LONG WATCHING → HOLDING on its fill", fieldChanges: {}, priceAtTime: 800, tradeId: "pos_gev", signalIds: [], timestamp: new Date("2026-12-10T18:00:00.000Z") }],
      order: [{ id: "order_gev_buy", positionId: "pos_gev", userId: USER, environment: "LIVE", symbol: "GEV", side: "BUY", orderType: "MARKET", quantity: 4, status: "PENDING", intent: "OPEN", thesisId: "thesis_gev", triggerIds: [], createdAt: NOW }],
    });
    const { __test__: reconcile } = await import("@/lib/inngest/functions/reconcile-orders");
    await reconcile.applyFillByIntent((mockDb.store.order as Row[])[0] as never, 812, 4, NOW);
    expect(written()).toMatchSnapshot();
  });

  it("a filled add takes GEV's fired add trigger off", async () => {
    seed();
    const { takeOffFilled } = await import("@/lib/agent/triggers/filled");
    await takeOffFilled({ thesisId: "thesis_gev", intent: "ADD", triggerIds: [], priceAtTime: 741.2 });
    expect(written()).toMatchSnapshot();
  });

  it("an expiry: LUXE's buy and GEV's sale lapse at the Dec 10 bell", async () => {
    seed({ order: [{ ...LUXE_CARD }, { ...GEV_CARD }] });
    jest.setSystemTime(new Date("2026-12-10T21:30:00.000Z"));
    try {
      const { proposalExpiry } = (await import("@/lib/inngest/functions/proposal-expiry")) as unknown as { proposalExpiry: (a: unknown) => Promise<unknown> };
      await proposalExpiry({ step });
    } finally {
      jest.setSystemTime(NOW);
    }
    expect(written()).toMatchSnapshot();
  });

  it("the close pass: AGIO's Dec 16 review fired and answered comes off", async () => {
    seed({ thesisUpdate: [{ id: "update_answer", thesisId: "thesis_agio", type: "REVIEWED", summary: "Reviewed AGIO thesis", fieldChanges: {}, triggerId: "t-agio-day", runId: "run_replay", signalIds: [], timestamp: new Date("2026-12-09T15:10:00.000Z") }] });
    const { takeOffSpentDays } = await import("@/lib/agent/triggers/spent-days");
    await takeOffSpentDays({ thesisId: "thesis_agio", priceAtTime: 41.2 });
    expect(written()).toMatchSnapshot();
  });

  it("approve: the owner approves GEV's sale", async () => {
    seed({ order: [{ ...GEV_CARD, expiresAt: new Date("2026-12-11T21:00:00.000Z") }] });
    const { approveProposal } = await import("./execute");
    await approveProposal("order_gev", USER);
    expect(written()).toMatchSnapshot();
  });

  it("reject: the owner declines LUXE's buy with a note", async () => {
    seed({ order: [{ ...LUXE_CARD }] });
    const { rejectProposal } = await import("./execute");
    await rejectProposal("order_luxe", "Not into a report.", USER);
    expect(written()).toMatchSnapshot();
  });

  it("a Settings edit: the owner moves GEV's floor to $740, then removes AAON's weekly look", async () => {
    seed();
    const edit = await import("@/lib/actions/thesis-edit");
    await edit.applyTriggerReplace("thesis_gev", "t-gev-floor", { action: "EXIT", predicate: { watch: "price", is: "below", value: 740 } } as never, ctx);
    await edit.applyTriggerDelete("thesis_aaon", "t-aaon-weekly", ctx);
    expect(written()).toMatchSnapshot();
  });

  it("a Settings edit on an analyst's rule: Tech Leaders' give-back moves to 18%, which clears its fires on every stock", async () => {
    seed({ thesis: { thesis_gev: { triggerState: { "r-tech-giveback": { firedAt: "2026-12-08T15:00:00.000Z" } } } } });
    // The one change from before: the raw SQL that clears the rule's fires gained the account's scope (`"accountId" = ?`).
    const level = await import("@/lib/actions/level-triggers");
    const moved = { match: "all", conditions: [{ is: "below", value: 18, watch: "move", variable: "peak" }, { is: "above", value: 1, watch: "move", variable: "entry" }] };
    await level.replaceLevelTrigger("ANALYST", TECH, "r-tech-giveback", { action: "EXIT", predicate: moved, fireMode: "ASK_NOW", rationale: GIVE_BACK.rationale } as never, ctx);
    await level.addLevelTrigger("ACCOUNT", ACCOUNT, { action: "REVIEW", predicate: { watch: "repeat", value: 45 } } as never, ctx);
    await level.deleteLevelTrigger("ANALYST", TECH, "r-tech-giveback", ctx);
    expect(written()).toMatchSnapshot();
  });

  it("an agent's trigger edit: Tech Leaders takes AAON's weekly look off with edit_triggers", async () => {
    seed();
    const { editTriggers } = await import("@/lib/agent/tools/edit-triggers");
    await editTriggers(toolCtx(TECH) as never).execute!({ thesis_id: "thesis_aaon", remove: [{ id: "t-aaon-weekly", reason: "The report review covers it." }] } as never, {} as never);
    expect(written()).toMatchSnapshot();
  });

  it("stop_watching: PEAD stops watching LUXE, and its waiting buy is withdrawn", async () => {
    seed({ order: [{ ...LUXE_CARD }] });
    const { stopWatching } = await import("@/lib/agent/tools/stop-watching");
    await stopWatching(toolCtx(PEAD) as never).execute!({ thesis_id: "thesis_luxe", reason: "The CEO's sale says the turnaround has lost its sponsor." } as never, {} as never);
    expect(written()).toMatchSnapshot();
  });

  it("withdraw_trade: PEAD takes its LUXE buy back", async () => {
    seed({ order: [{ ...LUXE_CARD }] });
    const { withdrawTrade } = await import("@/lib/agent/tools/withdraw-trade");
    await withdrawTrade(toolCtx(PEAD) as never).execute!({ ticker: "LUXE" } as never, {} as never);
    expect(written()).toMatchSnapshot();
  });
});
