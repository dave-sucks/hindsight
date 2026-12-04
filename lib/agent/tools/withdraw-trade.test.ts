/**
 * withdraw_trade — PANW, LIVE, Nov 25 to Nov 30 2026: a trigger's buy of 14
 * shares waited from $352, and on Nov 30 at $397 the run's note said it was
 * "not chasing it here". With nothing to take the card back, it stayed
 * offered until an unrelated edit let the close pass withdraw it. Now the
 * run withdraws it, and its note says why.
 */
const mockFindMany = jest.fn();
const mockOrderUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
const mockPositionUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
const mockRunEventCreate = jest.fn().mockResolvedValue({});

jest.mock("@/lib/prisma", () => ({
  prisma: {
    order: { findMany: (...a: unknown[]) => mockFindMany(...a) },
    runEvent: { create: (...a: unknown[]) => mockRunEventCreate(...a) },
    $transaction: async (cb: (tx: unknown) => unknown) =>
      cb({ order: { updateMany: mockOrderUpdateMany }, position: { updateMany: mockPositionUpdateMany } }),
  },
}));

import { withdrawTrade } from "./withdraw-trade";
import { WITHDRAWN_BY_ANALYST } from "@/lib/proposals/one-card";
import type { ToolContext } from "@/lib/agent/tool-context";

const base = { runId: "run-1", userId: "u-1", accountId: "a-1", analystId: "an-1", runEnvironment: "LIVE", groupId: (g: string) => g };
/** A trigger run on PANW: the tool acts on its own stock. */
const ctx = { ...base, runStock: { ticker: "PANW" } } as unknown as ToolContext;
const run = (args: Record<string, unknown> = {}, on: ToolContext = ctx) =>
  (withdrawTrade(on) as unknown as { execute: (a: unknown) => Promise<{ ok?: boolean; data: Record<string, unknown> }> }).execute(args);

beforeEach(() => jest.clearAllMocks());

it("withdraws the stock's waiting buy, takes its staged position with it, and says what it was", async () => {
  mockFindMany.mockResolvedValue([{ id: "o-panw", intent: "OPEN", quantity: 14, positionId: "p-panw", createdAt: new Date("2026-11-25T18:40:00Z") }]);

  const r = await run();

  expect(mockFindMany.mock.calls[0][0].where).toMatchObject({ userId: "u-1", symbol: "PANW", status: "AWAITING_APPROVAL", environment: "LIVE", position: { analystId: "an-1" } });
  expect(mockOrderUpdateMany).toHaveBeenCalledWith({ where: { id: "o-panw", status: "AWAITING_APPROVAL" }, data: { status: "WITHDRAWN", withdrawnReason: WITHDRAWN_BY_ANALYST } });
  expect(mockPositionUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "p-panw", status: "PENDING_APPROVAL" }, data: expect.objectContaining({ status: "CANCELLED" }) }));
  expect(r.data).toMatchObject({ success: true, status: "WITHDRAWN", message: "Withdrew a buy of 14 shares, waiting since Nov 25. Your note on $PANW says why." });
  // The run's own record of what it withdrew: its note goes on this order and no other (lib/proposals/auto-writeup.ts).
  expect(mockRunEventCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ runId: "run-1", type: "trade_withdrawn", payload: { ticker: "PANW", orderIds: ["o-panw"] } }) });
});

it("withdraws a waiting sale without touching the holding", async () => {
  mockFindMany.mockResolvedValue([{ id: "o-nvda", intent: "CLOSE", quantity: 33, positionId: "p-nvda", createdAt: new Date("2026-11-13T14:50:00Z") }]);

  // A morning run names the stock.
  await run({ ticker: "nvda" }, base as unknown as ToolContext);

  expect(mockFindMany.mock.calls[0][0].where).toMatchObject({ symbol: "NVDA" });
  expect(mockOrderUpdateMany).toHaveBeenCalledTimes(1);
  expect(mockPositionUpdateMany).not.toHaveBeenCalled();
});

it("says so when nothing waits, and changes nothing", async () => {
  mockFindMany.mockResolvedValue([]);

  const r = await run();

  expect(r.data).toMatchObject({ success: false, message: "No trade on $PANW waits for the owner." });
  expect(mockOrderUpdateMany).not.toHaveBeenCalled();
});
