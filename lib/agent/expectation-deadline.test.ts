/** When a buy's expectation comes due, and the line the Thesis tab draws from it (Dave, Dec 9). */
import { expectationDeadline, shareOfMove } from "./expectation";
import { expectationLine } from "@/lib/thesis/expectation-line";

describe("a buy's expectation on the Thesis tab", () => {
  it("comes due that many trading days after the fill, past weekends and holidays", () => {
    // Fri Dec 18, 2026 + 5 trading days: Dec 21, 22, 23, 24, then 28 (the 25th is Christmas).
    expect(expectationDeadline({ tradingDays: 5 }, new Date("2026-12-18T15:00:00Z"))).toBe("2026-12-28");
  });
  it("counts the day in Eastern time, whatever the hour of the fill", () => {
    // 8:30 PM ET on Fri Dec 18 is Dec 19 in UTC: still Dec 28.
    expect(expectationDeadline({ tradingDays: 5 }, new Date("2026-12-19T01:30:00Z"))).toBe("2026-12-28");
  });
  it("keeps a date the playbook set off the event", () => {
    expect(expectationDeadline({ tradingDays: 30, by: "2027-02-01" }, new Date("2026-12-19T15:00:00Z"))).toBe("2027-02-01");
  });
  it("says where, by when, and how far along, from what we paid", () => {
    const trade = { paid: 400, to: 480, deadline: "2027-01-22" };
    const today = "2027-01-05";
    expect(expectationLine(trade, 430, today)).toBe("Expects $480.00 by Jan 22 · 37% of the way there");
    expect(expectationLine(trade, 479.9, today)).toBe("Expects $480.00 by Jan 22 · 99% of the way there");
    expect(expectationLine(trade, 480, today)).toBe("Expects $480.00 by Jan 22 · reached");
    expect(expectationLine(trade, 390, today)).toBe("Expects $480.00 by Jan 22 · $10.00 under what we paid");
    expect(expectationLine(trade, 430, "2027-01-25")).toBe("Expects $480.00 by Jan 22 · 37% of the way there · past its date");
    expect(expectationLine(trade, null, today)).toBe("Expects $480.00 by Jan 22");
  });
  it("is the agent's own rule for the share of the move", () => {
    expect(shareOfMove(400, 480, 430)).toBe(37);
    expect(shareOfMove(400, 380, 430)).toBeNull();
  });
});
