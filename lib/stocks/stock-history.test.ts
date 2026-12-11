/**
 * A stock's transactions are its fills: a position that never bought a share
 * (a buy proposal still waiting, or declined or expired) shows no Bought row
 * (CRWD, 2026-12-04: a declined 16-share buy read "Bought 16 shares @ $265.70").
 */
import { fillFacts, fillNote, fillSentence, fillTag, type FillOrder, type FillPosition } from "./stock-history";
import { tradeActionOf, tradeLabel, tradeStateOf } from "@/lib/trade-tag";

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
    realizedPnlPct: null,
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

  it("still stands the open and the close in for an old closed position, its result the percent the server worked out", () => {
    const rows = fillFacts([
      position({ status: "CLOSED", closePrice: 219.46, realizedPnl: 346.56, realizedPnlPct: 7.04, avgCost: 205.02, quantity: 24, closedAt: at("2026-08-12T13:30:00Z"), openedAt: at("2026-07-16T15:50:00Z") }),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["close-pos-1", "open-pos-1"]);
    expect(rows[0].result).toEqual({ dollar: 346.56, pct: 7.04 });
  });
});

// Every order is a row: the trade's label, its dot, and the one sentence every surface writes (lib/trade-tag.ts).
describe("a Transactions row is its order: its label, where it stands, and how it ended", () => {
  it("a declined buy is an ended proposal at the price it was proposed at, never bought (CRWD, 2026-12-04)", () => {
    const [row] = fillFacts([position({ status: "CANCELLED", orders: [order({ status: "REJECTED" })] })]);
    expect(row).toMatchObject({ status: "REJECTED", price: 265.7, quantity: 16 });
    expect([fillTag(row), tradeLabel(fillTag(row)), fillNote(row), fillSentence(row)]).toEqual([{ action: "BUY", state: "ended" }, "Proposal · Buy", "declined", "Declined — Buy 16 shares, $4,251.20 cost"]);
  });

  it("a waiting buy is a proposal, its price in the sentence, and nothing says it waits (the dot does); an approved one is an order", () => {
    const [waiting] = fillFacts([position({ status: "PENDING_APPROVAL", orders: [order({})] })]);
    expect([fillTag(waiting), tradeLabel(fillTag(waiting)), fillNote(waiting), fillSentence(waiting)]).toEqual([{ action: "BUY", state: "proposed" }, "Proposal · Buy", null, "Buy 16 shares, $4,251.20 cost"]);
    const [placed] = fillFacts([position({ status: "PENDING_APPROVAL", orders: [order({ status: "PENDING" })] })]);
    expect([fillTag(placed), tradeLabel(fillTag(placed)), fillNote(placed)]).toEqual([{ action: "BUY", state: "placed" }, "Order · Buy", null]);
  });

  it("a fill is a trade, in the past tense, at its fill price; a trim and a sale are named by their intent", () => {
    const [bought] = fillFacts([position({ orders: [order({ status: "FILLED", filledQty: 16, filledPrice: 266.1, filledAt: at("2026-12-03T14:40:00Z") })] })]);
    expect([fillTag(bought), tradeLabel(fillTag(bought)), fillNote(bought), fillSentence(bought)]).toEqual([{ action: "BUY", state: "filled" }, "Trade · Buy", null, "Bought 16 shares, $4,257.60 cost"]);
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
