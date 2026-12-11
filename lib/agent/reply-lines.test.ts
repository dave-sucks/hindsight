/**
 * What a tool that acts, and every other tool, answers the model with (ER-150, PR 4): the trade's line and the
 * stock's line in their shared words, a refusal's own sentence, the page's rows in their words; no raw data.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: jest.fn() }));
jest.mock("@/lib/market-data/live-quote", () => ({ getLiveQuotes: jest.fn() }));

import { actingText, itemsText, withStockRow, withTradeRows } from "./reply-lines";
import { stockLines, type StockTableRow } from "./stock-table";
import { withoutCard } from "@/lib/agent/tools/thesis-reply";
import { proposalsTable, type ProposalFacts } from "./proposal-line";

const TRADE = "NVDA · Sell 12 sh · Tech Leaders · proposed Dec 11 at $180.00 · waiting for the owner, until Dec 15's close · now $180.00, +0.0% since; S&P +0.0% · would realize +$360.00 · id o1";
const STOCK = "NVDA (held) · Price $180.00 · Day +1.2% · Waiting for you sell 12";
const card = { kind: "proposal", orderId: "o1", ticker: "NVDA" };

describe("a trade tool's reply", () => {
  it("that made a card is the trade's line in place of its own sentence, then the sizing and the stock's line", () => {
    const r = { ok: true, summary: "Close proposed: $NVDA", data: { success: true, status: "PROPOSED", orderId: "o1", message: "Proposed selling 12 NVDA at about $180.00, $2,160.", items: [card], trade_lines: [TRADE], stock_line: STOCK } };
    expect(actingText(r)).toBe(`${TRADE}\n${STOCK}`);
    expect(actingText({ ...r, data: { ...r.data, sizing: ["After the sale: none left."] } })).toBe(`${TRADE}\nAfter the sale: none left.\n${STOCK}`);
  });

  it("that made no card keeps its own sentence first: a card that already waits says no second one was made", () => {
    const waits = "A sale of 12 sh of $NVDA, Tech Leaders's card, already waits for the owner. It stays as it is: no second card is made.";
    const r = { ok: true, summary: "$NVDA: a sale already waits for the owner", data: { success: true, status: "PROPOSED", orderId: "o1", message: waits, trade_lines: [TRADE], stock_line: STOCK } };
    expect(actingText(r)).toBe(`${waits}\n${TRADE}\n${STOCK}`);
  });

  it("that refused is its sentence (why, and what to do instead) and the stock's line, never a trade's line", () => {
    const r = { ok: true, summary: "Trade blocked: $NVDA", data: { success: false, status: "FAILED", message: "No shares to sell.", trade_lines: [TRADE], stock_line: STOCK } };
    expect(actingText(r)).toBe(`No shares to sell.\n${STOCK}`);
  });

  it("passes a crash through as it was", () => {
    const r = { ok: false, error: "boom" };
    expect(actingText(r)).toBe(r);
  });
});

describe("any other tool's reply", () => {
  it("is the page's rows in their words, with no raw data", () => {
    const r = { ok: true, summary: "2 dated FDA decisions", data: { items: [{ kind: "generic", text: "2 dated FDA decisions (whole market)." }, { kind: "ticker", ticker: "BBIO", tag: "PDUFA", text: "BridgeBio · 2026-12-14" }], events: [{ raw: true }] } };
    expect(itemsText(r)).toBe("2 dated FDA decisions (whole market).\nBBIO PDUFA: BridgeBio · 2026-12-14");
  });

  it("a table is its header and its rows", () => {
    const r = { ok: true, summary: "x", data: { items: [{ kind: "table", columns: ["Day", "EPS"], rows: [{ ticker: "MU", cells: ["Dec 17", { text: "+$1.20", tone: "pos" }] }] }] } };
    expect(itemsText(r)).toBe("Stock | Day | EPS\nMU | Dec 17 | +$1.20");
  });

  it("with no rows is its sentence, then a refusal's note and the stock's line", () => {
    const r = { ok: true, summary: "Dispatch refused for $NVDA: written 3 minutes ago.", data: { childRunId: null, status: "FAILED", note: "Read it with get_theses.", stock_line: STOCK } };
    expect(itemsText(r)).toBe(`Dispatch refused for $NVDA: written 3 minutes ago.\nRead it with get_theses.\n${STOCK}`);
  });
});

describe("a reply on a stock, on the page (ER-150, final review item 5)", () => {
  const row: StockTableRow = {
    ticker: "NVDA", status: "held", analyst: null, situations: [], playbook: null, price: 180, dayPct: 1.2, volume: 1, move5dPct: null,
    vsSpy1M: null, vsSpy3M: null, vs50dPct: null, offHighPct: null, buy: null, sinceWatchPct: null, watchDays: null, weightPct: null,
    heldDays: null, sinceBuyPct: null, floor: null, offPeakPct: null, outlook: null, conviction: null, nextReport: null, reportDays: null, waiting: null,
  };
  const table = { asOf: null, rows: [row] };

  it("draws the stock as its row in the stock table, after the sentence the reply wrote, which keeps no ticker", () => {
    const d = withStockRow({ items: [{ kind: "ticker", ticker: "nvda", tag: "still working", text: "Writer still working." }, { kind: "generic", text: "Watch progress." }] }, "x", table);
    const items = d.items as Array<{ kind: string; text?: string; rows?: Array<{ ticker: string }> }>;
    expect(items.map((i) => i.kind)).toEqual(["generic", "generic", "table"]);
    expect(items[0].text).toBe("Still working: Writer still working.");
    expect(items[2].rows?.map((r) => r.ticker)).toEqual(["NVDA"]);
  });

  it("leads with the reply's sentence when it has no rows of its own (a thesis edit), and leaves a stock no longer in the book as it was", () => {
    const items = withStockRow({ ok: true }, "Conviction set to high on NVDA.", table).items as Array<{ kind: string; text?: string }>;
    expect(items.map((i) => i.kind)).toEqual(["generic", "table"]);
    expect(items[0].text).toBe("Conviction set to high on NVDA.");
    const gone = { items: [{ kind: "generic", text: "Stopped watching NVDA." }] };
    expect(withStockRow(gone, "x", null)).toBe(gone);
    // A stock no longer in the book, with no rows of its own: its sentence is its row, not the old ticker-and-sentence row.
    expect(withStockRow({ ok: true }, "Stopped watching NVDA.", null).items).toEqual([{ kind: "generic", text: "Stopped watching NVDA." }]);
  });

  it("an edit tool's model reply drops the page's rows and the card: the model reads the summary and stock_line once", () => {
    const d = { ...withStockRow({ ok: true, card: { id: "t1" } }, "Conviction set to high on NVDA.", table), stock_line: stockLines(table)[0] };
    const sent = (withoutCard({ ok: true, summary: "Conviction set to high on NVDA.", data: d } as never) as { data: Record<string, unknown> }).data;
    expect(sent).not.toHaveProperty("items");
    expect(sent).not.toHaveProperty("card");
    expect(sent.stock_line).toBe(stockLines(table)[0]);
  });

  it("is said to the model once: its line, not its one-row table", () => {
    const line = stockLines(table)[0];
    const d = { ...withStockRow({ items: [{ kind: "generic", text: "Watching NVDA." }] }, "x", table), ticker: "NVDA", stock_line: line };
    expect(itemsText({ ok: true, summary: "x", data: d })).toBe(`Watching NVDA.\n${line}`);
  });
});

describe("a trade tool's reply on the page", () => {
  // The sale the reply names, as its order reads (lib/agent/proposal-facts-load.ts).
  const sale: ProposalFacts = {
    id: "o1", symbol: "NVDA", intent: "CLOSE", side: "SELL", direction: "LONG", quantity: 12, analyst: "Tech Leaders", analystId: "a1", moveTo: null,
    status: "AWAITING_APPROVAL", proposed: true, createdAt: "2026-12-11T15:00:00.000Z", proposedAt: "2026-12-11T15:00:00.000Z", answeredAt: null,
    proposedPrice: 180, closeBefore: null, now: { price: 180, close: null }, spSince: 0, rationale: null, rejectionMessage: null, withdrawnReason: null,
    filledPrice: null, filledAt: null, expiresAt: "2026-12-15T21:00:00.000Z", avgCost: 150, playbook: "Pullback",
  };
  const row = proposalsTable([sale]);

  it("draws a card as get_trades' row of its trade, with Approve and Decline", () => {
    const d = withTradeRows({ orderId: "o1", items: [card] }, [sale]);
    expect(d.items).toEqual([{ ...card, ...row }]);
  });

  it("draws a fill, an order at the broker, a withdrawal or the card that already waits as the trade's row, in place of the tool's own row on the stock", () => {
    const filled: ProposalFacts = { ...sale, status: "FILLED", answeredAt: "2026-12-11T15:05:00.000Z", filledPrice: 181, filledAt: "2026-12-11T15:05:01.000Z" };
    const withdrawn = { orderIds: ["o1"], items: [{ kind: "ticker", ticker: "NVDA", tag: "Withdrawn", text: "Withdrew the sale." }] };
    expect(withTradeRows(withdrawn, [filled]).items).toEqual([{ kind: "table", ...proposalsTable([filled]) }]);
    // A reply with only the old ticker rows: the page reads the items first, so the trade's row is all it draws.
    const waits = { orderId: "o1", tickers: [{ ticker: "NVDA", tag: "Waiting", summary: "A sale already waits." }] };
    expect(withTradeRows(waits, [sale]).items).toEqual([{ kind: "table", ...row }]);
  });

  it("keeps a reply's other rows (a note), and a reply that names no trade as it was", () => {
    const note = { kind: "generic", text: "After the sale: none left." };
    expect(withTradeRows({ orderId: "o1", items: [note] }, [sale]).items).toEqual([note, { kind: "table", ...row }]);
    const refused = { success: false, message: "No shares to sell.", tickers: [{ ticker: "NVDA", tag: "Failed", summary: "No shares to sell." }] };
    expect(withTradeRows(refused, [])).toBe(refused);
  });

  it("with the stock still in the book: the trade's row, then the stock's, and no sentence left of the tool's own row (addLines' order)", () => {
    const stockRow: StockTableRow = {
      ticker: "NVDA", status: "held", analyst: null, situations: [], playbook: null, price: 180, dayPct: 1.2, volume: 1, move5dPct: null,
      vsSpy1M: null, vsSpy3M: null, vs50dPct: null, offHighPct: null, buy: null, sinceWatchPct: null, watchDays: null, weightPct: null,
      heldDays: null, sinceBuyPct: null, floor: null, offPeakPct: null, outlook: null, conviction: null, nextReport: null, reportDays: null, waiting: null,
    };
    const withdrawn = { orderIds: ["o1"], items: [{ kind: "ticker", ticker: "NVDA", tag: "Withdrawn", text: "Withdrew the sale." }] };
    const items = withStockRow(withTradeRows(withdrawn, [sale]), "Withdrew the sale.", { asOf: null, rows: [stockRow] }).items as Array<{ kind: string; rows?: Array<{ ticker?: string }> }>;
    expect(items.map((i) => i.kind)).toEqual(["table", "table"]);
    expect(items[0]).toEqual({ kind: "table", ...row });
    expect(items[1].rows?.map((r) => r.ticker)).toEqual(["NVDA"]);
  });

  it("with the stock no longer in the book (the sale filled): the trade's row alone, its sentence not added as a second row", () => {
    const filled: ProposalFacts = { ...sale, status: "FILLED", answeredAt: "2026-12-11T15:05:00.000Z", filledPrice: 181, filledAt: "2026-12-11T15:05:01.000Z" };
    const sold = { orderId: "o1", items: [{ kind: "ticker", ticker: "NVDA", tag: "Filled", text: "Sold 12 NVDA." }] };
    expect(withStockRow(withTradeRows(sold, [filled]), "Sold 12 NVDA.", null).items).toEqual([{ kind: "table", ...proposalsTable([filled]) }]);
  });
});
