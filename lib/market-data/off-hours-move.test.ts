import { offHoursMove } from "./off-hours-move";

// Fri Dec 4 2026's bell, 4:00 PM ET.
const last = { close: 727.08, at: new Date("2026-12-04T21:00:00Z") };
const bar = (t: string, vw: number, v: number) => ({ t, c: vw, vw, v });

describe("how a stock has traded since its close (gap g-reviewer-premarket)", () => {
  it("leaves out the bell's own minute (the closing auction), counts every share after it, and prices the last 30 minutes that traded", () => {
    const move = offHoursMove(
      [
        bar("2026-12-04T21:00:00Z", 727.08, 1_670_763), // the closing auction
        bar("2026-12-04T21:01:00Z", 726, 16_000),
        bar("2026-12-07T13:20:00Z", 690, 100_000), // more than 30 minutes before the last
        bar("2026-12-07T13:40:00Z", 686, 300_000),
        bar("2026-12-07T13:59:00Z", 684, 100_000),
      ],
      last,
    );
    expect(move?.shares).toBe(516_000);
    expect(move?.pct).toBeCloseTo(((685.5 - 727.08) / 727.08) * 100, 6);
    expect(move?.since).toBe("Fri, Dec 4");
    expect(move?.last.price).toBe(684);
    expect(move?.last.at).toBe("2026-12-07T13:59:00.000Z");
    expect(move?.last.change).toBeCloseTo(684 - 727.08, 4);
    expect(move?.last.changePct).toBeCloseTo(((684 - 727.08) / 727.08) * 100, 6);
  });

  it("one stray print a while back doesn't stand as the move", () => {
    const move = offHoursMove([bar("2026-12-07T09:00:00Z", 19.81, 100), bar("2026-12-07T13:50:00Z", 28.7, 6_000)], { close: 28.49, at: last.at });
    expect(move?.pct).toBeCloseTo(((28.7 - 28.49) / 28.49) * 100, 6);
    expect(move?.shares).toBe(6_100);
  });

  it("is null when nothing traded after the bell, or there is no close", () => {
    expect(offHoursMove([bar("2026-12-04T21:00:00Z", 727, 1_000_000)], last)).toBeNull();
    expect(offHoursMove([], last)).toBeNull();
    expect(offHoursMove([bar("2026-12-07T13:59:00Z", 684, 100)], { close: 0, at: last.at })).toBeNull();
  });
});
