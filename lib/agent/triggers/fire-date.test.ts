import { fireDateLabel, firstFireDate } from "./fire-date";

const NOW = new Date("2026-11-19T15:00:00Z");
const EVENT = new Date("2027-06-30T00:00:00Z");
const window70 = { watch: "from_date", is: "before", value: 70, variable: "event" };

describe("firstFireDate: when a dated trigger can first fire", () => {
  it("SRRK, Nov 19: a buy inside the 70 days before Jun 30, 2027 can first fire Apr 21, 2027", () => {
    const buy = { match: "all", conditions: [{ watch: "price", is: "above", value: 52.25, settings: { close: true } }, window70] };
    const d = firstFireDate(buy, { now: NOW, event: EVENT });
    expect(d && fireDateLabel(d)).toBe("can first fire Apr 21, 2027");
  });

  it("a date alone fires that day: Stop watching 21 days before the event fires Jun 9, 2027", () => {
    const d = firstFireDate({ watch: "from_date", is: "before", value: 21, variable: "event" }, { now: NOW, event: EVENT });
    expect(d && fireDateLabel(d)).toBe("fires Jun 9, 2027");
  });

  it("a day that lands on a weekend moves to the next session", () => {
    // Mar 14, 2027 is a Sunday.
    const d = firstFireDate({ watch: "from_date", is: "after", value: 1, variable: "event" }, { now: NOW, event: new Date("2027-03-13T00:00:00Z") });
    expect(d && fireDateLabel(d)).toBe("fires Mar 15, 2027");
  });

  it("counts trading days from the buy on a holding: 42 sessions from Nov 2, past Thanksgiving, Christmas and New Year's", () => {
    const d = firstFireDate({ watch: "from_date", is: "after", value: 42, variable: "buy" }, { now: NOW, event: null, boughtAt: new Date("2026-11-02T15:00:00Z") });
    expect(d && fireDateLabel(d)).toBe("fires Jan 4, 2027");
  });

  it("says nothing with no date in the condition, nothing to count from, a window already open or one already shut", () => {
    expect(firstFireDate({ watch: "price", is: "above", value: 10 }, { now: NOW, event: EVENT })).toBeNull();
    expect(firstFireDate(window70, { now: NOW, event: null })).toBeNull();
    expect(firstFireDate(window70, { now: NOW, event: new Date("2026-12-30T00:00:00Z") })).toBeNull();
    expect(firstFireDate(window70, { now: NOW, event: new Date("2026-11-01T00:00:00Z") })).toBeNull();
    expect(firstFireDate({ watch: "from_date", is: "after", value: 60, variable: "buy" }, { now: NOW, event: null })).toBeNull();
  });
});
