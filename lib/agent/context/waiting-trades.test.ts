/**
 * waiting_trades: the account's trades waiting for the owner, each its line from get_trades' writer with its reason,
 * read from the orders on the account's book (ER-150, PR 5).
 */
const findMany = jest.fn();
jest.mock("@/lib/prisma", () => ({ prisma: { order: { findMany: (q: unknown) => findMany(q) } } }));
const facts = jest.fn();
jest.mock("@/lib/agent/proposal-facts-load", () => ({ ORDER_WITH_ANALYST: { position: true }, proposalFactsOf: (...a: unknown[]) => facts(...a) }));

import { waitingTrades } from "./waiting-trades";
import { proposalsText, type ProposalFacts } from "@/lib/agent/proposal-line";
import type { ContextRun } from "./fact";

const NOW = new Date("2026-12-11T15:00:00Z");
const run = { subject: { kind: "account", userId: "u1", accountId: "acct", environment: "LIVE" }, now: NOW } as unknown as ContextRun<never>;
const sale: ProposalFacts = {
  id: "o1", symbol: "BBB", intent: "CLOSE", side: "SELL", direction: "LONG", quantity: 50, analyst: "Analyst Two", analystId: "a2", moveTo: null,
  status: "AWAITING_APPROVAL", proposed: true, createdAt: "2026-12-10T15:00:00.000Z", proposedAt: "2026-12-10T15:00:00.000Z", answeredAt: null,
  proposedPrice: 305, closeBefore: { date: "2026-12-09", close: 310 }, now: { price: 300, close: null }, spSince: 0.004,
  rationale: "BBB closed under its floor again.", rejectionMessage: null, withdrawnReason: null, filledPrice: null, filledAt: null,
  expiresAt: "2026-12-15T21:00:00.000Z", avgCost: 400,
};

beforeEach(() => {
  findMany.mockReset();
  facts.mockReset();
});

describe("the trades waiting for the owner", () => {
  it("are each its get_trades line with its reason, under its heading", async () => {
    findMany.mockResolvedValue([{ id: "o1" }]);
    facts.mockResolvedValue([sale]);
    const text = await waitingTrades.account!(run as never);
    expect(text).toBe(`## Waiting for the owner\n${proposalsText({ proposals: [sale], status: "AWAITING_APPROVAL", more: 0 }, "full")}`);
    expect(text).toContain("BBB closed under its floor again.");
  });

  it("are read from the account's book, waiting, never a cancel, newest first", async () => {
    findMany.mockResolvedValue([]);
    facts.mockResolvedValue([]);
    expect(await waitingTrades.account!(run as never)).toBe("## Waiting for the owner\nNothing waits for the owner.");
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "AWAITING_APPROVAL", AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: NOW } }] }], environment: "LIVE", position: { accountId: "acct" }, OR: [{ intent: null }, { intent: { not: "CANCEL" } }] },
        orderBy: { createdAt: "desc" },
      }),
    );
    expect(facts).toHaveBeenCalledWith([], { userId: "u1", runEnvironment: "LIVE" }, NOW);
  });

  it("that can't be read say so, and the run goes on", async () => {
    findMany.mockRejectedValue(new Error("down"));
    jest.spyOn(console, "warn").mockImplementation(() => {});
    expect(await waitingTrades.account!(run as never)).toBe("## Waiting for the owner\nThe waiting trades couldn't be read this run.");
  });
});
