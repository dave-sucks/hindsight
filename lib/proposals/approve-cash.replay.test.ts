/**
 * Use margin off: a waiting buy is checked against the cash again when the
 * owner approves it, since cash can be spent while it waits, and the buys sent
 * but not yet filled are counted against Alpaca's `cash`, which hasn't paid
 * for them yet (lib/trading/margin.ts). Through the approval (approveProposal),
 * with only the database and the broker doubled.
 *
 * IOT (PEAD Specialist), order cmv9m90hs000b06l3xlg7n6ov, 2026-10-15: 300
 * shares proposed at $42.21, approved when the last trade was $42.755, so the
 * buy costs $12,826.50 at approval.
 */

import { prismaDouble, thesisRow, agentConfigRow, accountRow, positionRow, REPLAY_USER_ID, type PrismaDouble } from "@/lib/replay";

let db: PrismaDouble;
let cash = 1_000_000;
const mockPlace = jest.fn(async () => ({ id: "alpaca_order_IOT", status: "accepted" }));
jest.mock("@/lib/prisma", () => ({
  get prisma() {
    return db;
  },
}));
jest.mock("@/lib/alpaca", () => ({
  getLatestPrice: async () => 42.755,
  getAccount: async () => ({ cash: String(cash) }),
  placeMarketOrder: (...a: unknown[]) => mockPlace(...(a as [])),
  closePositionPartial: async () => null,
  getOrder: jest.fn(),
  getOrderByClientOrderId: jest.fn(),
}));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => undefined }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: jest.fn() } }));

import { approveProposal } from "./execute";

const ORDER_ID = "cmv9m90hs000b06l3xlg7n6ov";

/** A $20,000 buy sent before the open and not filled yet: Alpaca's cash still has its money. */
const sentBuy = (symbol: string) => ({
  id: `ord_${symbol}`,
  positionId: `pos_${symbol}`,
  userId: REPLAY_USER_ID,
  environment: "LIVE",
  symbol,
  side: "BUY",
  quantity: 100,
  filledQty: null,
  proposedPrice: 200,
  status: "PENDING",
  intent: "OPEN",
});

async function approve(opts: { cash: number; useMargin?: boolean; others?: Record<string, unknown>[] }) {
  cash = opts.cash;
  mockPlace.mockClear();
  const position = positionRow({ id: "cmv9m90g0000a06l3zv45o24s", symbol: "IOT", status: "PENDING_APPROVAL", environment: "LIVE", quantity: 300, avgCost: 42.21 });
  db = prismaDouble({
    account: [accountRow({ useMargin: opts.useMargin ?? false, autoStopOnBuy: false, setupOverrides: {} })],
    agentConfig: [agentConfigRow({ name: "PEAD Specialist" })],
    thesis: [thesisRow({ id: "thesis_IOT", ticker: "IOT", status: "WATCHING", direction: "LONG", horizon: "TARGET", setupId: "NONE", triggers: [] })],
    position: [position],
    // The double joins nothing: the order carries its position inline, as the approval reads it.
    order: [
      { id: ORDER_ID, positionId: position.id, userId: REPLAY_USER_ID, environment: "LIVE", symbol: "IOT", side: "BUY", orderType: "MARKET", quantity: 300, status: "AWAITING_APPROVAL", intent: "OPEN", idempotencyKey: "idem-IOT-1015", expiresAt: new Date(Date.now() + 3_600_000), position },
      ...(opts.others ?? []),
    ],
  });
  return approveProposal(ORDER_ID, REPLAY_USER_ID).then(
    () => null,
    (e: { code?: string; message: string }) => e,
  );
}

const iot = () => (db.store.order as Array<Record<string, unknown>>).find((o) => o.id === ORDER_ID);

describe("approving a waiting buy, with Use margin off", () => {
  it("cash spent while it waited: the approval refuses it with the numbers and sends nothing", async () => {
    const err = await approve({ cash: 5_000 });
    expect(err).toMatchObject({ code: "NOT_ENOUGH_CASH" });
    expect(err?.message).toBe(
      "The account has $5,000.00 in cash and this buy is $12,826.50. Use margin is off (the owner's setting), so a buy is paid from cash only. Wait for cash: a sale, or a waiting buy withdrawn or declined. Or the owner turns Use margin on (Settings → Trade approvals). Nothing was bought.",
    );
    expect(mockPlace).not.toHaveBeenCalled();
    expect(iot()).toMatchObject({ status: "AWAITING_APPROVAL" });
  });

  it("goes through when the cash covers it", async () => {
    expect(await approve({ cash: 15_000 })).toBeNull();
    expect(mockPlace).toHaveBeenCalledTimes(1);
  });

  it("three buys approved before the open on $40,000: the two sent and not filled hold their $40,000, so the third is refused", async () => {
    const err = await approve({ cash: 40_000, others: [sentBuy("NVDA"), sentBuy("AVGO")] });
    expect(err).toMatchObject({ code: "NOT_ENOUGH_CASH" });
    expect(err?.message).toContain("The account has $40,000.00 in cash; $40,000.00 of it is held for 2 buys waiting for approval or not yet filled, which leaves $0.00,");
    expect(mockPlace).not.toHaveBeenCalled();
  });

  it("with one sent and not filled, the $20,000 left covers it", async () => {
    expect(await approve({ cash: 40_000, others: [sentBuy("NVDA")] })).toBeNull();
    expect(mockPlace).toHaveBeenCalledTimes(1);
  });

  it("a sent buy's filled part is paid for already: only the rest is held", async () => {
    // 90 of NVDA's 100 shares filled: $2,000 held, $13,000 left of $15,000.
    expect(await approve({ cash: 15_000, others: [{ ...sentBuy("NVDA"), filledQty: 90 }] })).toBeNull();
  });

  it("with Use margin on, nothing checks the cash", async () => {
    expect(await approve({ cash: 5_000, useMargin: true })).toBeNull();
    expect(mockPlace).toHaveBeenCalledTimes(1);
  });
});
