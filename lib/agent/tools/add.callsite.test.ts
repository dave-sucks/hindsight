/**
 * add.callsite.test.ts — the add's ORDER carries the share
 * count the live price implies, not the entry-era one.
 *
 * The sibling test covers the arithmetic; this one covers the wiring, which
 * is where the bug actually lived. Reverting the call site to
 * `Math.floor(notional / position.avgCost)` leaves the arithmetic test green
 * and turns these red (QB review, 2026-09-19).
 *
 * SMMT's real shape: bought at $14.35, trading at $18.00.
 */
const mockPositionFindFirst = jest.fn();
const mockOrderCreate = jest.fn();
const mockTransaction = jest.fn();

jest.mock("@/lib/prisma", () => ({
  prisma: {
    position: { findFirst: mockPositionFindFirst, count: jest.fn().mockResolvedValue(1) },
    // SMMT's research: its floor is its own trigger, "Sell if below $12" (expert review 4.1).
    thesis: { findUnique: jest.fn().mockResolvedValue({ conviction: null, horizon: null, setupId: null, catalystDate: null, triggers: [{ id: "floor", action: "EXIT", source: "AGENT", predicate: { watch: "price", is: "below", value: 12 }, rationale: "The floor." }] }), update: jest.fn() },
    order: { create: mockOrderCreate, update: jest.fn().mockResolvedValue({}), findMany: jest.fn().mockResolvedValue([]) },
    $transaction: mockTransaction,
    gateRejection: { create: jest.fn().mockResolvedValue({}) },
    agentConfig: { findUnique: jest.fn().mockResolvedValue({ name: "Catalyst Event PM", enabled: true, tradeSize: 50000, maxPositionTotal: 200000 }) },
    account: { findUnique: jest.fn().mockResolvedValue({ setupOverrides: {} }) },
    tradeDecision: { create: jest.fn().mockResolvedValue({}) },
    positionEvent: { create: jest.fn().mockResolvedValue({}) },
    thesisUpdate: { create: jest.fn().mockResolvedValue({}), findFirst: jest.fn().mockResolvedValue(null) },
  },
}));
const mockGetLatestPrice = jest.fn();
jest.mock("@/lib/alpaca", () => ({
  getAccount: jest.fn().mockResolvedValue({ buying_power: "1000000", cash: "1000000" }),
  getOrder: jest.fn(),
  getLatestPrice: mockGetLatestPrice,
  closePositionPartial: jest.fn(),
  placeMarketOrder: jest.fn().mockResolvedValue({ id: "alp_1", status: "accepted" }),
}));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: jest.fn().mockResolvedValue({}) }));
const mockMaybeAwaitApproval = jest.fn();
const mockRecordEvent = jest.fn();
jest.mock("@/lib/proposals/maybe-await-approval", () => ({
  approvalRequired: jest.fn().mockResolvedValue(false),
  maybeAwaitApproval: (...a: unknown[]) => mockMaybeAwaitApproval(...a),
  recordProposalRunEvent: (...a: unknown[]) => mockRecordEvent(...a),
  awaitingApprovalEnvelope: jest.fn().mockReturnValue({}),
  notifyProposalPending: jest.fn(),
  PROPOSAL_TTL_MS: 24 * 60 * 60 * 1000,
}));
jest.mock("@/lib/proposals/execute", () => ({ findRelatedThesisId: jest.fn().mockResolvedValue("thesis_smmt") }));
const mockLoadAccountRisk = jest.fn();
jest.mock("@/lib/agent/load-account-risk", () => ({ loadAccountRisk: (...a: unknown[]) => mockLoadAccountRisk(...a), industryOf: jest.fn().mockResolvedValue(null) }));
jest.mock("@/lib/agent/thesis-updates", () => ({ writeThesisUpdate: jest.fn().mockResolvedValue("tu_1") }));

import { add } from "./add";
import { placeMarketOrder } from "@/lib/alpaca";
import type { ToolContext } from "@/lib/agent/tool-context";

const SMMT = {
  id: "pos_smmt", userId: "user_1", analystId: "analyst_1", symbol: "SMMT",
  status: "OPEN", environment: "PAPER", direction: "LONG",
  quantity: 100, avgCost: 14.35, targetPrice: 26, stopLoss: 12,
  analyst: { name: "Catalyst Event PM" },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tool = (runMode = "PRINCIPAL_CHAT") =>
  add({
    runId: "run_1", userId: "user_1", accountId: "account_1", analystId: "analyst_1",
    runMode,
    alpacaCreds: { keyId: "k", secretKey: "s" },
    tradeSize: 50_000, maxPositionTotal: 200_000,
    groupId: (p: string) => p,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as ToolContext) as unknown as { execute: (a: any) => Promise<any> };

beforeEach(() => {
  mockPositionFindFirst.mockReset().mockResolvedValue(SMMT);
  mockOrderCreate.mockReset().mockImplementation(async ({ data }) => ({ id: "ord_1", ...data }));
  mockTransaction.mockReset().mockImplementation(async (fn) => (typeof fn === "function" ? fn({ position: { update: jest.fn() }, order: { update: jest.fn() }, positionEvent: { create: jest.fn() } }) : []));
  mockGetLatestPrice.mockReset().mockResolvedValue(18.0);
  mockMaybeAwaitApproval.mockReset().mockResolvedValue(null);
  mockRecordEvent.mockReset();
  mockLoadAccountRisk.mockReset().mockResolvedValue({ equity: 100_000, holdings: [], open: null, regime: null });
});

const orderQty = () => {
  if (!mockOrderCreate.mock.calls.length) throw new Error("no order created — last result: " + JSON.stringify(lastResult).slice(0, 400));
  return mockOrderCreate.mock.calls[0][0].data.quantity as number;
};

let lastResult: unknown = null;

describe("add writes the order at today's price (the principal's own $5,000, from the chat)", () => {
  it("$5,000 into SMMT at $18.00 is 277 shares, not the 348 its $14.35 cost implies", async () => {
    lastResult = await tool().execute({ ticker: "SMMT", notional: 5000, note: "Pressing the winner on the pullback into the rising 20-day, per the seat's add rule." });
    expect(orderQty()).toBe(277);
    // On the position's own book, with the run's keys.
    expect((placeMarketOrder as jest.Mock).mock.calls.at(-1)?.slice(1)).toEqual([{ keyId: "k", secretKey: "s" }, "PAPER"]);
  });

  it("when the quote fails it falls back to the average cost, never to zero", async () => {
    mockGetLatestPrice.mockRejectedValue(new Error("vendor down"));
    lastResult = await tool().execute({ ticker: "SMMT", notional: 5000, note: "Pressing the winner on the pullback into the rising 20-day, per the seat's add rule." });
    expect(orderQty()).toBe(348);
  });
});

describe("inside a run, the add is half the analyst's trade size (DAV-317, g-sizing-ways)", () => {
  it("SMMT at $18.00: half the $50,000 trade size is $25,000, 1,388 shares; the model's $5,000 is ignored and the $12 floor sizes nothing", async () => {
    lastResult = await tool("INTRADAY_TACTICAL").execute({ ticker: "SMMT", notional: 5000, note: "Pressing the winner on the pullback into the rising 20-day, per the seat's add rule." });
    expect(orderQty()).toBe(1388);
  });

  it("with no equity reading, the same half: the size needs no account reading", async () => {
    mockLoadAccountRisk.mockResolvedValue(null);
    lastResult = await tool("MORNING_PLAN").execute({ ticker: "SMMT", note: "Pressing the winner on the pullback into the rising 20-day, per the seat's add rule." });
    expect(orderQty()).toBe(1388);
  });
});

// One card per stock (lib/proposals/one-card.ts): an add already waits, so this one is not made, and nothing says one was.
describe("an add while an add waits for the owner", () => {
  it("says the card waits, at its own size, and the run's event says so too", async () => {
    mockMaybeAwaitApproval.mockResolvedValue({ state: "awaiting_approval", orderId: "ord_waiting", positionId: "pos_smmt", expiresAt: null, rationale: null, alreadyWaiting: { quantity: 8 } });
    const r = await tool("INTRADAY_TACTICAL").execute({ ticker: "SMMT", note: "Pressing the winner on the pullback into the rising 20-day, per the seat's add rule." });
    expect(r.summary).toBe("$SMMT: an add already waits for the owner");
    expect(r.data).toMatchObject({ status: "PROPOSED", orderId: "ord_waiting", message: "An add of 8 shares of $SMMT already waits for the owner. It stays as it is: no second proposal is made." });
    // A stock outside the stand-in book has no row: its sentence is its row on the page.
    expect(r.data.items).toEqual([{ kind: "generic", text: "$SMMT: an add already waits for the owner" }]);
    expect(mockRecordEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "position_modify_proposed", orderId: "ord_waiting", title: "An add of SMMT already waits" }));
  });
});
