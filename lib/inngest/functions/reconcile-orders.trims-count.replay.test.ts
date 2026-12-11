/**
 * A sold position's dollars count its trims (positions design, PR 1, Dec 11). Every sale that fills adds what it
 * made to the position, and the close judges win or loss on the whole position, against what it paid for its
 * shares. Before, the close overwrote the trims' dollars with its own and judged the closing sale alone.
 *
 * Made up, on the CEG position of the sale-moves-stock case: 44 shares bought at $271.58 ($11,949.52). A trim of
 * 20 fills at $320 (+$968.40), then the last 24 sell at $265 (−$157.92). The whole position made +$810.48: a win,
 * where the closing sale alone was a loss. Only the database, the broker and the event sender are doubled.
 */
import { prismaDouble, thesisRow, positionRow, type PrismaDouble, type Row } from "@/lib/replay";
import { closingResult, positionOutcome, saleDollars, soldPct } from "@/lib/trading/sale-result";

let db: PrismaDouble;
jest.mock("@/lib/prisma", () => ({
  get prisma() {
    return db;
  },
}));
jest.mock("@/lib/alpaca", () => ({ getOrder: jest.fn(), getOrderByClientOrderId: jest.fn() }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => undefined }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: jest.fn(async () => undefined) } }));

import { __test__ as reconcile } from "./reconcile-orders";

const SECULAR = "cmmqxola3000004lbj7c11bfn";
const POSITION = "cmsn6ntgy000z04l4pxx0rkqj";

// A trim's order names no thesis here, as in the sale-moves-stock case: what it takes off the stock is trim-fill's case.
const order = (id: string, intent: string, quantity: number) => ({
  id,
  userId: "u1",
  environment: "PAPER",
  positionId: POSITION,
  symbol: "CEG",
  side: "SELL",
  quantity,
  alpacaOrderId: `alpaca_${id}`,
  idempotencyKey: id,
  intent,
  closeReason: "MANUAL",
  closeSource: "user",
  rationale: null,
  thesisId: intent === "PARTIAL_CLOSE" ? null : "thesis_ceg",
  triggerIds: [],
});

function seed() {
  db = prismaDouble({
    thesis: [thesisRow({ id: "thesis_ceg", ticker: "CEG", status: "HOLDING", direction: "LONG", analystId: SECULAR })],
    position: [positionRow({ id: POSITION, analystId: SECULAR, symbol: "CEG", status: "OPEN", quantity: 44, initialQty: 44, avgCost: 271.58, realizedPnl: null })],
    order: [
      { ...order("ceg_buy", "OPEN", 44), side: "BUY", status: "FILLED", filledPrice: 271.58, filledQty: 44, orderType: "MARKET", createdAt: new Date("2026-08-01T14:00:00Z") },
      { ...order("ceg_trim", "PARTIAL_CLOSE", 20), status: "PENDING", orderType: "MARKET", createdAt: new Date("2026-08-11T14:00:00Z") },
      { ...order("ceg_close", "CLOSE", 24), status: "PENDING", orderType: "MARKET", createdAt: new Date("2026-08-12T14:00:00Z") },
    ],
  });
}

const position = () => (db.store.position as Row[]).find((p) => p.id === POSITION)!;
const near = (x: unknown, y: number) => expect(Number(x)).toBeCloseTo(y, 2);

describe("a sold position's dollars count its trims", () => {
  it("a trim's fill puts what it made on the position", async () => {
    seed();
    await reconcile.applyFill(order("ceg_trim", "PARTIAL_CLOSE", 20) as never, 320, 20, new Date("2026-08-11T14:01:00Z"));
    expect(position()).toMatchObject({ status: "OPEN", quantity: 24 });
    near(position().realizedPnl, 968.4);
  });

  it("the close adds its own sale and judges the whole position: a win, where the last sale alone lost", async () => {
    seed();
    await reconcile.applyFill(order("ceg_trim", "PARTIAL_CLOSE", 20) as never, 320, 20, new Date("2026-08-11T14:01:00Z"));
    await reconcile.applyFill(order("ceg_close", "CLOSE", 24) as never, 265, 24, new Date("2026-08-12T14:01:00Z"));
    expect(position()).toMatchObject({ status: "CLOSED", closePrice: 265, outcome: "WIN" });
    near(position().realizedPnl, 810.48);
    // Each sale's event carries its own dollars.
    const events = ((db.store.positionEvent ?? []) as Row[]).filter((e) => e.positionId === POSITION);
    near(events.find((e) => e.eventType === "PARTIAL_CLOSE")?.pnlAt, 968.4);
    near(events.find((e) => e.eventType === "CLOSED")?.pnlAt, -157.92);
  });

  it("a trim still out at the close: the close prices only the shares it sold", async () => {
    seed();
    await reconcile.applyFill(order("ceg_close", "CLOSE", 24) as never, 265, 24, new Date("2026-08-12T14:01:00Z"));
    near(position().realizedPnl, 24 * (265 - 271.58));
  });

  it("with no trim, the close is what it always was: its own sale, judged on what the shares cost", async () => {
    seed();
    await reconcile.applyFill(order("ceg_close", "CLOSE", 44) as never, 265, 44, new Date("2026-08-12T14:01:00Z"));
    expect(position()).toMatchObject({ status: "CLOSED", outcome: "LOSS" });
    near(position().realizedPnl, 44 * (265 - 271.58));
  });
});

describe("what a sale made, worked out once", () => {
  it("a sale's dollars are its shares against the average cost, a short's the other way", () => {
    expect(saleDollars({ direction: "LONG", avgCost: 100 }, 110, 5)).toBe(50);
    expect(saleDollars({ direction: "SHORT", avgCost: 100 }, 110, 5)).toBe(-50);
  });

  it("within 1% of the cost either way is breakeven", () => {
    expect(positionOutcome(9, 1000)).toBe("BREAKEVEN");
    expect(positionOutcome(11, 1000)).toBe("WIN");
    expect(positionOutcome(-11, 1000)).toBe("LOSS");
  });

  it("the cost is what the position paid for its shares; an old row with no buy on record costs its average times the shares sold", async () => {
    const none = { order: { findMany: async () => [] } } as never;
    // Each buy's row names its position, as the database's does: positionCosts adds them up by position.
    const paid = { order: { findMany: async () => [{ positionId: "p", filledPrice: 100, filledQty: 10, quantity: 10 }, { positionId: "p", filledPrice: 130, filledQty: 5, quantity: 5 }] } } as never;
    expect(await closingResult(none, { id: "p", direction: "LONG", avgCost: 110, realizedPnl: null }, 120, 15)).toEqual({ closing: 150, realizedPnl: 150, cost: 1650, outcome: "WIN" });
    // Bought 10 at $100 and 5 at $130 ($1,650); trimmed 5 for +$50 earlier; the last 10 sell at $108 (−$20).
    expect(await closingResult(paid, { id: "p", direction: "LONG", avgCost: 110, realizedPnl: 50 }, 108, 10)).toEqual({ closing: -20, realizedPnl: 30, cost: 1650, outcome: "WIN" });
  });

  it("a sold position's percent is of all it bought, not of the shares left at the close", () => {
    // Bought 20 at $100 ($2,000); trimmed 10 at $120 (+$200); the last 10 sold at $110 (+$100): +$300, 10 shares at the close.
    const sold = { realizedPnl: 300, avgCost: 100, quantity: 10 };
    expect(soldPct(sold, 2000)).toBeCloseTo(15);
    expect(positionOutcome(300, 2000)).toBe("WIN");
    // No buy on record (an old row): its average cost times its shares, as closingResult does.
    expect(soldPct(sold, undefined)).toBeCloseTo(30);
    expect(soldPct({ ...sold, realizedPnl: null }, 2000)).toBeNull();
    expect(soldPct({ ...sold, quantity: 0 }, undefined)).toBeNull();
  });
});
