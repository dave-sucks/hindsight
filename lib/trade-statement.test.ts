/**
 * Approving a proposal does not finish the trade — the order goes to Alpaca
 * and the fill lands minutes later. Every other surface calls that moment
 * "Executing" (EXECUTING_LABEL), but this sentence kept saying "Proposed"
 * through it, so an approved order still read as waiting on a decision.
 */
import { buildTradeSentence, proposedLine, updatedLine } from "./trade-statement";

describe("buildTradeSentence — the proposed → executing swap", () => {
  it("leads a buy with Executing once it is sent", () => {
    expect(
      buildTradeSentence({ kind: "proposed-buy", qty: 29, entry: 333.85, executing: true }),
    ).toBe("Executing: Buy 29 shares at $333.85");
  });

  it("leads an exit with Executing once it is sent", () => {
    expect(
      buildTradeSentence({
        kind: "proposed-exit",
        qty: 13,
        entry: 895.93,
        current: 1091.77,
        exitVerb: "close",
        executing: true,
      }),
    ).toBe("Executing: Sell at $1091.77, bought 13 shares at $895.93");
  });

  it("still says Proposed while the decision is yours", () => {
    expect(buildTradeSentence({ kind: "proposed-buy", qty: 29, entry: 333.85 })).toBe(
      "Proposed: Buy 29 shares at $333.85",
    );
    expect(
      buildTradeSentence({
        kind: "proposed-exit",
        qty: 13,
        entry: 895.93,
        current: 1091.77,
        exitVerb: "close",
      }),
    ).toBe("Proposed: Sell at $1091.77, bought 13 shares at $895.93");
  });

  it("leaves the settled states alone", () => {
    expect(
      buildTradeSentence({ kind: "holding", qty: 39, entry: 276.9, current: 253.56 }),
    ).toBe("Holding 39 shares, avg cost $276.90, now trading at $253.56");
    // The feed's buy is the event, so it keeps the past tense and the price paid.
    expect(buildTradeSentence({ kind: "bought", qty: 39, entry: 276.9 })).toBe("Bought 39 shares at $276.90");
    expect(
      buildTradeSentence({ kind: "closed", qty: 3.54, entry: 282.35, closePrice: 416.63 }),
    ).toBe("Sold at $416.63, bought 3.54 shares at $282.35");
  });
});

describe("a waiting card's corner lines (Eastern time)", () => {
  it("names the price when it was kept, and the time either way", () => {
    expect(proposedLine("2026-11-17T14:30:00Z", 40.42)).toBe("Proposed at $40.42 on Nov 17, 9:30 AM");
    expect(proposedLine("2026-11-13T14:50:00Z", null)).toBe("Proposed Nov 13, 9:50 AM");
    expect(updatedLine("2026-12-02T15:04:00Z", 1150.525)).toBe("Updated at $1,150.53 on Dec 2, 10:04 AM");
  });
});
