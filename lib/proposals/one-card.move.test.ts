/**
 * The one-card rule and a move (review of #1246). A move waiting on one holding is not a trade on any other: it
 * never blocks another watch's or holding's card on the same ticker, and that card never takes it down. On its own
 * holding, a newer trade replaces it, as any newer card does.
 *
 * Replay: MU's move from Tech Leaders waits; Quality Compounders, which watches MU, proposes a buy.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { makeRoomFor } from "./one-card";

type Waiting = { id: string; intent: string; quantity: number; positionId: string; thesisId: string; createdAt: Date; expiresAt: null; rationale: null; idempotencyKey: null; triggerIds: string[]; position: { analyst: { name: string } } };
const card = (over: Partial<Waiting>): Waiting => ({
  id: "c", intent: "MOVE", quantity: 12, positionId: "pos_mu", thesisId: "t_mu", createdAt: new Date("2026-12-04T15:00:00Z"),
  expiresAt: null, rationale: null, idempotencyKey: null, triggerIds: [], position: { analyst: { name: "Tech Leaders" } }, ...over,
});

function tx(rows: Waiting[]) {
  return {
    order: { findMany: jest.fn().mockResolvedValue(rows), updateMany: jest.fn().mockResolvedValue({ count: 1 }), update: jest.fn() },
    position: { updateMany: jest.fn() },
  };
}

const STOCK = { symbol: "MU", userId: "user_1", environment: "PAPER" };

describe("a waiting move and the one-card rule", () => {
  it("another analyst's buy on the same ticker is not blocked by the move, and leaves it waiting", async () => {
    const t = tx([card({ id: "ord_move" })]);
    const out = await makeRoomFor(t as never, { thesisId: "t_watch", positionId: "pos_staged", stock: STOCK, intent: "OPEN", replacement: "a buy of 10 shares" });
    expect(out).toEqual({ same: null, replaced: [] });
    expect(t.order.updateMany).not.toHaveBeenCalled();
  });

  it("another analyst's trade card on the ticker still blocks a buy, as before", async () => {
    const t = tx([card({ id: "ord_sale", intent: "CLOSE" })]);
    const out = await makeRoomFor(t as never, { thesisId: "t_watch", positionId: "pos_staged", stock: STOCK, intent: "OPEN", replacement: "a buy of 10 shares" });
    expect(out.same?.id).toBe("ord_sale");
    expect(t.order.updateMany).not.toHaveBeenCalled();
  });

  it("a sale on the same holding replaces its waiting move, as any newer card does", async () => {
    const t = tx([card({ id: "ord_move" })]);
    const out = await makeRoomFor(t as never, { thesisId: "t_mu", positionId: "pos_mu", stock: STOCK, intent: "CLOSE", replacement: "a sale of 12 shares" });
    expect(out.replaced.map((o) => o.id)).toEqual(["ord_move"]);
    expect(t.order.updateMany).toHaveBeenCalledWith({ where: { id: "ord_move", status: "AWAITING_APPROVAL" }, data: { status: "WITHDRAWN", withdrawnReason: "replaced by a sale of 12 shares" } });
  });
});
