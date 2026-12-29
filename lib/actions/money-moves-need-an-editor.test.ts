/**
 * Every action a browser can call that sells, cancels, or creates, changes or
 * moves an analyst: signed in, an owner or an editor, on your own account.
 *
 * Before this, Close and Cancel checked nothing (any position id sold, Live
 * included, as "your own click"), the reconcile actions and promote / demote /
 * delete took any member, and delete and cancel used Paper keys on Live
 * positions. Delete became Retire on 2026-12-10 (ER-134): nothing is deleted. The holdings are production's on 2026-11-19: PEAD Specialist,
 * Live, holding NVDA and IOT.
 */
let mockUser: { id: string } | null = { id: "owner_1" };
let mockRole: string | null = "OWNER";
let mockPartFill = false;
/** What the broker says of the order after the cancel request. */
let mockAfterCancel: Record<string, unknown> | null = null;
let mockLookupFails = false;
jest.mock("@/lib/auth/session", () => ({ getSessionUser: async () => mockUser }));
jest.mock("@/lib/auth/account", () => ({
  getAccountId: async () => "acct_1",
  getUserRole: async () => mockRole,
  getOwnerUserId: async () => "owner_1",
}));

/** Every database call, as "model.op"; one that a test did not answer throws. */
const mockDb = jest.fn<unknown, [string, { where?: Record<string, unknown> }?]>();
const mockPrisma: Record<string, unknown> = new Proxy({}, {
  get: (_t, name: string) =>
    name === "$transaction"
      ? async (work: unknown) => (typeof work === "function" ? work(mockPrisma) : Promise.all(work as Promise<unknown>[]))
      : new Proxy({}, { get: (_m, op: string) => async (args: { where?: Record<string, unknown> }) => mockDb(`${name}.${op}`, args) }),
});
jest.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

const mockBroker = jest.fn<Promise<unknown>, unknown[]>();
jest.mock("@/lib/alpaca", () => ({
  closePosition: (...a: unknown[]) => mockBroker("closePosition", ...a),
  closePositionPartial: (...a: unknown[]) => mockBroker("closePositionPartial", ...a),
  cancelOrder: (...a: unknown[]) => mockBroker("cancelOrder", ...a),
  placeMarketOrder: (...a: unknown[]) => mockBroker("placeMarketOrder", ...a),
  getOrder: async () => mockAfterCancel ?? (mockPartFill ? { status: "canceled", filled_qty: "2", filled_avg_price: "259.10", filled_at: "2026-11-19T15:00:00Z" } : { status: "canceled", filled_qty: "0" }),
  getOrderByClientOrderId: async () => {
    if (mockLookupFails) throw new Error("Alpaca getOrderByClientOrderId 503");
    return null;
  },
  getAllPositions: async () => [],
  getLatestPrice: async () => 100,
  getAccount: async () => ({}),
}));
const mockKeys = jest.fn(async (_userId: string, book?: string) => ({ keyId: `${book}_key`, secretKey: "s" }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: (u: string, b?: string) => mockKeys(u, b) }));
const mockCloseOpenPosition = jest.fn(async (..._a: unknown[]) => ({ kind: "closed" }));
jest.mock("@/lib/actions/closeTrade.actions", () => ({
  ...jest.requireActual("@/lib/actions/closeTrade.actions"),
  closeOpenPosition: (...a: unknown[]) => mockCloseOpenPosition(...a),
}));
jest.mock("next/cache", () => ({ revalidatePath: () => {} }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: async () => undefined } }));
const mockEndWatch = jest.fn(async (..._a: unknown[]): Promise<{ ended: boolean; refused?: string }> => ({ ended: true }));
jest.mock("@/lib/proposals/watch-ends", () => ({
  ...jest.requireActual("@/lib/proposals/watch-ends"),
  endWatch: (...a: unknown[]) => mockEndWatch(...a),
}));

import { cancelTrade, closeTrade } from "@/lib/actions/trade.actions";
import { closeStaleDbRow, liquidateOrphan, trustAlpacaQty } from "@/lib/actions/sync-reconcile.actions";
import { closeAllLivePositionsAndDemote, demoteAnalystToPaper, promoteAnalystToLive } from "@/lib/actions/promote-analyst.actions";
import { createAnalystFromBuilder, retireAnalyst, setAnalystPaused, updateAnalystField, updateAnalystFromBuilder } from "@/lib/actions/analyst.actions";

/** What the action said, whether it threw it or returned it. */
const said = (p: Promise<unknown>): Promise<string> =>
  p.then((r) => String((r as { error?: string; refused?: string } | undefined)?.error ?? (r as { refused?: string } | undefined)?.refused ?? "done"), (e: Error) => e.message);

beforeEach(() => {
  mockUser = { id: "owner_1" };
  mockRole = "OWNER";
  mockPartFill = false;
  mockAfterCancel = null;
  mockLookupFails = false;
  mockBroker.mockReset().mockResolvedValue({ id: "alp_1" });
  mockKeys.mockClear();
  mockCloseOpenPosition.mockReset().mockResolvedValue({ kind: "closed" });
  mockEndWatch.mockReset().mockResolvedValue({ ended: true });
  mockDb.mockReset().mockImplementation((call) => {
    throw new Error(`unanswered database call: ${call}`);
  });
});

const ACTIONS: Array<[string, () => Promise<unknown>]> = [
  ["Close a trade", () => closeTrade("pos_nvda", "MANUAL")],
  ["Cancel a trade", () => cancelTrade("pos_nvda")],
  ["Liquidate an orphan", () => liquidateOrphan("NVDA", "LIVE")],
  ["Close a stale row", () => closeStaleDbRow("pos_nvda")],
  ["Trust the broker's count", () => trustAlpacaQty("NVDA", "LIVE")],
  ["Promote to live", () => promoteAnalystToLive("analyst_pead")],
  ["Demote to paper", () => demoteAnalystToPaper("analyst_pead")],
  ["Close all and demote", () => closeAllLivePositionsAndDemote("analyst_pead")],
  ["Retire analyst", () => retireAnalyst("analyst_pead")],
  ["Pause an analyst", () => setAnalystPaused("analyst_pead", true)],
  ["Resume an analyst", () => setAnalystPaused("analyst_pead", false)],
  ["Create an analyst", () => createAnalystFromBuilder({ name: "New", analystPrompt: "x" } as never)],
  ["Apply a change to an analyst", () => updateAnalystFromBuilder("analyst_pead", { name: "Renamed" })],
  ["Change an analyst's trade size", () => updateAnalystField("analyst_pead", "tradeSize", 9000)],
];

describe.each(ACTIONS)("%s", (_name, act) => {
  it("with nobody signed in: refused before the database or the broker is touched", async () => {
    mockUser = null;
    expect(await said(act())).toBe("Not authenticated");
    expect([mockDb.mock.calls, mockBroker.mock.calls, mockCloseOpenPosition.mock.calls]).toEqual([[], [], []]);
  });

  it("by a view-only member: refused before the database or the broker is touched", async () => {
    mockRole = "VIEWER";
    expect(await said(act())).toBe("View-only members can't do this.");
    expect([mockDb.mock.calls, mockBroker.mock.calls, mockCloseOpenPosition.mock.calls]).toEqual([[], [], []]);
  });
});

describe("Close and Cancel act only on your own account's positions", () => {
  it("another account's position id is not found, and nothing is sold", async () => {
    mockDb.mockImplementation((call) => (call === "position.findUnique" ? { accountId: "acct_other" } : undefined));
    expect(await said(closeTrade("pos_theirs", "MANUAL"))).toBe("Position not found");
    expect(await said(cancelTrade("pos_theirs"))).toBe("Position not found");
    expect(mockCloseOpenPosition).not.toHaveBeenCalled();
  });

  it("your own is sold as your own click", async () => {
    mockDb.mockImplementation((call) => (call === "position.findUnique" ? { accountId: "acct_1" } : undefined));
    await closeTrade("pos_nvda", "MANUAL");
    expect(mockCloseOpenPosition).toHaveBeenCalledWith("pos_nvda", "MANUAL", undefined, "user");
  });

  it("a reason the buttons never send is refused", async () => {
    expect(await said(closeTrade("pos_nvda", "ANYTHING" as never))).toBe("Unknown close reason");
  });
});

describe("Cancel takes unfilled orders off and never drops a holding", () => {
  /** A Live position with `filled` filled orders and these orders waiting to fill. */
  const position = (filled: number, waiting: Array<Record<string, unknown>>) =>
    mockDb.mockImplementation((call, args) => {
      if (call === "position.findUnique") return { accountId: "acct_1" };
      if (call === "position.findUniqueOrThrow") return { id: "pos_ceg", symbol: "CEG", userId: "owner_1", status: "OPEN", environment: "LIVE", avgCost: 259 };
      if (call === "order.count") return args?.where?.status === "FILLED" ? filled : waiting.length;
      if (call === "order.findMany") return waiting;
      return {};
    });
  const wrote = (call: string) => mockDb.mock.calls.filter(([c]) => c === call).map(([, a]) => (a as { data?: Record<string, unknown> }).data);
  const ADD = { id: "ord_1", alpacaOrderId: "alp_9", idempotencyKey: "idem", intent: "ADD", side: "BUY", quantity: 5 };

  // CEG as production holds it on 2026-11-19: 51 shares on Live, 3 filled orders, none waiting. The row menu offers Cancel on it.
  it("CEG, a filled Live holding with nothing waiting: refused in words, the row is untouched, nothing is sent", async () => {
    position(3, []);
    expect(await said(cancelTrade("pos_ceg"))).toBe("CEG has no order waiting to fill, so there is nothing to cancel. Close the trade to sell it.");
    expect([wrote("position.update"), mockBroker.mock.calls]).toEqual([[], []]);
  });

  it("a holding with an add waiting: the add is cancelled with Live keys on Live, and the holding stays open", async () => {
    position(1, [ADD]);
    expect(await said(cancelTrade("pos_ceg"))).toBe("done");
    expect(mockKeys).toHaveBeenCalledWith("owner_1", "LIVE");
    expect(mockBroker).toHaveBeenCalledWith("cancelOrder", "alp_9", { keyId: "LIVE_key", secretKey: "s" }, "LIVE");
    expect(wrote("order.update")).toEqual([expect.objectContaining({ status: "CANCELLED" })]);
    expect(wrote("position.update")).toEqual([]);
  });

  it("a buy that never filled: its order is cancelled and the row goes", async () => {
    position(0, [{ ...ADD, intent: "OPEN" }]);
    expect(await said(cancelTrade("pos_ceg"))).toBe("done");
    expect(wrote("position.update")).toEqual([expect.objectContaining({ status: "CANCELLED" })]);
  });

  it("an old row with no orders at all: refused too, never dropped", async () => {
    position(0, []);
    expect(await said(cancelTrade("pos_ceg"))).toMatch(/nothing to cancel/);
    expect(wrote("position.update")).toEqual([]);
  });

  it("an order still working at the broker, part-filled, is left exactly as it was: not cancelled, not marked filled", async () => {
    position(0, [{ ...ADD, intent: "OPEN" }]);
    mockAfterCancel = { status: "pending_cancel", filled_qty: "2", filled_avg_price: "259.10" };
    expect(await said(cancelTrade("pos_ceg"))).toMatch(/did not cancel cleanly/);
    expect([wrote("order.update"), wrote("position.update")]).toEqual([[], []]);
  });

  it("an order with no broker id whose lookup fails is not guessed to be unsent: nothing is cancelled", async () => {
    position(0, [{ ...ADD, intent: "OPEN", alpacaOrderId: null }]);
    mockLookupFails = true;
    expect(await said(cancelTrade("pos_ceg"))).toMatch(/getOrderByClientOrderId 503/);
    expect([wrote("order.update"), wrote("position.update")]).toEqual([[], []]);
  });

  // Left waiting for the order sync, which records a fill the one way (the stock onto Holding, its floor written).
  it("a buy that part-filled before the cancel landed is kept as a fill for the order sync, never dropped as cancelled", async () => {
    position(0, [{ ...ADD, intent: "OPEN" }]);
    mockPartFill = true;
    expect(await said(cancelTrade("pos_ceg"))).toMatch(/Cancel raced an Alpaca fill/);
    expect([wrote("order.update"), wrote("position.update")]).toEqual([[], []]);
  });
});

describe("Promote checks the size it is sent before it closes anything", () => {
  it.each([[0], [-5], [Number.NaN], ["9000"]])("a trade size of %p is refused and no position is touched", async (size) => {
    mockDb.mockImplementation((call) => {
      if (call === "agentConfig.findFirst") return { id: "analyst_pead", name: "PEAD Specialist", tradingEnvironment: "PAPER" };
      if (call === "researchRun.findFirst") return null;
      throw new Error(`promote went on to ${call}`);
    });
    expect(await said(promoteAnalystToLive("analyst_pead", { tradeSize: size as number }))).toBe("The trade size must be a dollar amount above zero.");
    expect(mockCloseOpenPosition).not.toHaveBeenCalled();
  });
});

describe("Liquidate an orphan sells only what the app has no row for", () => {
  it("NVDA, which PEAD Specialist holds on Live, is refused: it is sold from its trade", async () => {
    mockDb.mockImplementation((call) => (call === "position.count" ? 1 : undefined));
    expect(await said(liquidateOrphan("nvda", "LIVE"))).toBe("NVDA is a position the app holds. Sell it from its trade.");
    expect(mockDb).toHaveBeenCalledWith("position.count", { where: { accountId: "acct_1", environment: "LIVE", symbol: "NVDA", status: "OPEN" } });
    expect(mockBroker).not.toHaveBeenCalled();
  });

  it("a broker asset id, which would slip past that check, is refused: only a ticker is taken", async () => {
    expect(await said(liquidateOrphan("b0b6dd9d-8b9b-48a9-ba46-b9d54906e415", "LIVE"))).toBe("That isn't a ticker.");
    expect(mockBroker).not.toHaveBeenCalled();
  });

  it("a holding with no row is sold on the book it was found in", async () => {
    mockDb.mockImplementation((call) => (call === "position.count" ? 0 : {}));
    await liquidateOrphan("XYZ", "LIVE");
    expect(mockBroker).toHaveBeenCalledWith("closePosition", "XYZ", { keyId: "LIVE_key", secretKey: "s" }, "LIVE");
  });
});

describe("Retire analyst never touches a Live holding, and deletes nothing", () => {
  const analyst = (positions: Array<Record<string, unknown>>, watches: Array<Record<string, unknown>> = []) =>
    mockDb.mockImplementation((call) => {
      if (call === "agentConfig.findFirst") return { id: "analyst_pead", userId: "owner_1", name: "PEAD Specialist" };
      if (call === "position.findMany") return positions;
      if (call === "thesis.findMany") return watches;
      return call.endsWith(".findMany") ? [] : {};
    });
  const calls = () => mockDb.mock.calls.map(([call]) => call);
  const deletes = () => calls().filter((c) => /delete/i.test(c));
  const switchedOff = () => mockDb.mock.calls.filter(([c, a]) => c === "agentConfig.update" && (a as { data?: { enabled?: boolean } }).data?.enabled === false);

  it("PEAD Specialist, holding NVDA and IOT on Live: refused, still on, nothing sent", async () => {
    analyst([{ id: "p1", symbol: "NVDA", status: "OPEN", environment: "LIVE" }, { id: "p2", symbol: "IOT", status: "OPEN", environment: "LIVE" }]);
    expect(await said(retireAnalyst("analyst_pead"))).toBe("PEAD Specialist holds 2 Live positions (NVDA, IOT). Close them before retiring this analyst.");
    expect([deletes(), switchedOff(), mockBroker.mock.calls, mockCloseOpenPosition.mock.calls, mockEndWatch.mock.calls]).toEqual([[], [], [], [], []]);
  });

  it("a Paper analyst whose Paper keys can't be read: refused, still on, nothing sold", async () => {
    analyst([{ id: "p3", symbol: "MU", status: "OPEN", environment: "PAPER" }]);
    mockKeys.mockResolvedValueOnce(null as never);
    expect(await said(retireAnalyst("analyst_pead"))).toMatch(/Paper Alpaca keys could not be read/);
    expect([deletes(), switchedOff(), mockCloseOpenPosition.mock.calls]).toEqual([[], [], []]);
  });

  it("a Paper analyst's own MU is sold through the one sale path as your click, its watch ends as stopped watching, it is switched off, and nothing is deleted", async () => {
    analyst([{ id: "p3", symbol: "MU", status: "OPEN", environment: "PAPER" }], [{ id: "t_crwd", ticker: "CRWD" }]);
    expect(await said(retireAnalyst("analyst_pead"))).toBe("done");
    expect(switchedOff()).toHaveLength(1);
    expect(mockCloseOpenPosition.mock.calls).toEqual([["p3", "MANUAL", { keyId: "PAPER_key", secretKey: "s" }, "user"]]);
    expect(mockEndWatch).toHaveBeenCalledWith(expect.objectContaining({ thesisId: "t_crwd", reason: "The analyst was retired", buysWhy: "its analyst was retired" }));
    expect(mockDb).toHaveBeenCalledWith("thesis.findMany", expect.objectContaining({ where: { status: "WATCHING", researchRun: { agentConfigId: "analyst_pead" } } }));
    expect([deletes(), mockBroker.mock.calls]).toEqual([[], []]);
  });

  it("a sale the broker turns away and a watch whose buy just filled are named in words; it is still switched off, and retiring again finishes", async () => {
    analyst([{ id: "p3", symbol: "MU", status: "OPEN", environment: "PAPER" }], [{ id: "t_crwd", ticker: "CRWD" }]);
    mockCloseOpenPosition.mockRejectedValueOnce(new Error("Alpaca rejected close: unauthorized"));
    mockEndWatch.mockResolvedValueOnce({ ended: false, refused: "CRWD's buy filled before it could be cancelled." });
    expect(await said(retireAnalyst("analyst_pead"))).toBe(
      "PEAD Specialist is switched off and runs nothing, but not all of it is done: MU's Paper shares were not sold (Alpaca rejected close: unauthorized). CRWD's buy filled before it could be cancelled. Retire it again to finish.",
    );
    expect(switchedOff()).toHaveLength(1);
    expect(deletes()).toEqual([]);
  });
});
