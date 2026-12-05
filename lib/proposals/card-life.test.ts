import { cardEndsAt, cardWaitDaysProblem, daysLeftWords, tradingDaysLeft, waitsUntilWords } from "./card-life";

describe("a card waits the owner's trading days, to that day's bell", () => {
  it.each([
    // Made Thursday 3:50 PM ET (the owner's example: a card made late still gets its days): Fri, Mon, Tue.
    ["Thu 3:50 PM", "2026-12-03T20:50:00Z", 3, "2026-12-08T21:00:00.000Z"],
    // Made on a Saturday: Mon, Tue, Wed.
    ["a Saturday", "2026-12-05T15:00:00Z", 3, "2026-12-09T21:00:00.000Z"],
    // Thanksgiving is skipped; the Friday after is a half day, its bell at 1:00 PM.
    ["Mon before Thanksgiving", "2026-11-23T15:00:00Z", 3, "2026-11-27T18:00:00.000Z"],
    ["Wed before Thanksgiving", "2026-11-25T15:00:00Z", 3, "2026-12-01T21:00:00.000Z"],
    ["one day", "2026-12-03T14:30:00Z", 1, "2026-12-04T21:00:00.000Z"],
  ])("made %s", (_name, at, days, end) => {
    expect(cardEndsAt(new Date(at), days).toISOString()).toBe(end);
  });

  it("the wait reads as a time, never as the order's time in force", () => {
    expect(waitsUntilWords(new Date("2026-12-08T21:00:00Z"))).toBe("Waits for you until Tue, Dec 8, 4:00 PM ET");
  });

  it("a wait is a whole number of trading days, 1 to 90", () => {
    expect(cardWaitDaysProblem(3)).toBeNull();
    expect(cardWaitDaysProblem(0)).toBe("Enter 1 to 90 trading days.");
    expect(cardWaitDaysProblem(2.5)).toBe("Enter a whole number of trading days.");
    expect(cardWaitDaysProblem("3")).toBe("Enter a whole number of trading days.");
  });
});

describe("the trading days a card has left, as the row and the card say them (expert review 1.13-4)", () => {
  // Made Thu Dec 3 3:50 PM ET with 3 days: it ends Tue Dec 8 at the bell.
  const end = new Date("2026-12-08T21:00:00Z");
  it.each([
    ["Thu before the bell: today, Fri, Mon, Tue", "2026-12-03T20:55:00Z", 4],
    ["Thu after the bell: Fri, Mon, Tue", "2026-12-03T21:05:00Z", 3],
    ["Saturday: Mon, Tue", "2026-12-05T15:00:00Z", 2],
    ["Tue morning: today", "2026-12-08T14:00:00Z", 1],
    ["Tue after the bell", "2026-12-08T21:01:00Z", 0],
  ])("%s", (_name, now, left) => {
    expect(tradingDaysLeft(new Date(now), end)).toBe(left);
  });
  it("reads as a count and its end", () => {
    expect(daysLeftWords(new Date("2026-12-05T15:00:00Z"), end)).toBe("2 trading days left, until Tue, Dec 8, 4:00 PM ET");
    expect(daysLeftWords(new Date("2026-12-08T14:00:00Z"), end)).toBe("1 trading day left, until Tue, Dec 8, 4:00 PM ET");
    expect(daysLeftWords(new Date("2026-12-09T14:00:00Z"), end)).toBe("its time is up, until Tue, Dec 8, 4:00 PM ET");
  });
});
