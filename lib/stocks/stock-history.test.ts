/**
 * A stock's transactions are its fills: a position that never bought a share
 * (a buy proposal still waiting, or declined or expired) shows no Bought row
 * (CRWD, 2026-12-04: a declined 16-share buy read "Bought 16 shares @ $265.70").
 */
import { fillFacts, fillNote, fillSentence, fillTag, type FillOrder, type FillPosition } from "./stock-history";
import { tradeActionOf, tradeStateOf } from "@/lib/trade-tag";

const at = (iso: string) => new Date(iso);

function order(over: Partial<FillOrder>): FillOrder {
  return { id: "o1", side: "BUY", intent: "OPEN", status: "AWAITING_APPROVAL", quantity: 16, filledQty: null, filledPrice: null, filledAt: null, createdAt: at("2026-12-03T14:35:00Z"), rationale: null, closeReason: null, proposedPrice: 265.7, ...over };
}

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

  it("a move to another analyst, waiting or approved, trades no shares and makes no row (review of #1246: it read \"Buy 12 shares\")", () => {
    const bought = order({ id: "buy", status: "FILLED", filledQty: 16, filledPrice: 265.7, filledAt: at("2026-12-03T14:36:00Z") });
    const moves = [order({ id: "m1", side: "MOVE", intent: "MOVE", status: "AWAITING_APPROVAL" }), order({ id: "m2", side: "MOVE", intent: "MOVE", status: "APPROVED" })];
    expect(fillFacts([position({ orders: [bought, ...moves] })]).map((f) => f.id)).toEqual(["buy"]);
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

// Every order is a row, named by the one trade badge (lib/trade-tag.ts): the action always, where it stands in its look.
describe("a Transactions row is its order: the action, where it stands, and what the badge can't say", () => {
  it("a declined buy is an ended Buy at the price it was proposed at, never bought (CRWD, 2026-12-04)", () => {
    const [row] = fillFacts([position({ status: "CANCELLED", orders: [order({ status: "REJECTED" })] })]);
    expect(row).toMatchObject({ status: "REJECTED", price: 265.7, quantity: 16 });
    expect([fillTag(row), fillNote(row), fillSentence(row)]).toEqual([{ action: "BUY", state: "ended" }, "declined", "Buy 16 shares, declined"]);
  });

  it("a waiting buy is a proposed Buy, amber, with its price; an approved one waits to fill", () => {
    const [waiting] = fillFacts([position({ status: "PENDING_APPROVAL", orders: [order({})] })]);
    expect([fillTag(waiting), fillNote(waiting), fillSentence(waiting)]).toEqual([{ action: "BUY", state: "proposed", waiting: true }, "waiting for you", "Buy 16 shares at $265.70"]);
    const [placed] = fillFacts([position({ status: "PENDING_APPROVAL", orders: [order({ status: "PENDING" })] })]);
    expect([fillTag(placed), fillNote(placed)]).toEqual([{ action: "BUY", state: "placed" }, "waiting to fill"]);
  });

  it("a fill is the action done, at its fill price; a trim and a sale are named by their intent", () => {
    const [bought] = fillFacts([position({ orders: [order({ status: "FILLED", filledQty: 16, filledPrice: 266.1, filledAt: at("2026-12-03T14:40:00Z") })] })]);
    expect([fillTag(bought), fillNote(bought), fillSentence(bought)]).toEqual([{ action: "BUY", state: "filled" }, null, "Bought 16 shares at $266.10"]);
    expect(tradeActionOf("PARTIAL_CLOSE", "SELL")).toBe("TRIM");
    expect(tradeActionOf("CLOSE", "SELL")).toBe("SELL");
    expect(tradeActionOf("CLOSE", "BUY", "SHORT")).toBe("COVER");
    expect(tradeActionOf(null, "SELL")).toBe("SELL");
    // A move to another analyst is named the same way, though it trades nothing; an approved one is done.
    expect(tradeActionOf("MOVE", "MOVE")).toBe("MOVE");
    expect(tradeStateOf("APPROVED")).toBe("filled");
  });

  it("anything not waiting, sent or filled has ended", () => {
    expect(["AWAITING_APPROVAL", "PENDING", "FILLED", "REJECTED", "EXPIRED", "WITHDRAWN", "CANCELLED"].map(tradeStateOf)).toEqual(["proposed", "placed", "filled", "ended", "ended", "ended", "ended"]);
  });

  it("a cancel order is not a row", () => {
    expect(fillFacts([position({ orders: [order({ intent: "CANCEL", status: "FILLED" })] })]).filter((r) => r.id === "o1")).toEqual([]);
  });
});
