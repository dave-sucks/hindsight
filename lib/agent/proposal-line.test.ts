/**
 * A proposal's line, as list_proposals gives it to the model and a replayed
 * case reads it (docs/plans/TOOLS.md §2). Made-up figures.
 */
import { proposalLine, proposalPrices, proposalsText, type ProposalFacts } from "./proposal-line";
import type { DayBar } from "@/lib/discovery/pick-grades";

const bar = (date: string, close: number): DayBar => ({ date, open: close, close });

const sale: ProposalFacts = {
  id: "ord1",
  symbol: "NVDA",
  intent: "CLOSE",
  side: "SELL",
  direction: "LONG",
  quantity: 12,
  analyst: "Tech Leaders",
  analystId: "a1",
  moveTo: null,
  status: "REJECTED",
  proposed: true,
  createdAt: "2026-12-04T15:00:00.000Z",
  proposedPrice: 180,
  closeBefore: { date: "2026-12-03", close: 178 },
  now: { price: 171, close: null },
  spSince: 0.012,
  rationale: "The floor broke on volume.",
  rejectionMessage: "Hold through the report.",
  withdrawnReason: null,
  filledPrice: null,
  filledAt: null,
  expiresAt: "2026-12-09T21:00:00.000Z",
};

describe("a proposal's line", () => {
  it("says the stock, side and shares, analyst, the date and price proposed, the answer, the price now, the moves since and its id", () => {
    expect(proposalLine(sale)).toBe("NVDA · Sell 12 sh · Tech Leaders · proposed Dec 4 at $180.00 · declined · now $171.00, −5.0% since; S&P +1.2% · id ord1");
  });

  it("reads a sale against its price then, never against what was paid", () => {
    expect(proposalLine(sale)).not.toMatch(/cost|paid|avg/i);
  });

  it("before the proposal price was saved, its price then is the last close before it, said in words", () => {
    expect(proposalLine({ ...sale, proposedPrice: null })).toContain("proposed Dec 4 at $178.00, Dec 3's close; the proposal price wasn't saved");
  });

  it("after the bell, the price now is a close, said as one", () => {
    expect(proposalLine({ ...sale, now: { price: 171, close: "2026-12-09" } })).toContain("$171.00 at Dec 9's close, −5.0% since");
  });

  it("at full, how it ended and its reason", () => {
    expect(proposalLine(sale, "full")).toBe(
      'NVDA · Sell 12 sh · Tech Leaders · proposed Dec 4 at $180.00 · declined: "Hold through the report." · now $171.00, −5.0% since; S&P +1.2% · id ord1\n  Reason: The floor broke on volume.',
    );
    expect(proposalLine({ ...sale, status: "FILLED", filledPrice: 179.5, filledAt: "2026-12-04T15:01:00.000Z" }, "full")).toContain("approved, filled at $179.50 on Dec 4");
    expect(proposalLine({ ...sale, status: "EXPIRED" }, "full")).toContain("expired unanswered on Dec 9");
  });

  it("a move is a line like any trade", () => {
    expect(proposalLine({ ...sale, intent: "MOVE", side: "MOVE", moveTo: "Growth", status: "APPROVED" })).toMatch(/^NVDA · Move to Growth · Tech Leaders · .* · approved · /);
  });

  it("a trim and a buy say so", () => {
    expect(proposalLine({ ...sale, intent: "PARTIAL_CLOSE" })).toContain("· Trim 12 sh ·");
    expect(proposalLine({ ...sale, intent: "OPEN", side: "BUY", status: "AWAITING_APPROVAL" })).toContain("· Buy 12 sh · Tech Leaders · proposed Dec 4 at $180.00 · waiting for the owner ·");
  });

  it("the reply's first line says how many, and how to narrow it when the limit left some out", () => {
    expect(proposalsText({ proposals: [sale], status: "REJECTED", more: 7 }).split("\n")[0]).toBe("1 proposal declined, newest first. 7 more: narrow with since, until or ticker.");
    expect(proposalsText({ proposals: [], status: "AWAITING_APPROVAL", more: 0 })).toBe("Nothing waits for the owner.");
  });
});

describe("a proposal's prices", () => {
  it("the S&P from the last close the proposal knew to the price now; its price then from the close before it", () => {
    const spy = [bar("2026-12-03", 600), bar("2026-12-04", 610)];
    const stock = [bar("2026-12-03", 178), bar("2026-12-04", 181)];
    // 10:00 AM ET Dec 4: the Dec 3 close is the last it knew.
    expect(proposalPrices(new Date("2026-12-04T15:00:00Z"), stock, spy, { price: 171, close: null }, 612)).toEqual({
      closeBefore: { date: "2026-12-03", close: 178 },
      now: { price: 171, close: null },
      spSince: 612 / 600 - 1,
    });
  });
});
