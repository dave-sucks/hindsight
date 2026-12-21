/** Wall Street's targets and ratings, read from the vendors' real replies for SMMT (recorded 2026-12-21). */
import { readRatings, readTargets, sentisenseTargets, streetLine } from "@/lib/market-data/street-consensus";
import { rowForModel } from "@/lib/agent/row-for-model";

const reply = {
  isPreview: true,
  data: { ticker: "SMMT", currentPrice: 23.44, targetLow: 8.1546, targetMean: 31.0897, targetMedian: null, targetHigh: 64.347, numberOfAnalysts: 13, buy: 0, hold: 0, sell: 0, updatedAt: "2026-12-21T14:18:00Z" },
};

describe("SentiSense's targets", () => {
  it("reads the range, how many analysts set it and the New York day it was refreshed", () => {
    expect(readTargets(reply)).toEqual({ asOf: "2026-12-21", targetLow: 8.1546, targetAvg: 31.0897, targetHigh: 64.347, analysts: 13 });
    expect(readTargets({ data: { ...reply.data, updatedAt: "2026-12-22T01:10:00Z" } }).asOf).toBe("2026-12-21");
  });

  it("raises on a missing target or day, so nothing is stored", () => {
    expect(() => readTargets({ data: { ...reply.data, targetMean: null } })).toThrow("no targetMean");
    expect(() => readTargets({ data: { ...reply.data, updatedAt: undefined } })).toThrow("no updatedAt");
    expect(() => readTargets({ error: "entity_not_found" })).toThrow("sentisense consensus");
  });

  it("raises with no key, and makes no call", async () => {
    const fetch = jest.spyOn(global, "fetch");
    const key = process.env.SENTISENSE_API_KEY;
    delete process.env.SENTISENSE_API_KEY;
    await expect(sentisenseTargets("SMMT")).rejects.toThrow("SENTISENSE_API_KEY is not set");
    expect(fetch).not.toHaveBeenCalled();
    if (key) process.env.SENTISENSE_API_KEY = key;
    fetch.mockRestore();
  });
});

describe("Finnhub's ratings", () => {
  it("sums the newest month, whatever the order, and is null when nobody rated it", () => {
    const months = [
      { period: "2026-11-01", strongBuy: 6, buy: 11, hold: 7, sell: 0, strongSell: 0 },
      { period: "2026-12-01", strongBuy: 6, buy: 11, hold: 6, sell: 0, strongSell: 1 },
    ];
    expect(readRatings(months)).toEqual({ buy: 17, hold: 6, sell: 1, period: "2026-12-01" });
    expect(readRatings([{ period: "2026-12-01", strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 0 }])).toBeNull();
    expect(readRatings([])).toBeNull();
    expect(readRatings(null)).toBeNull();
  });
});

describe("the Street line", () => {
  const street = { ticker: "SMMT", ...readTargets(reply), buy: 17, hold: 6, sell: 1 };

  it("prints from a row with street set, and says revisions are unknown", () => {
    const out = rowForModel({ id: "t_smmt", ticker: "SMMT", status: "WATCHING", direction: "LONG", street }) as Record<string, unknown>;
    expect(out.street).toBe("17 buy / 6 hold / 1 sell · targets $8.15–$64.35, avg $31.09 (as of 12-21) · EPS estimate revisions: unknown, no source");
    expect(streetLine({ street: null })).toBeNull();
  });

  it("keeps one format across the range, and says which way the average moved only with a month of rows", () => {
    const wide = { ...street, targetLow: 88, targetHigh: 156, targetAvg: 110.12 };
    expect(streetLine({ street: wide })).toContain("targets $88–$156, avg $110 (as of");
    expect(streetLine({ street: wide, streetMonthAgo: { ...wide, targetAvg: 98 } })).toContain("avg $110, from $98 a month ago");
    expect(streetLine({ street: wide, streetMonthAgo: wide })).not.toContain("a month ago");
  });

  it("is Wall Street's numbers alone: no room-to-the-floor ratio, the house has no target", () => {
    expect(streetLine({ street, status: "WATCHING", direction: "LONG", price: { current: 23.44 } })).not.toMatch(/room|floor|\d\.\d×/);
  });
});
