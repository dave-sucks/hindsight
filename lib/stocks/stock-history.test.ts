/**
 * A stock's transactions are its fills: a position that never bought a share
 * (a buy proposal still waiting, or declined or expired) shows no Bought row
 * (CRWD, 2026-12-04: a declined 16-share buy read "Bought 16 shares @ $265.70").
 */
import { fillFacts, type FillPosition } from "./stock-history";

const at = (iso: string) => new Date(iso);

function position(over: Partial<FillPosition>): FillPosition {
  return {
    id: "pos-1",
    direction: "LONG",
    status: "OPEN",
    avgCost: 265.7,
    quantity: 16,
    realizedPnl: null,
    closePrice: null,
    closeReason: null,
    openedAt: at("2026-12-03T14:31:00Z"),
    closedAt: null,
    analyst: { id: "a1", name: "Compounder" },
    thesisId: "t1",
    orders: [],
    ...over,
  };
}

describe("fillFacts", () => {
  it("makes no Bought row for a declined or expired buy (CANCELLED)", () => {
    expect(fillFacts([position({ status: "CANCELLED" })])).toEqual([]);
  });

  it("makes no Bought row for a buy still waiting (PENDING_APPROVAL)", () => {
    expect(fillFacts([position({ status: "PENDING_APPROVAL" })])).toEqual([]);
  });

  it("shows a waiting buy as a Proposal row, never as bought", () => {
    const rows = fillFacts([
      position({
        status: "PENDING_APPROVAL",
        orders: [
          { id: "o1", side: "BUY", intent: "OPEN", status: "AWAITING_APPROVAL", quantity: 14, filledQty: null, filledPrice: null, filledAt: null, createdAt: at("2026-12-03T14:35:00Z"), rationale: null, closeReason: null },
        ],
      }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "AWAITING_APPROVAL", price: null, quantity: 14 });
  });

  it("still stands the position's own open in for an old held position with no order rows", () => {
    const rows = fillFacts([position({ status: "OPEN" })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "open-pos-1", side: "BUY", status: "FILLED", price: 265.7, quantity: 16 });
  });

  it("still stands the open and the close in for an old closed position", () => {
    const rows = fillFacts([
      position({ status: "CLOSED", closePrice: 219.46, realizedPnl: 346.56, avgCost: 205.02, quantity: 24, closedAt: at("2026-08-12T13:30:00Z"), openedAt: at("2026-07-16T15:50:00Z") }),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["close-pos-1", "open-pos-1"]);
  });
});
