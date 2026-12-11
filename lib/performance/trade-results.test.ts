/**
 * trade-results.test.ts — what the chat reads when Dave asks how the trades
 * have done (DAV-295). Replayed from the real closed book, 2026-09-18.
 *
 * SNOW +20.8% and ZETA +41.5% on the PEAD seat, PBH −11.3% and ANET +3.5%,
 * PRAX +6.6% and SRRK −3.8% and CYTK −6.3% on the Catalyst seat, EME −8.8%
 * on the Compounder. Eight closes, four up: 50% win.
 */
import { buildTradeResults, resultsHeadline } from "./trade-results";
import { gainPct } from "./setup-scorecard";
import type { ClosedTrade } from "./setup-scorecard";

const d = (s: string) => new Date(`${s}T16:00:00Z`);
const t = (
  symbol: string, analyst: string, setupId: string | null, entry: number, close: number,
  peak: number, pnl: number, opened: string, closed: string, initialStop: number | null = null,
): ClosedTrade => ({
  symbol, analyst, setupId, environment: "PAPER", direction: "LONG",
  entry, initialStop, close, peak, realizedPnl: pnl, outcome: pnl > 0 ? "WIN" : "LOSS", closeReason: "STOP",
  // None of the book was trimmed: its shares are its dollars over the move.
  quantity: Math.abs(Math.round(pnl / (close - entry))),
  openedAt: d(opened), closedAt: d(closed),
});

/** The real book: every close since the seats were rebuilt, newest first. */
const BOOK: ClosedTrade[] = [
  t("SRRK", "Catalyst Event PM", "PRE_CATALYST", 53.895, 51.825, 61.3, -192.51, "2026-08-13", "2026-09-14"),
  t("PBH", "PEAD Specialist", "PEAD", 52.975, 46.9886, 53.745, -802.1776, "2026-08-24", "2026-09-11"),
  t("ANET", "PEAD Specialist", "PEAD", 183.827484, 190.274, 202.995, 238.521092, "2026-08-20", "2026-09-01"),
  t("PRAX", "Catalyst Event PM", "PRE_CATALYST", 318.805, 339.69, 390.54, 417.7, "2026-07-20", "2026-08-31"),
  t("EME", "Secular Compounder", "COMPOUNDER_ACCUMULATION", 832.84, 759.72, 863.87, -731.2, "2026-08-13", "2026-08-28"),
  t("ZETA", "PEAD Specialist", "PEAD", 19.71, 27.885, 29.395, 1242.6, "2026-06-23", "2026-08-20", 17.5),
  t("CYTK", "Catalyst Event PM", "PRE_CATALYST", 82.31, 77.105, 83.72, -416.4, "2026-07-17", "2026-08-20"),
  t("SNOW", "PEAD Specialist", "PEAD", 265.029492307692, 320.08, 339.2, 2862.6264, "2026-06-09", "2026-08-19"),
];

describe("the closed book, 2026-09-18", () => {
  const r = buildTradeResults(BOOK);

  it("counts eight trades, four winners, and adds the realized dollars", () => {
    expect(r.trades).toBe(8);
    expect(r.wins).toBe(4);
    expect(r.winRatePct).toBe(50);
    expect(r.realizedTrades).toBe(8);
    expect(r.realizedPnl).toBeCloseTo(2619.16, 1);
  });

  it("R comes from the entry stop, and only from the trades that have one", () => {
    // ZETA: bought $19.71, stop $17.50 → $2.21 of risk; closed $27.885 → +3.7R.
    expect(r.avgR).toBe(3.7);
    expect(r.rTrades).toBe(1);
  });

  it("the headline says it is trade P&L, never the account's return", () => {
    const h = resultsHeadline(r, "since 2026-05-27");
    expect(h).toContain("8 positions sold since 2026-05-27");
    expect(h).toContain("50% win (4 of 8)");
    expect(h).toContain("+3.7R average over the 1 with a readable entry stop");
    expect(h).toContain("+$2,619.16 realized");
    expect(h).toContain("What the positions made, not the account's return.");
  });

  it("an empty window says so rather than reporting zeros as a result", () => {
    expect(resultsHeadline(buildTradeResults([]), "in the last 7 days")).toBe("No positions sold in the last 7 days.");
  });

  it("counts a win from the position's outcome, not the closing price: a trimmed one that closed below its cost won", () => {
    // Bought 20 at $100; trimmed 10 at $120 (+$200); the last 10 sold at $95 (−$50): +$150 on $2,000.
    const trimmed = { ...t("X", "A", "PEAD", 100, 95, 120, 150, "2026-08-01", "2026-08-10"), quantity: 10, cost: 2000 };
    expect(buildTradeResults([trimmed])).toMatchObject({ wins: 1, winRatePct: 100 });
    // Its percent is of all it bought, not the closing price against the cost (−5%).
    expect(gainPct(trimmed)).toBeCloseTo(7.5, 1);
  });

  it("a SHORT is measured the other way", () => {
    const short = { ...t("X", "A", "PEAD", 100, 90, 85, 500, "2026-08-01", "2026-08-10", 105), direction: "SHORT" };
    expect(gainPct(short)).toBeCloseTo(10, 1);
    expect(buildTradeResults([short]).avgR).toBe(2); // $5 of risk, $10 of move
  });
});

describe("the headline", () => {
  it("names no caveat about trims: a position's dollars count every sale, trims included (positions design, PR 1)", () => {
    expect(resultsHeadline(buildTradeResults(BOOK), "since 2026-05-27", "PAPER")).not.toContain("closing leg only");
  });

  it("the book is always said, and an empty window says it too", () => {
    expect(resultsHeadline(buildTradeResults(BOOK), "since 2026-05-27", "PAPER")).toContain("on the paper book");
    expect(resultsHeadline(buildTradeResults([]), "in the last 7 days", "LIVE")).toBe("No positions sold in the last 7 days on the live book.");
  });
});
