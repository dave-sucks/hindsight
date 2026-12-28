/**
 * A move that starts from an actual price takes the S&P's from the same minute, wherever an agent reads one: a
 * trade's line and the stock table's Since. The look back of Dec 18, 2026 was told the S&P was up since a PANW sale
 * from the close before it: the sale filled at 3:31 PM on Nov 20, late on a day the S&P fell 3.6%.
 *
 * SPY's own prices of Nov 19 and 20; the database and the vendors are stand-ins.
 */
jest.mock("@/lib/prisma", () => ({
  prisma: {
    thesis: { findMany: async () => [] },
    thesisUpdate: { findMany: async () => [] },
    // The holding's buy: approved the evening of Nov 19, filled the next afternoon.
    order: { findMany: async () => [{ positionId: "p_held", filledQty: 10, quantity: 10, filledPrice: 100, filledAt: new Date("2026-11-20T20:31:55Z") }] },
  },
}));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => null }));
jest.mock("@/lib/market-data/live-quote", () => ({
  getLiveQuotes: async () => ({ SPY: { quote: { c: 740.23, t: Date.parse("2026-12-24T18:00:00Z") / 1000 } } }),
}));
jest.mock("@/lib/discovery/pick-grades-load", () => ({
  BENCHMARK: "SPY",
  loadDailyBars: async () =>
    new Map([["SPY", [{ date: "2026-11-18", open: 733.37, close: 730.2 }, { date: "2026-11-19", open: 737.46, close: 715.87 }, { date: "2026-11-20", open: 713.56, close: 689.81 }]]]),
}));
jest.mock("@/lib/alpaca", () => ({
  getFiveMinuteBars: async (_symbol: string, day: string) =>
    ({
      "2026-11-19": [{ at: Date.parse("2026-11-19T16:00:00Z"), open: 729.12, close: 729.77 }],
      "2026-11-20": [{ at: Date.parse("2026-11-20T20:30:00Z"), open: 692.68, close: 690.24 }],
    })[day] ?? [],
}));

import { proposalFactsOf, type OrderWithAnalyst } from "./proposal-facts-load";
import { sinceStarts } from "./stock-table-load";

const NOW = new Date("2026-12-26T17:00:00Z");
const order = (over: Record<string, unknown>) =>
  ({
    id: "o1", symbol: "PANW", side: "SELL", intent: "CLOSE", quantity: 15, status: "FILLED", environment: "LIVE", positionId: "p1", thesisId: null,
    createdAt: new Date("2026-11-19T16:03:00Z"), proposedAt: new Date("2026-11-19T16:03:00Z"), proposedPrice: 344.5, filledPrice: 344.36, filledAt: new Date("2026-11-20T20:31:55Z"),
    expiresAt: null, move: null, expectation: null, rationale: null, rejectionMessage: null, withdrawnReason: null,
    position: { direction: "LONG", analystId: "a1", avgCost: 357.46, openedAt: new Date("2026-11-19T16:03:29Z"), accountId: "acc", analyst: { name: "PEAD Specialist" } },
    ...over,
  }) as unknown as OrderWithAnalyst;
const spSince = async (over: Record<string, unknown> = {}) => (await proposalFactsOf([order(over)], { userId: "u" }, NOW))[0].spSince;

describe("a trade's S&P since", () => {
  it("filled, from the minute it filled: +6.9%, not the +3.4% from the close before", async () => {
    expect(await spSince()).toBeCloseTo(740.23 / 692.68 - 1, 6);
  });

  it("not filled, from the minute it was proposed, where its saved price is from", async () => {
    expect(await spSince({ status: "REJECTED", filledPrice: null, filledAt: null })).toBeCloseTo(740.23 / 729.12 - 1, 6);
  });

  it("with no proposal price saved, from the last close before it, where its price then is from", async () => {
    expect(await spSince({ status: "REJECTED", proposedPrice: null, filledPrice: null, filledAt: null })).toBeCloseTo(740.23 / 730.2 - 1, 6);
  });
});

describe("the stock table's S&P over the same days", () => {
  it("a holding, from the minute its first buy filled, not from when it was approved", async () => {
    const positions = new Map([["h", { id: "p_held", openedAt: new Date("2026-11-19T22:10:00Z") }]]);
    const start = (await sinceStarts([{ id: "h", status: "HOLDING", ticker: "JBL" }], positions as never, { now: NOW })).get("h")!;
    expect(start.at.toISOString()).toBe("2026-11-20T20:31:55.000Z");
    expect(start.spPct).toBeCloseTo((740.23 / 692.68 - 1) * 100, 6);
  });

  it("a watch, from the minute of its first price; one passed on, from that day's last close, where the stock's is", async () => {
    const at = new Date("2026-11-20T20:31:55Z");
    const starts = await sinceStarts(
      [{ id: "w", status: "WATCHING", ticker: "CTAS" }, { id: "p", status: "PASSED", ticker: "AXGN", closedAt: at, updatedAt: at }],
      new Map() as never,
      { now: NOW, watchStarts: new Map([["w", { at, price: 200 }]]) },
    );
    expect(starts.get("w")!.spPct).toBeCloseTo((740.23 / 692.68 - 1) * 100, 6);
    expect(starts.get("p")!.spPct).toBeCloseTo((740.23 / 715.87 - 1) * 100, 6);
  });
});
