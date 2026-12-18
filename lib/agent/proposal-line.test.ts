/**
 * A proposal's line, as get_trades gives it to the model and a replayed
 * case reads it (docs/plans/TOOLS.md §2). Made-up figures.
 */
import { answerDollars, fillLine, proposalLine, proposalPrices, proposalsTable, proposalsText, tradeGroups, tradeGroupsTable, tradeGroupsText, type ProposalFacts } from "./proposal-line";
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
  proposedAt: "2026-12-04T15:00:00.000Z",
  answeredAt: "2026-12-05T16:00:00.000Z",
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

describe("a fill's line (fillLine): the one way a fill is said", () => {
  it("names the stock when given, the trade's word and shares, and the fill with its day", () => {
    expect(fillLine({ symbol: "NVDA", intent: "OPEN", side: "BUY", shares: 12, price: 182, at: "2026-12-05T15:00:00Z" })).toBe("NVDA · Buy 12 sh · filled at $182.00 on Dec 5");
    expect(fillLine({ intent: "ADD", side: "BUY", shares: 6, price: 175.5 })).toBe("Add 6 sh · filled at $175.50");
    expect(fillLine({ intent: "CLOSE", side: "BUY", direction: "SHORT", shares: 4, price: 50 })).toBe("Cover 4 sh · filled at $50.00");
  });
});

describe("a proposal's line", () => {
  it("says the stock, side and shares, analyst, the date and price proposed, the answer and when, the price now, the moves since, what the answer made or lost and its id", () => {
    // Declining the sale kept 12 shares that fell $9 each.
    expect(proposalLine(sale)).toBe("NVDA · Sell 12 sh · Tech Leaders · proposed Dec 4 at $180.00 · declined Dec 5 · now $171.00, −5.0% since; S&P +1.2% · declining it lost $108.00 · id ord1");
    expect(proposalLine({ ...sale, now: { price: 190, close: null } })).toContain("declining it made $120.00");
  });

  it("dates it by its card's time, else when the order was saved", () => {
    expect(proposalLine({ ...sale, proposedAt: "2026-12-07T15:00:00.000Z" })).toContain("proposed Dec 7 at");
    expect(proposalLine({ ...sale, proposedAt: null })).toContain("proposed Dec 4 at");
  });

  it("a filled buy says both prices, measures the move from the fill, and what approving it made", () => {
    const buy: ProposalFacts = { ...sale, intent: "OPEN", side: "BUY", status: "FILLED", filledPrice: 182, filledAt: "2026-12-05T16:00:01.000Z", now: { price: 191.1, close: null } };
    expect(proposalLine(buy)).toBe("NVDA · Buy 12 sh · Tech Leaders · proposed Dec 4 at $180.00 · approved Dec 5, filled at $182.00 · now $191.10, +5.0% since the fill; S&P +1.2% · approving it made $109.20 · id ord1");
    expect(proposalLine({ ...buy, now: { price: 172, close: null } })).toContain("approving it lost $120.00");
    // A filled sale saved what the price fell after it.
    expect(proposalLine({ ...buy, intent: "CLOSE", side: "SELL", now: { price: 172, close: null } })).toContain("approving it made $120.00");
    // A fill with no card: no answer, only the trade's own result.
    expect(proposalLine({ ...buy, proposed: false, answeredAt: null })).toContain("· filled without a proposal at $182.00 · now $191.10, +5.0% since the fill; S&P +1.2% · the trade made $109.20 ·");
  });

  it("a buy not made: what declining or letting it run out made or lost", () => {
    const buy: ProposalFacts = { ...sale, intent: "OPEN", side: "BUY", status: "EXPIRED", answeredAt: "2026-12-09T21:00:00.000Z" };
    expect(proposalLine(buy)).toContain("· expired unanswered Dec 9 · now $171.00, −5.0% since; S&P +1.2% · letting it run out made $108.00 ·");
    expect(proposalLine({ ...buy, status: "WITHDRAWN", answeredAt: "2026-12-06T15:00:00.000Z" })).toContain("withdrawn Dec 6 · now $171.00, −5.0% since; S&P +1.2% · taking it back made $108.00");
  });

  it("no dollars while it waits or sits at the broker", () => {
    expect(proposalLine({ ...sale, status: "AWAITING_APPROVAL", answeredAt: null })).not.toMatch(/made|lost/);
    expect(proposalLine({ ...sale, status: "PENDING" })).toContain("· approved Dec 5, at the broker · now $171.00, −5.0% since; S&P +1.2% · id ord1");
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
      'NVDA · Sell 12 sh · Tech Leaders · proposed Dec 4 at $180.00 · declined Dec 5: "Hold through the report." · now $171.00, −5.0% since; S&P +1.2% · declining it lost $108.00 · id ord1\n  Reason: The floor broke on volume.',
    );
    // Approved Friday after the bell, filled at Monday's open: the approval first, then the fill on its own day.
    expect(proposalLine({ ...sale, status: "FILLED", answeredAt: "2026-12-04T21:30:00.000Z", filledPrice: 179.5, filledAt: "2026-12-07T14:30:05.000Z" }, "full")).toContain("approved Dec 4, filled at $179.50 on Dec 7");
    expect(proposalLine({ ...sale, status: "EXPIRED", answeredAt: "2026-12-09T21:00:00.000Z" }, "full")).toContain("expired unanswered Dec 9");
  });

  it("a move has no price: its line says when it was proposed and answered, and none of the prices", () => {
    expect(proposalLine({ ...sale, intent: "MOVE", side: "MOVE", moveTo: "Growth", status: "APPROVED", proposedPrice: null })).toBe("NVDA · Move to Growth · Tech Leaders · proposed Dec 4 · approved Dec 5 · id ord1");
  });

  it("a trim and a buy say so", () => {
    expect(proposalLine({ ...sale, intent: "PARTIAL_CLOSE" })).toContain("· Trim 12 sh ·");
    expect(proposalLine({ ...sale, intent: "OPEN", side: "BUY", status: "AWAITING_APPROVAL" })).toContain("· Buy 12 sh · Tech Leaders · proposed Dec 4 at $180.00 · waiting for the owner, until Dec 9's close ·");
  });

  it("names its playbook after its analyst when it was read, the same word for none; a recorded reply without it says nothing of one", () => {
    expect(proposalLine({ ...sale, playbook: "Pullback" })).toContain("· Tech Leaders · playbook Pullback · proposed Dec 4 at $180.00 ·");
    expect(proposalLine({ ...sale, intent: "MOVE", side: "MOVE", moveTo: "Growth", playbook: "Pullback" })).toContain("· Tech Leaders · playbook Pullback · proposed Dec 4 ·");
    expect(proposalLine(sale)).not.toContain("playbook");
  });

  it("the reply is the lines, then how many more and how to narrow when the limit left some out; no count sentence", () => {
    expect(proposalsText({ proposals: [sale], status: "REJECTED", more: 7 }).split("\n")).toEqual([proposalLine(sale), "7 more: narrow with since, until or ticker."]);
    expect(proposalsText({ proposals: [sale], status: "REJECTED", more: 0 })).toBe(proposalLine(sale));
    expect(proposalsText({ proposals: [], status: "AWAITING_APPROVAL", more: 0 })).toBe("Nothing waits for the owner.");
  });
});

describe("a waiting sale", () => {
  const waiting: ProposalFacts = { ...sale, status: "AWAITING_APPROVAL", answeredAt: null, avgCost: 150 };

  // Expert reviews 2.4-5, 2.5-8: a sale proposed again and again says so, from the first one's price.
  it("a waiting trade proposed before says how many times since the first, its price and the move since; the first says nothing", () => {
    const again: ProposalFacts = { ...waiting, history: { since: "2026-09-14T14:00:00.000Z", times: 30, price: 209.64 } };
    expect(proposalLine(again)).toContain("· waiting for the owner, until Dec 9's close · proposed 30 times since Sep 14 at $209.64, −18.4% since · now $171.00");
    expect(proposalsTable([again]).rows[0].cells[3]).toBe("waiting for the owner, until Dec 9's close; proposed 30 times since Sep 14 at $209.64, −18.4% since");
    expect(proposalLine({ ...again, history: { ...again.history!, price: null } })).toContain("· proposed 30 times since Sep 14 · ");
    expect(proposalLine({ ...again, history: { ...again.history!, times: 1 } })).not.toContain("times since");
    // Once answered, the line says the answer, not the history.
    expect(proposalLine({ ...again, status: "EXPIRED", answeredAt: "2026-12-09T21:00:00.000Z" })).not.toContain("times since");
  });

  it("says when it ends and what it would realize at the price now, against the position's cost", () => {
    // 12 shares bought at $150, now $171: +$252 if the owner approves.
    expect(proposalLine(waiting)).toBe("NVDA · Sell 12 sh · Tech Leaders · proposed Dec 4 at $180.00 · waiting for the owner, until Dec 9's close · now $171.00, −5.0% since; S&P +1.2% · would realize +$252.00 · id ord1");
    expect(proposalLine({ ...waiting, intent: "PARTIAL_CLOSE", now: { price: 140, close: null } })).toContain("· would realize −$120.00 ·");
    // A short is covered: it gains as the price falls.
    expect(proposalLine({ ...waiting, direction: "SHORT", now: { price: 140, close: null } })).toContain("· would realize +$120.00 ·");
  });

  it("once filled, only what approving it made or lost since: what a sale realized is its closed trade's", () => {
    const sold: ProposalFacts = { ...waiting, status: "FILLED", answeredAt: "2026-12-05T16:00:00.000Z", filledPrice: 176, filledAt: "2026-12-05T16:00:01.000Z" };
    // Sold at $176; the price fell $5 since, so approving it made $60.
    expect(proposalLine(sold)).toContain("· approved Dec 5, filled at $176.00 · now $171.00, −2.8% since the fill; S&P +1.2% · approving it made $60.00 · id ord1");
    expect(proposalLine(sold)).not.toContain("realize");
  });

  it("without the position's cost (a recorded reply), says no dollars", () => {
    expect(proposalLine({ ...waiting, avgCost: undefined })).not.toContain("realize");
  });
});

describe("the trades on the run page", () => {
  it("one row each, from the same facts and in the same words as the line", () => {
    const waiting: ProposalFacts = { ...sale, status: "AWAITING_APPROVAL", answeredAt: null, avgCost: 150 };
    const t = proposalsTable([{ ...waiting, playbook: "Pullback" }, sale]);
    expect(t.columns).toEqual(["Trade", "Proposed", "Price then", "Answer", "Price now", "Since", "S&P since", "Made, lost or would realize", "Analyst", "Playbook"]);
    const text = (c: string | { text: string }) => (typeof c === "string" ? c : c.text);
    expect(t.rows.map((r) => [r.ticker, ...r.cells.map(text)])).toEqual([
      ["NVDA", "Sell 12 sh", "Dec 4", "$180.00", "waiting for the owner, until Dec 9's close", "$171.00", "−5.0%", "+1.2%", "would realize +$252.00", "Tech Leaders", "Pullback"],
      // A reply read without its playbook (one recorded before it) leaves the column empty.
      ["NVDA", "Sell 12 sh", "Dec 4", "$180.00", "declined Dec 5", "$171.00", "−5.0%", "+1.2%", "declining it lost $108.00", "Tech Leaders", "—"],
    ]);
    // Every word of a row is in its line.
    const line = proposalLine({ ...waiting, playbook: "Pullback" });
    for (const c of t.rows[0].cells.slice(2)) expect(line).toContain(text(c));
    for (const c of t.rows[1].cells.slice(2, -1)) expect(proposalLine(sale)).toContain(text(c));
  });

  it("marks each row's logo with its side: a buy's plus, a sale's minus, none on a move", () => {
    const buy: ProposalFacts = { ...sale, intent: "OPEN", side: "BUY" };
    const move: ProposalFacts = { ...sale, intent: "MOVE", side: "MOVE", moveTo: "Growth" };
    expect(proposalsTable([buy, sale, move]).rows.map((r) => r.actionIcon)).toEqual(["buy", "sell", undefined]);
  });

  it("a move has no prices", () => {
    const t = proposalsTable([{ ...sale, intent: "MOVE", side: "MOVE", moveTo: "Growth", status: "APPROVED", proposedPrice: null }]);
    expect(t.rows[0].cells.slice(0, 5)).toEqual(["Move to Growth", "Dec 4", "—", "approved Dec 5", "—"]);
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

  it("once filled, the S&P from the last close before the fill", () => {
    const spy = [bar("2026-12-03", 600), bar("2026-12-04", 610)];
    // Proposed Dec 4, filled 10:00 AM ET Dec 5: the S&P from the Dec 4 close.
    expect(proposalPrices(new Date("2026-12-04T15:00:00Z"), [], spy, null, 612, new Date("2026-12-05T15:00:00Z")).spSince).toBeCloseTo(612 / 610 - 1);
  });
});

describe("a trades read's totals (group)", () => {
  // Declining the NVDA sale lost $108; approving a buy that rose made $109.20; a buy let run out that fell made $108.
  const declined = { ...sale, playbook: "Base breakout" };
  const filled: ProposalFacts = { ...sale, id: "ord2", intent: "OPEN", side: "BUY", status: "FILLED", filledPrice: 182, now: { price: 191.1, close: null }, playbook: "Base breakout" };
  const ranOut: ProposalFacts = { ...sale, id: "ord3", intent: "OPEN", side: "BUY", status: "EXPIRED", analyst: "PEAD", analystId: "a2", playbook: null };
  const waiting: ProposalFacts = { ...sale, id: "ord4", status: "AWAITING_APPROVAL", answeredAt: null, analyst: "PEAD", analystId: "a2", playbook: "Earnings drift" };
  const all = [declined, filled, ranOut, waiting];

  it("adds each answer's dollars from the same numbers as its line, and none while it waits", () => {
    expect(answerDollars(declined)).toBeCloseTo(-108);
    expect(answerDollars(filled)).toBeCloseTo(109.2);
    expect(answerDollars(ranOut)).toBeCloseTo(108);
    expect(answerDollars(waiting)).toBeNull();
  });

  it("totals by analyst: trades, each stage, made, lost", () => {
    expect(tradeGroups("analyst", all)).toEqual([
      { name: "PEAD", trades: 2, stages: { EXPIRED: 1, AWAITING_APPROVAL: 1 }, made: 108, lost: 0 },
      { name: "Tech Leaders", trades: 2, stages: { REJECTED: 1, FILLED: 1 }, made: expect.closeTo(109.2), lost: expect.closeTo(108) },
    ]);
  });

  it("totals by playbook, none for a trade on a stock with none, and by stage", () => {
    expect(tradeGroups("playbook", all).map((g) => [g.name, g.trades])).toEqual([["Base breakout", 2], ["Earnings drift", 1], ["none", 1]]);
    expect(tradeGroups("stage", all).map((g) => g.name)).toEqual(["declined", "expired unanswered", "filled", "waiting for the owner"]);
  });

  it("says each group in a line, the most trades first, with its net", () => {
    expect(tradeGroupsText({ by: "analyst", status: "all", counted: 4, more: 0, groups: tradeGroups("analyst", all) })).toBe(
      [
        "Totals by analyst of 4 trades of every status.",
        "PEAD: 2 trades (1 waiting for the owner, 1 expired unanswered); made $108.00 and lost $0.00 at the price now, net +$108.00",
        "Tech Leaders: 2 trades (1 filled, 1 declined); made $109.20 and lost $108.00 at the price now, net +$1.20",
      ].join("\n"),
    );
  });

  it("says when the read counted only the newest", () => {
    expect(tradeGroupsText({ by: "stage", status: "all", counted: 500, more: 20, groups: [] })).toContain("The newest 500 are counted, 20 more are not: narrow with since or until.");
  });

  it("draws a row a group, its name last", () => {
    const t = tradeGroupsTable(tradeGroups("analyst", all), "analyst");
    expect(t.columns).toEqual(["Trades", "Stages", "Made", "Lost", "Net", "Analyst"]);
    expect(t.rows[1].cells).toEqual(["2", "1 filled, 1 declined", "$109.20", "$108.00", { text: "+$1.20", tone: "pos" }, "Tech Leaders"]);
  });
});
