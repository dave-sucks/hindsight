/**
 * What a tool that acts, and every other tool, answers the model with (ER-150, PR 4): the trade's line and the
 * stock's line in their shared words, a refusal's own sentence, the page's rows in their words; no raw data.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: jest.fn() }));
jest.mock("@/lib/market-data/live-quote", () => ({ getLiveQuotes: jest.fn() }));

import { actingText, itemsText } from "./reply-lines";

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
