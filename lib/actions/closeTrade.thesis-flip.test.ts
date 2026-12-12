/**
 * closeTrade.thesis-flip.test.ts — P1-18 coverage.
 *
 * Before this fix, `closeOpenPosition` closed the Position but never flipped
 * the paired Thesis. A price-monitor trailing-stop close (`source="price_
 * monitor"`) on an approval-OFF book therefore left an ACTIVE thesis with no
 * position — a desync. The fix wires the shared `closeThesisForPosition`
 * helper into the FILLED-close branch so every direct-fill close flips the
 * thesis ACTIVE → CLOSED and writes one CLOSED audit row.
 *
 * These tests pin:
 *   1. price_monitor FILLED close → paired ACTIVE thesis becomes CLOSED +
 *      exactly one CLOSED ThesisUpdate row carrying the ACTIVE→CLOSED status
 *      delta (the "STATUS_CHANGED" semantics, on the CLOSED row type that the
 *      dashboard + run-summary bucket on).
 *   2. The #390 interaction: when the close stages an AWAITING_APPROVAL
 *      proposal instead of filling, the thesis is NOT flipped here (the flip
 *      happens later via closeThesisOnApproval).
 */

// ── Prisma mock ────────────────────────────────────────────────────────────
const mockPositionFindUniqueOrThrow = jest.fn();
const mockThesisFindFirst = jest.fn();
const mockThesisUpdate = jest.fn().mockResolvedValue({});
const mockOrderCreate = jest.fn();
const mockOrderUpdate = jest.fn().mockResolvedValue({});
const mockPositionUpdateTx = jest.fn().mockResolvedValue({});
const mockOrderUpdateManyTx = jest.fn();
const mockPositionFindUniqueTx = jest.fn();
const mockPositionEventCreate = jest.fn().mockResolvedValue({});
const mockPositionManagementActionCreate = jest.fn().mockResolvedValue({});
const mockResearchRunFindUnique = jest.fn().mockResolvedValue(null);
const mockAgentConfigFindUnique = jest.fn().mockResolvedValue({ emailAlerts: false });

const mockTransaction = jest.fn(async (cb: (tx: unknown) => unknown) =>
  cb({
    $queryRaw: jest.fn().mockResolvedValue([]),
    order: {
      create: mockOrderCreate,
      update: mockOrderUpdate,
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: mockOrderUpdateManyTx,
    },
    position: {
      update: mockPositionUpdateTx,
      findUnique: mockPositionFindUniqueTx,
    },
    positionEvent: { create: mockPositionEventCreate },
    positionManagementAction: { create: mockPositionManagementActionCreate },
  }),
);

jest.mock("@/lib/prisma", () => ({
  prisma: {
    position: {
      findUniqueOrThrow: mockPositionFindUniqueOrThrow,
      // used by closeThesisForPosition's audit context resolution path
      findFirst: jest.fn().mockResolvedValue(null),
    },
    thesis: {
      findFirst: mockThesisFindFirst,
      update: mockThesisUpdate,
    },
    // The position's opening order names its thesis (lib/trading/position-thesis.ts).
    order: { create: mockOrderCreate, update: mockOrderUpdate, findMany: jest.fn().mockResolvedValue([{ positionId: "pos-1", thesisId: "thesis-1" }]) },
    researchRun: { findUnique: mockResearchRunFindUnique },
    agentConfig: { findUnique: mockAgentConfigFindUnique },
    $transaction: mockTransaction,
  },
}));

// ── writeThesisUpdate spy — assert the audit row shape ──────────────────────
const mockWriteThesisUpdate = jest.fn().mockResolvedValue("tu-1");
jest.mock("@/lib/agent/thesis-updates", () => ({
  writeThesisUpdate: (...args: unknown[]) => mockWriteThesisUpdate(...args),
}));

// ── Alpaca mock — simulate an immediate FILLED close ────────────────────────
const mockPlaceMarketOrder = jest.fn();
const mockGetOrder = jest.fn();
const mockGetLatestPrice = jest.fn().mockResolvedValue(90);
jest.mock("@/lib/alpaca", () => ({
  placeMarketOrder: (...a: unknown[]) => mockPlaceMarketOrder(...a),
  getOrder: (...a: unknown[]) => mockGetOrder(...a),
  getLatestPrice: (...a: unknown[]) => mockGetLatestPrice(...a),
  cancelOrder: jest.fn(),
}));

// ── Approval gate — false = approval OFF, so the close executes ─────────────
const mockApprovalRequired = jest.fn();
jest.mock("@/lib/proposals/maybe-await-approval", () => ({
  approvalRequired: (...a: unknown[]) => mockApprovalRequired(...a),
  cardWaitDays: async () => 3,
  notifyProposalPending: jest.fn(),
  PROPOSAL_TTL_MS: 24 * 60 * 60 * 1000,
}));

// ── Side-effect modules (non-fatal; stub to no-ops) ─────────────────────────
jest.mock("@/lib/inngest/client", () => ({
  inngest: { send: jest.fn().mockResolvedValue(undefined) },
}));
jest.mock("@/lib/email", () => ({
  sendEmail: jest.fn().mockResolvedValue(undefined),
  getUserEmail: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/lib/emails/recipients", () => ({
  getEmailRecipients: jest.fn().mockResolvedValue([]),
}));
jest.mock("@/lib/emails/trade-closed", () => ({
  tradeClosedHtml: jest.fn().mockReturnValue("<html></html>"),
}));
jest.mock("@/lib/email-suppression", () => ({
  isInsideMorningBatch: jest.fn().mockReturnValue(false),
}));
jest.mock("@/lib/actions/api-keys.actions", () => ({
  resolveAlpacaCredentials: jest.fn().mockResolvedValue(undefined),
}));

import { closeOpenPosition } from "./closeTrade.actions";

const OPEN_POSITION = {
  id: "pos-1",
  analystId: "analyst-1",
  userId: "user-1",
  accountId: "acct-1",
  environment: "PAPER",
  symbol: "NVDA",
  direction: "LONG",
  status: "OPEN",
  quantity: 10,
  avgCost: 100,
  stopLoss: 95,
  targetPrice: 130,
  openedAt: new Date("2026-06-03T14:30:00Z"),
};

const ACTIVE_THESIS = { id: "thesis-1", status: "HOLDING" };

beforeEach(() => {
  jest.clearAllMocks();
  mockOrderUpdateManyTx.mockResolvedValue({ count: 1 });
  mockPositionFindUniqueTx.mockResolvedValue({ status: "OPEN", quantity: 10 });
  mockPositionFindUniqueOrThrow.mockResolvedValue({ ...OPEN_POSITION });
  mockThesisFindFirst.mockResolvedValue({ ...ACTIVE_THESIS });
  mockOrderCreate.mockResolvedValue({ id: "order-1", quantity: 10 });
  mockPlaceMarketOrder.mockResolvedValue({ id: "alpaca-1" });
  // Immediate fill on first poll.
  mockGetOrder.mockResolvedValue({
    status: "filled",
    filled_avg_price: "92.00",
    filled_at: "2026-06-05T15:00:00Z",
  });
  // approval OFF by default → close executes (the desync-prone path).
  mockApprovalRequired.mockResolvedValue(false);
});

describe("closeOpenPosition — P1-18 paired-thesis flip", () => {
  it("price_monitor FILLED close retires the held thesis (RETIRED + SOLD) + writes one CLOSED audit row", async () => {
    const result = await closeOpenPosition(
      "pos-1",
      "STOP",
      undefined,
      "price_monitor",
    );

    // The position actually closed now (FILLED), not a pending/proposed path.
    expect(result.kind).toBe("closed");
    if (result.kind === "closed") {
      expect(result.fillStatus).toBe("FILLED");
    }

    // Thesis flipped held → RETIRED (retiredReason SOLD).
    expect(mockThesisFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          ticker: "NVDA",
          status: { in: ["HOLDING"] },
          researchRun: { agentConfigId: "analyst-1" },
        }),
      }),
    );
    expect(mockThesisUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "thesis-1" },
        data: expect.objectContaining({ status: "RETIRED", retiredReason: "SOLD" }),
      }),
    );

    // The sale order names the position's own thesis.
    expect(mockOrderCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ thesisId: "thesis-1" }) }));

    // Exactly one audit row, type CLOSED (event kind unchanged), carrying the
    // HOLDING→RETIRED status delta + the retiredReason.
    expect(mockWriteThesisUpdate).toHaveBeenCalledTimes(1);
    expect(mockWriteThesisUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        thesisId: "thesis-1",
        type: "CLOSED",
        fieldChanges: {
          status: { from: "HOLDING", to: "RETIRED" },
          retiredReason: { from: null, to: "SOLD" },
        },
      }),
    );
  });

  it("no-ops the flip when there is no matching ACTIVE thesis (idempotent)", async () => {
    mockThesisFindFirst.mockResolvedValue(null);

    const result = await closeOpenPosition(
      "pos-1",
      "STOP",
      undefined,
      "price_monitor",
    );

    expect(result.kind).toBe("closed");
    // Position still closes; thesis side simply no-ops — no update, no audit row.
    expect(mockThesisUpdate).not.toHaveBeenCalled();
    expect(mockWriteThesisUpdate).not.toHaveBeenCalled();
  });

  it("#390 interaction: an AWAITING_APPROVAL proposal does NOT flip the thesis here", async () => {
    // approval ON → the close is created as a proposal and returns early.
    mockApprovalRequired.mockResolvedValue(true);

    const result = await closeOpenPosition(
      "pos-1",
      "STOP",
      undefined,
      "price_monitor",
    );

    // Staged as a proposal — the position is NOT closed now.
    expect(result.kind).toBe("proposed");
    // The flip is deferred to closeThesisOnApproval on approval — not here.
    expect(mockThesisUpdate).not.toHaveBeenCalled();
    expect(mockWriteThesisUpdate).not.toHaveBeenCalled();
    // And we never even submitted to Alpaca on the proposed path.
    expect(mockPlaceMarketOrder).not.toHaveBeenCalled();
  });

  it("a TARGET sale retires the held thesis as SOLD, like every sale (the Just sold look decides the rest)", async () => {
    const result = await closeOpenPosition("pos-1", "TARGET", undefined, "agent");

    expect(result.kind).toBe("closed");
    expect(mockThesisUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "thesis-1" },
        data: expect.objectContaining({ status: "RETIRED", retiredReason: "SOLD", closeReason: "TARGET" }),
      }),
    );
    expect(mockWriteThesisUpdate).toHaveBeenCalledTimes(1);
    expect(mockWriteThesisUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        thesisId: "thesis-1",
        type: "CLOSED",
        fieldChanges: { status: { from: "HOLDING", to: "RETIRED" }, retiredReason: { from: null, to: "SOLD" } },
      }),
    );
  });
});

describe("closeOpenPosition — a fill the order check already applied", () => {
  it("is not counted again: the position keeps the dollars and outcome the check wrote", async () => {
    // The order check claimed the order while the tool waited for its fill (reconcile-orders.ts).
    mockOrderUpdateManyTx.mockResolvedValue({ count: 0 });
    mockPositionFindUniqueTx.mockImplementation(async (args: { select?: { outcome?: boolean } }) =>
      args?.select?.outcome ? { realizedPnl: -80, outcome: "LOSS" } : { status: "OPEN", quantity: 10 },
    );
    const result = await closeOpenPosition("pos-1", "STOP", undefined, "price_monitor");
    expect(mockPositionUpdateTx).not.toHaveBeenCalled();
    // The order's own "submitted" event, and no second CLOSED one.
    expect(mockPositionEventCreate.mock.calls.map(([a]) => a.data.eventType)).not.toContain("CLOSED");
    expect(result).toMatchObject({ kind: "closed", realizedPnl: -80, outcome: "LOSS" });
  });
});
