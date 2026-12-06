/**
 * A buy card on a watch that has ended is withdrawn when you approve it, never sent
 * (watchEndedForBuy, lib/proposals/watch-ends.ts): there is nothing left to buy on. The
 * write that ends a watch withdraws its cards; this catches one it could not (a withdraw
 * that failed, or a card on an older thesis of the watch). Through the approval
 * (approveProposal), with only the database and the broker doubled.
 */
import { prismaDouble, thesisRow, agentConfigRow, accountRow, positionRow, REPLAY_USER_ID, type PrismaDouble } from "@/lib/replay";

let db: PrismaDouble;
const mockPlace = jest.fn(async () => ({ id: "alpaca_order_ANGX", status: "accepted" }));
jest.mock("@/lib/prisma", () => ({
  get prisma() {
    return db;
  },
}));
jest.mock("@/lib/alpaca", () => ({
  getLatestPrice: async () => 4.1,
  getAccount: async () => ({ cash: "1000000" }),
  placeMarketOrder: (...a: unknown[]) => mockPlace(...(a as [])),
  closePositionPartial: async () => null,
  getOrder: jest.fn(),
  getOrderByClientOrderId: jest.fn(),
}));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => undefined }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: jest.fn() } }));

import { approveProposal } from "./execute";

async function approve(watch: "WATCHING" | "RETIRED" | "PASSED") {
  mockPlace.mockClear();
  const position = positionRow({ id: "pos_angx", symbol: "ANGX", status: "PENDING_APPROVAL", quantity: 100, avgCost: 4.1 });
  db = prismaDouble({
    account: [accountRow({ useMargin: true, autoStopOnBuy: false, setupOverrides: {} })],
    agentConfig: [agentConfigRow({})],
    thesis: [thesisRow({ id: "thesis_angx", ticker: "ANGX", status: watch, triggers: [] })],
    position: [position],
    order: [{ id: "order_angx", positionId: position.id, userId: REPLAY_USER_ID, environment: "PAPER", symbol: "ANGX", side: "BUY", orderType: "MARKET", quantity: 100, status: "AWAITING_APPROVAL", intent: "OPEN", thesisId: "thesis_angx", idempotencyKey: "idem-angx", expiresAt: new Date(Date.now() + 3_600_000), position }],
  });
  return approveProposal("order_angx", REPLAY_USER_ID).then(
    () => null,
    (e: { code?: string; message: string }) => e,
  );
}

const row = (table: string) => (db.store[table as keyof typeof db.store] as unknown as Array<Record<string, unknown>>)[0];

describe("approving a buy card whose watch has ended", () => {
  it.each([["RETIRED"], ["PASSED"]] as const)("a %s watch: the card is withdrawn, its staged position cancelled, and nothing is sent", async (status) => {
    const err = await approve(status);
    expect(err).toMatchObject({ code: "WATCH_ENDED", message: "ANGX is no longer watched, so its buy was withdrawn and nothing was bought." });
    expect(mockPlace).not.toHaveBeenCalled();
    expect(row("order")).toMatchObject({ status: "WITHDRAWN", withdrawnReason: "the watch ended before it was approved" });
    expect(row("position")).toMatchObject({ status: "CANCELLED" });
  });

  it("a watch still on: the buy is sent as before", async () => {
    const err = await approve("WATCHING");
    expect(err).toBeNull();
    expect(mockPlace).toHaveBeenCalledTimes(1);
    expect(row("order")).toMatchObject({ status: "PENDING" });
  });
});
