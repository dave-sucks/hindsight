jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { daysBefore, HISTORY_DAYS, nyDate, planFill, storedMatches } from "./market-prices";

describe("daysBefore / nyDate", () => {
  it("counts calendar days across a month and a year", () => {
    expect(daysBefore("2026-03-01", 1)).toBe("2026-02-28");
    expect(daysBefore("2026-12-07", HISTORY_DAYS)).toBe("2025-11-02");
  });
  it("reads New York's date, not UTC's", () => {
    expect(nyDate(new Date("2026-12-08T03:00:00Z"))).toBe("2026-12-07");
  });
});

describe("planFill", () => {
  const today = "2026-12-07";
  it("fetches a year for a stock with nothing stored, a refetch, or a last day past the window", () => {
    const last = new Map([
      ["OLD", "2025-01-02"],
      ["SPLIT", "2026-12-04"],
      ["MU", "2026-12-04"],
      ["NVDA", "2026-12-03"],
    ]);
    const plan = planFill(["NEW", "OLD", "SPLIT", "MU", "NVDA"], last, new Set(["SPLIT"]), today);
    expect(plan.full).toEqual(["NEW", "OLD", "SPLIT"]);
    expect(plan.catchUp).toEqual(["MU", "NVDA"]);
    // From the oldest last stored day, that day included: a missed night heals and a corrected bar is rewritten.
    expect(plan.catchUpFrom).toBe("2026-12-03");
  });
  it("fetches whole a stock that stopped trading, instead of widening the batch's catch-up", () => {
    const last = new Map([
      ["HALTED", "2026-09-01"],
      ["MU", "2026-12-04"],
      ["NVDA", "2026-11-24"],
    ]);
    const plan = planFill(["HALTED", "MU", "NVDA"], last, new Set(), today);
    expect(plan.full).toEqual(["HALTED"]);
    expect(plan.catchUp).toEqual(["MU", "NVDA"]);
    expect(plan.catchUpFrom).toBe("2026-11-24");
  });
  it("has nothing to catch up when every stock is new", () => {
    expect(planFill(["A"], new Map(), new Set(), today)).toEqual({ full: ["A"], catchUp: [], catchUpFrom: null });
  });
});

describe("storedMatches", () => {
  const fresh = [
    { date: "2026-12-01", close: 25 },
    { date: "2026-12-02", close: 26 },
  ];
  it("matches when the shared days agree", () => {
    expect(storedMatches([{ date: "2026-12-01", close: 25.01 }], fresh)).toBe(true);
  });
  it("finds a 4-for-1 split stored before it happened", () => {
    expect(storedMatches([{ date: "2026-12-01", close: 100 }, { date: "2026-12-02", close: 26 }], fresh)).toBe(false);
  });
  it("is no evidence of a change when no day is shared", () => {
    expect(storedMatches([{ date: "2026-11-01", close: 100 }], fresh)).toBe(true);
    expect(storedMatches([], fresh)).toBe(true);
  });
});
