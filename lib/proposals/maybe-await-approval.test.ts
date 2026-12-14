/**
 * maybe-await-approval.test.ts — the approval gate for tools that create their
 * order first (place_trade, manage_position). The one-close-per-position fold
 * that used to live here moved into closeOpenPosition, under a row lock — see
 * one-close-per-position.test.ts.
 */

const mockAccountFindUnique = jest.fn();
const mockOrderFindFirst = jest.fn();
const mockOrderFindUnique = jest.fn();
const mockOrderFindMany = jest.fn();
const mockOrderUpdate = jest.fn().mockResolvedValue({});
const mockPositionUpdate = jest.fn().mockResolvedValue({});
const mockOrderUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
const mockPositionUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
const mockQueryRaw = jest.fn().mockResolvedValue([]);
const mockTransaction = jest.fn(async (cb: (tx: unknown) => unknown) =>
  cb({
    $queryRaw: mockQueryRaw,
    position: { update: mockPositionUpdate, updateMany: mockPositionUpdateMany },
    order: { update: mockOrderUpdate, updateMany: mockOrderUpdateMany, findUnique: mockOrderFindUnique, findMany: mockOrderFindMany },
  }),
);

jest.mock("@/lib/prisma", () => ({
  prisma: {
    account: { findUnique: mockAccountFindUnique },
    order: {
      findFirst: mockOrderFindFirst,
      findUnique: mockOrderFindUnique,
      findMany: mockOrderFindMany,
      update: mockOrderUpdate,
    },
    position: { update: mockPositionUpdate },
    $transaction: mockTransaction,
  },
}));

const mockSendProposalPendingEmail = jest.fn().mockResolvedValue(undefined);
jest.mock("@/lib/emails/proposal-pending", () => ({
  sendProposalPendingEmail: mockSendProposalPendingEmail,
}));

// The email rides the proposal-pending event (an Auto trade's waits for the analyst's write-up).
const mockInngestSend = jest.fn().mockResolvedValue(undefined);
jest.mock("@/lib/inngest/client", () => ({ inngest: { send: mockInngestSend } }));
const told = (orderId: string) =>
  expect(mockInngestSend).toHaveBeenCalledWith(expect.objectContaining({ name: "app/proposal.pending", data: { orderId } }));

import {
  approvalRequired,
  maybeAwaitApproval,
  ApprovalGateAccountUnresolvedError,
  type AwaitingApprovalResult,
} from "./maybe-await-approval";
import { alreadyWaits } from "./one-card";

/** Narrow the union to the awaiting_approval branch for assertions. */
function awaiting(
  r: Awaited<ReturnType<typeof maybeAwaitApproval>>,
): AwaitingApprovalResult {
  if (!r || r.state !== "awaiting_approval") {
    throw new Error(`expected awaiting_approval, got ${r?.state ?? "null"}`);
  }
  return r;
}

const ALL_TOGGLES_ON = {
  requireApprovalBuysLive: true,
  requireApprovalSellsLive: true,
  requireApprovalBuysPaper: true,
  requireApprovalSellsPaper: true,
};

function baseArgs() {
  return {
    accountId: "acct-1",
    positionId: "pos-1",
    orderId: "order-new",
    intent: "CLOSE" as const,
    environment: "LIVE" as const,
    rationale: "second close",
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAccountFindUnique.mockResolvedValue(ALL_TOGGLES_ON);
  // Default: a discretionary agent close with no prior rejections; the call
  // stages/folds as usual.
  mockOrderFindUnique.mockResolvedValue({
    closeReason: "MANUAL",
    closeSource: "agent",
  });
  mockOrderFindMany.mockResolvedValue([]);
});

describe("maybeAwaitApproval — staging", () => {
  it("stages the just-created order when approval is on", async () => {
    const result = await maybeAwaitApproval(baseArgs());

    // Stages the just-created order as the proposal.
    expect(awaiting(result).orderId).toBe("order-new");
    expect(mockTransaction).toHaveBeenCalledTimes(1);
    // The just-created order is flipped to AWAITING_APPROVAL.
    expect(mockOrderUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "order-new" },
        data: expect.objectContaining({ status: "AWAITING_APPROVAL" }),
      }),
    );
    told("order-new");
  });

  it("stages a PARTIAL_CLOSE — scale-outs can legitimately stack", async () => {
    const result = await maybeAwaitApproval({
      ...baseArgs(),
      intent: "PARTIAL_CLOSE",
    });

    // No "is a sale already under way" read here — trims stack.
    expect(mockOrderFindFirst).not.toHaveBeenCalled();
    expect(awaiting(result).orderId).toBe("order-new");
    expect(mockTransaction).toHaveBeenCalledTimes(1);
  });

  it("returns null (no proposal) when the sells toggle is off", async () => {
    mockAccountFindUnique.mockResolvedValue({
      ...ALL_TOGGLES_ON,
      requireApprovalSellsLive: false,
    });

    const result = await maybeAwaitApproval(baseArgs());

    expect(result).toBeNull();
    // Never reaches the stage transaction.
    expect(mockTransaction).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// The unapproved-exit cooldown, and its removal. It refused to re-stage a
// discretionary close within days of a REJECTED or EXPIRED proposal; it was
// removed 2026-08-10. These tests pin that nothing suppresses a repeat now.
// ─────────────────────────────────────────────────────────────────────────────
describe("maybeAwaitApproval — NO cross-day exit suppression (P1-39 emergency)", () => {
  // The P1-28 cross-day cooldown was REMOVED 2026-08-10: it went silent on
  // positions the agent wanted out of (MU + CYTK, both LIVE), which the principal
  // ruled unacceptable — an unwanted repeat is fine, silence never is. Every
  // exit the agent decides on now surfaces; repeat-fatigue is never cured by
  // suppression. The #379 same-tick
  // dedup (separate describe above) is untouched.

  it("re-stages a discretionary CLOSE even after a recent REJECTION (never goes silent)", async () => {
    mockOrderFindFirst.mockResolvedValue(null); // no pending twin
    const expiresAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
    mockOrderFindMany.mockResolvedValue([
      { id: "order-rejected", status: "REJECTED", expiresAt, rejectionMessage: "no thanks" },
    ]);

    const result = await maybeAwaitApproval(baseArgs());

    expect(awaiting(result).orderId).toBe("order-new");
    expect(mockTransaction).toHaveBeenCalledTimes(1);
    told("order-new");
  });

  it("re-stages after an ignored EXPIRY (the MU/CYTK silence case) — reminds again", async () => {
    mockOrderFindFirst.mockResolvedValue(null);
    const expiresAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000); // expired 2d ago
    mockOrderFindMany.mockResolvedValue([
      { id: "order-expired", status: "EXPIRED", expiresAt, rejectionMessage: null },
    ]);

    const result = await maybeAwaitApproval(baseArgs());

    expect(awaiting(result).orderId).toBe("order-new");
    expect(mockTransaction).toHaveBeenCalledTimes(1);
  });

  it("re-stages a MANUAL judgment close after a recent decline (the bug that silenced MU/CYTK)", async () => {
    // Previously a cooldown swallowed this exit and went dark. Now the
    // agent's judgment exit always reaches the principal.
    mockOrderFindFirst.mockResolvedValue(null);
    mockOrderFindUnique.mockResolvedValue({ closeReason: "MANUAL", closeSource: "agent" });
    const expiresAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
    mockOrderFindMany.mockResolvedValue([
      { id: "order-rejected", status: "REJECTED", expiresAt, rejectionMessage: "keep holding" },
    ]);

    const result = await maybeAwaitApproval(baseArgs());

    expect(awaiting(result).orderId).toBe("order-new");
    expect(mockTransaction).toHaveBeenCalledTimes(1);
    told("order-new");
  });

  it("still stages a PARTIAL_CLOSE normally", async () => {
    mockOrderFindMany.mockResolvedValue([
      { id: "order-expired", status: "EXPIRED", expiresAt: new Date(), rejectionMessage: null },
    ]);

    const result = await maybeAwaitApproval({ ...baseArgs(), intent: "PARTIAL_CLOSE" });

    expect(awaiting(result).orderId).toBe("order-new");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GAPS P1-19 / compliance incident #390 (2026-06-05).
//
// A syntactically-valid accountId that fails to resolve to an Account row
// (deleted account, cross-env mismatch, race) used to return null from the
// gate. A null return means "no approval required → submit the order to
// Alpaca." For LIVE that auto-executed a real trade with NO approval. The gate
// must fail CLOSED for LIVE: refuse the trade before Alpaca. PAPER is not
// compliance-bound and keeps the legacy fail-open (returns null).
// ─────────────────────────────────────────────────────────────────────────────
describe("maybeAwaitApproval — unresolved account fails CLOSED on LIVE", () => {
  it("does NOT return null when LIVE + account unresolved — it throws (fail closed)", async () => {
    // Account row can't be resolved (deleted / cross-env / race).
    mockAccountFindUnique.mockResolvedValue(null);

    // A throw is the safe outcome: the just-created order never reaches the
    // Alpaca submit below the seam. Critically, it must NOT resolve to null —
    // null would tell the calling tool "no approval needed, submit it."
    await expect(
      maybeAwaitApproval({ ...baseArgs(), environment: "LIVE" }),
    ).rejects.toBeInstanceOf(ApprovalGateAccountUnresolvedError);

    // Provably unreachable-to-Alpaca: no proposal staged, no order mutated,
    // no email — the gate bailed before any of that.
    expect(mockOrderFindFirst).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(mockSendProposalPendingEmail).not.toHaveBeenCalled();
    expect(mockInngestSend).not.toHaveBeenCalled();
  });

  it("fails closed on a LIVE OPEN (buy) too, not just closes", async () => {
    mockAccountFindUnique.mockResolvedValue(null);

    await expect(
      maybeAwaitApproval({
        ...baseArgs(),
        intent: "OPEN",
        environment: "LIVE",
      }),
    ).rejects.toBeInstanceOf(ApprovalGateAccountUnresolvedError);
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("PAPER + account unresolved still returns null (paper is not compliance-bound)", async () => {
    mockAccountFindUnique.mockResolvedValue(null);

    const result = await maybeAwaitApproval({
      ...baseArgs(),
      environment: "PAPER",
    });

    // Legacy fail-open is preserved for paper: null → tool auto-executes.
    expect(result).toBeNull();
    expect(mockOrderFindFirst).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(mockSendProposalPendingEmail).not.toHaveBeenCalled();
    expect(mockInngestSend).not.toHaveBeenCalled();
  });
});

describe("each book answers to its own switches and never the other's", () => {
  const INTENTS = ["OPEN", "ADD", "CLOSE", "PARTIAL_CLOSE"] as const;
  const needs = (environment: "PAPER" | "LIVE") =>
    Promise.all(INTENTS.map((intent) => approvalRequired({ accountId: "acct-1", intent, environment })));

  it("Paper off, Live on: every Live trade waits for approval and every Paper trade goes", async () => {
    mockAccountFindUnique.mockResolvedValue({ requireApprovalBuysLive: true, requireApprovalSellsLive: true, requireApprovalBuysPaper: false, requireApprovalSellsPaper: false });
    expect(await needs("LIVE")).toEqual([true, true, true, true]);
    expect(await needs("PAPER")).toEqual([false, false, false, false]);
  });

  it("the mirror, Paper on and Live off, flips both", async () => {
    mockAccountFindUnique.mockResolvedValue({ requireApprovalBuysLive: false, requireApprovalSellsLive: false, requireApprovalBuysPaper: true, requireApprovalSellsPaper: true });
    expect(await needs("LIVE")).toEqual([false, false, false, false]);
    expect(await needs("PAPER")).toEqual([true, true, true, true]);
  });

  it("buys and sells are separate switches inside a book", async () => {
    mockAccountFindUnique.mockResolvedValue({ requireApprovalBuysLive: true, requireApprovalSellsLive: false, requireApprovalBuysPaper: false, requireApprovalSellsPaper: true });
    expect(await needs("LIVE")).toEqual([true, true, false, false]);
    expect(await needs("PAPER")).toEqual([false, false, true, true]);
  });
});

// One card per stock (lib/proposals/one-card.ts, 2026-12-01).
describe("one trade per stock waits for the owner", () => {
  const waitingOrder = (id: string, intent: string, quantity: number) => ({
    id, intent, quantity, positionId: "pos-1", createdAt: new Date("2026-11-30T15:00:00Z"), expiresAt: null, rationale: "earlier", idempotencyKey: `idem-${id}`,
  });

  beforeEach(() => {
    mockOrderFindUnique.mockResolvedValue({ thesisId: "th-1", quantity: 5 });
  });

  it("an add while a sale waits replaces the sale, named by the add, and the add waits", async () => {
    mockOrderFindMany.mockResolvedValue([waitingOrder("sale-1", "CLOSE", 31)]);

    const r = awaiting(await maybeAwaitApproval({ ...baseArgs(), intent: "ADD", rationale: "add" }));

    expect(r.orderId).toBe("order-new");
    expect(r.alreadyWaiting).toBeUndefined();
    expect(mockOrderUpdateMany).toHaveBeenCalledWith({ where: { id: "sale-1", status: "AWAITING_APPROVAL" }, data: { status: "WITHDRAWN", withdrawnReason: "replaced by an add of 5 shares" } });
    expect(mockOrderUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "order-new" }, data: expect.objectContaining({ status: "AWAITING_APPROVAL" }) }));
    told("order-new");
  });

  it("an add while an add waits keeps the waiting one: the new order is cancelled unsent and nobody is told", async () => {
    mockOrderFindMany.mockResolvedValue([waitingOrder("add-1", "ADD", 8)]);

    const r = awaiting(await maybeAwaitApproval({ ...baseArgs(), intent: "ADD", rationale: "add again" }));

    expect(r).toMatchObject({ orderId: "add-1", alreadyWaiting: { quantity: 8 } });
    expect(mockOrderUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "order-new" }, data: expect.objectContaining({ status: "CANCELLED" }) }));
    expect(mockOrderUpdateMany).not.toHaveBeenCalled();
    expect(mockInngestSend).not.toHaveBeenCalled();
  });

  it("the stock's cards are found by its thesis, and the new order is never its own twin", async () => {
    await maybeAwaitApproval({ ...baseArgs(), intent: "OPEN", rationale: "buy" });

    const where = mockOrderFindMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ status: "AWAITING_APPROVAL", OR: [{ thesisId: "th-1" }], id: { not: "order-new" } });
  });

  // CRWD, 2026-12-03: Secular Compounder's buy and PEAD Specialist's buy both waited,
  // each on its own watch. The stock is the ticker on the book, whoever's watch it is.
  describe("another analyst's card on the same stock", () => {
    const crwd = { thesisId: "th-pead", quantity: 14, symbol: "CRWD", userId: "u-1", environment: "LIVE" };
    const compounderBuy = { ...waitingOrder("buy-compounder", "OPEN", 16), positionId: "pos-compounder", thesisId: "th-compounder", position: { analyst: { name: "Secular Compounder" } } };

    beforeEach(() => {
      mockOrderFindUnique.mockResolvedValue(crwd);
    });

    it("looks for cards by the ticker on the book as well as the watch", async () => {
      await maybeAwaitApproval({ ...baseArgs(), positionId: "pos-pead", intent: "OPEN", rationale: "buy" });

      const where = mockOrderFindMany.mock.calls[0][0].where;
      expect(where.OR).toEqual([{ thesisId: "th-pead" }, { symbol: "CRWD", userId: "u-1", environment: "LIVE" }]);
    });

    it("a second analyst's buy makes no card, and says whose buy already waits", async () => {
      mockOrderFindMany.mockResolvedValue([compounderBuy]);

      const r = awaiting(await maybeAwaitApproval({ ...baseArgs(), positionId: "pos-pead", intent: "OPEN", rationale: "buy" }));

      expect(r).toMatchObject({ orderId: "buy-compounder", alreadyWaiting: { quantity: 16, intent: "OPEN", analyst: "Secular Compounder" } });
      expect(mockOrderUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "order-new" }, data: expect.objectContaining({ status: "CANCELLED" }) }));
      expect(mockInngestSend).not.toHaveBeenCalled();
    });

    it("never takes down another analyst's card, whatever the kind: its sale stays, the buy makes none", async () => {
      mockOrderFindMany.mockResolvedValue([{ ...compounderBuy, id: "sale-compounder", intent: "CLOSE", quantity: 20 }]);

      const r = awaiting(await maybeAwaitApproval({ ...baseArgs(), positionId: "pos-pead", intent: "OPEN", rationale: "buy" }));

      expect(r).toMatchObject({ orderId: "sale-compounder", alreadyWaiting: { quantity: 20, intent: "CLOSE", analyst: "Secular Compounder" } });
      expect(mockOrderUpdateMany).not.toHaveBeenCalled();
    });

    it("its own watch's card of another kind is still replaced, as before", async () => {
      mockOrderFindMany.mockResolvedValue([{ ...waitingOrder("sale-own", "CLOSE", 31), thesisId: "th-pead" }]);

      const r = awaiting(await maybeAwaitApproval({ ...baseArgs(), intent: "ADD", rationale: "add" }));

      expect(r.orderId).toBe("order-new");
      expect(mockOrderUpdateMany).toHaveBeenCalledWith({ where: { id: "sale-own", status: "AWAITING_APPROVAL" }, data: { status: "WITHDRAWN", withdrawnReason: "replaced by an add of 14 shares" } });
    });
  });
});

describe("alreadyWaits names the card's analyst", () => {
  it("says whose trade waits, in the kind the waiting card is", () => {
    expect(alreadyWaits("OPEN", 16, "CRWD", "Secular Compounder").message).toBe(
      "A buy of 16 shares of $CRWD, Secular Compounder's proposal, already waits for the owner. It stays as it is: no second proposal is made.",
    );
    expect(alreadyWaits("CLOSE", 31, "NVDA").message).toBe("A sale of 31 shares of $NVDA already waits for the owner. It stays as it is: no second proposal is made.");
  });
});
