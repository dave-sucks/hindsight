jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { prisma } from "@/lib/prisma";
import { daysBefore, HISTORY_DAYS, movedCaps, nyDate, planFill, storedList, storedMatches } from "./market-prices";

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

describe("storedList", () => {
  const db = prisma as unknown as { stockListing: { aggregate: jest.Mock; findMany: jest.Mock } };
  it("reads only the newest night's list, so a stock that left earlier is not filled", async () => {
    db.stockListing = {
      aggregate: jest.fn(async () => ({ _max: { seenOn: "2026-12-16" } })),
      findMany: jest.fn(async () => [{ symbol: "MU" }, { symbol: "AAPL" }]),
    };
    expect(await storedList()).toEqual({ symbols: ["AAPL", "MU"], seenOn: "2026-12-16" });
    expect(db.stockListing.findMany).toHaveBeenCalledWith({ where: { seenOn: "2026-12-16" }, select: { symbol: true } });
  });
  it("is empty when no list was ever written", async () => {
    db.stockListing = { aggregate: jest.fn(async () => ({ _max: { seenOn: null } })), findMany: jest.fn() };
    expect(await storedList()).toEqual({ symbols: [], seenOn: null });
    expect(db.stockListing.findMany).not.toHaveBeenCalled();
  });
});

describe("movedCaps", () => {
  it("moves a cap by the stock's price, keeps one it can't move, and names the stocks new to the list", async () => {
    (prisma as unknown as { $queryRawUnsafe: jest.Mock }).$queryRawUnsafe = jest.fn(async () => [
      { symbol: "MU", marketCap: 100e9, was: 100, now: 110, date: "2026-12-18" },
      { symbol: "HALTED", marketCap: 5e9, was: null, now: null, date: null },
      { symbol: "NOCAP", marketCap: null, was: 10, now: 11, date: "2026-12-17" },
    ]);
    const { session, listings, added } = await movedCaps(["HALTED", "MU", "NEW", "NOCAP"]);
    expect(listings.map((l) => [l.symbol, l.marketCap && Math.round(l.marketCap / 1e6)])).toEqual([["HALTED", 5_000], ["MU", 110_000], ["NEW", null], ["NOCAP", null]]);
    expect(added).toEqual(["NEW"]);
    // Saved under the newest close's session: a run by hand at noon on the 21st still has only the 18th's.
    expect(session).toBe("2026-12-18");
  });
});
