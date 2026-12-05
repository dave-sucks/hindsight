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

import { zodSchema } from "ai";
import { withdrawTrade } from "./withdraw-trade";
import { WITHDRAWN_BY_ANALYST, WITHDRAWN_BY_MANAGER } from "@/lib/proposals/one-card";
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

/**
 * The Portfolio Manager (change 5.7-7): no analyst, so it may take back any
 * analyst's card, and names whose when two analysts' cards wait on one stock
 * (CRWD, Dec 3: two analysts each asked to buy it).
 */
describe("on the Portfolio Manager's run", () => {
  const manager = { runId: "run-pm", userId: "u-1", accountId: "a-1", runMode: "PORTFOLIO_MANAGER", runEnvironment: "LIVE", groupId: (g: string) => g } as unknown as ToolContext;
  const card = (id: string, analyst: string, thesisId: string) => ({ id, intent: "OPEN", quantity: 10, positionId: `p-${id}`, createdAt: new Date("2026-12-03T15:10:00Z"), thesisId, position: { analyst: { name: analyst } } });

  it("withdraws any analyst's card, says it was the Portfolio Manager, and names the card's thesis for its note", async () => {
    mockFindMany.mockResolvedValue([card("o-1", "Tech Leaders", "t-tech")]);

    const r = await run({ ticker: "crwd" }, manager);

    expect(mockFindMany.mock.calls[0][0].where).not.toHaveProperty("position");
    expect(mockOrderUpdateMany).toHaveBeenCalledWith({ where: { id: "o-1", status: "AWAITING_APPROVAL" }, data: { status: "WITHDRAWN", withdrawnReason: WITHDRAWN_BY_MANAGER } });
    expect(r.data).toMatchObject({ success: true, message: "Withdrew a buy of 10 shares by Tech Leaders, waiting since Dec 3. Your note on $CRWD (thesis t-tech) says why." });
  });

  it("asks whose when two analysts' cards wait, and changes nothing", async () => {
    mockFindMany.mockResolvedValue([card("o-1", "Tech Leaders", "t-tech"), card("o-2", "Catalyst Event", "t-cat")]);

    const r = await run({ ticker: "CRWD" }, manager);

    expect(r.data).toMatchObject({ success: false, message: "Trades of more than one analyst wait on $CRWD: a buy of 10 shares by Tech Leaders; a buy of 10 shares by Catalyst Event. Name whose to withdraw (analyst)." });
    expect(mockOrderUpdateMany).not.toHaveBeenCalled();
  });

  it("withdraws only the named analyst's card", async () => {
    mockFindMany.mockResolvedValue([card("o-1", "Tech Leaders", "t-tech"), card("o-2", "Catalyst Event", "t-cat")]);

    const r = await run({ ticker: "CRWD", analyst: "catalyst event" }, manager);

    expect(mockOrderUpdateMany).toHaveBeenCalledTimes(1);
    expect(mockOrderUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "o-2", status: "AWAITING_APPROVAL" } }));
    expect(r.data).toMatchObject({ success: true, orderIds: ["o-2"] });
  });

  it("is shown the analyst field; an analyst's run is not", () => {
    const shape = (c: ToolContext) => Object.keys((zodSchema((withdrawTrade(c) as unknown as { inputSchema: never }).inputSchema).jsonSchema as { properties: object }).properties);
    expect(shape(manager)).toEqual(["ticker", "analyst"]);
    expect(shape(base as unknown as ToolContext)).toEqual(["ticker"]);
  });
});
