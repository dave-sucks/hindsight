/**
 * heatmap.test.ts — the Market page's map (expert review 1.14-11): the S&P
 * 500 grouped by each stock's saved GICS place, ours marked, and our own map
 * sized by share of the account.
 */
import { buildHeatmap, groupByPlace, NOT_CLASSIFIED } from "./heatmap";
import { gicsPlace } from "@/lib/universe/gics";
import type { StockGics } from "@/lib/universe/stock-gics";

const at = (code: string): StockGics => ({ place: gicsPlace(code)!, setBy: "AGENT" });
const gics = new Map<string, StockGics>([
  ["NVDA", at("45301020")],
  ["AVGO", at("45301020")],
  ["MSFT", at("45103020")],
  ["XOM", at("10102010")],
]);
const q = (c: number, dp: number, t = 1_800_000_000) => ({ quote: { c, t, dp } });

describe("buildHeatmap", () => {
  const map = buildHeatmap({
    index: [
      { ticker: "NVDA", name: "NVIDIA CORP", weight: 6 },
      { ticker: "MSFT", name: "MICROSOFT CORP", weight: 5 },
      { ticker: "AVGO", name: "BROADCOM INC", weight: 2 },
      { ticker: "XOM", name: "EXXON MOBIL CORP", weight: 1 },
      { ticker: "NEW", name: "NEW CO", weight: 0.1 },
    ],
    held: [
      { ticker: "NVDA", qty: 10, avgCost: 100 },
      { ticker: "SMMT", qty: 100, avgCost: 20 },
    ],
    watched: ["XOM", "IOT", "NVDA"],
    gics,
    names: new Map([["NVDA", "NVIDIA Corporation"]]),
    quotes: { NVDA: q(200, 2), MSFT: q(400, -1), AVGO: q(300, 4, 1_800_000_060), XOM: q(100, -2), NEW: { quote: null }, SMMT: q(16, -5) },
    equity: 10_000,
    board: null,
  });

  it("groups the index by saved sector, then industry, each largest first; a stock with no place is 'Not classified yet', never guessed", () => {
    expect(map.index!.map((s) => s.name)).toEqual(["Information Technology", "Energy", NOT_CLASSIFIED]);
    expect(map.index![0].industries.map((i) => [i.name, i.size])).toEqual([["Semiconductors & Semiconductor Equipment", 8], ["Software", 5]]);
    expect(map.index![0].industries[0].stocks.map((s) => s.ticker)).toEqual(["NVDA", "AVGO"]);
  });

  it("each sector's move is its stocks' moves weighted by size", () => {
    // (6×2 + 2×4 + 5×−1) / 13
    expect(map.index![0].dp).toBeCloseTo(15 / 13, 6);
  });

  it("marks what we hold and watch; the saved company name beats the fund file's", () => {
    const stocks = map.index!.flatMap((s) => s.industries.flatMap((i) => i.stocks));
    const by = new Map(stocks.map((s) => [s.ticker, s]));
    expect(by.get("NVDA")).toMatchObject({ ours: "held", name: "NVIDIA Corporation", dp: 2 });
    expect(by.get("XOM")!.ours).toBe("watched");
    expect(by.get("MSFT")!.ours).toBeNull();
    expect(by.get("NEW")).toMatchObject({ dp: null, name: "NEW CO" });
  });

  it("ours is what we hold, sized by share of the account, the S&P 500 or not", () => {
    const held = map.ours.flatMap((s) => s.industries.flatMap((i) => i.stocks));
    expect(held.map((s) => [s.ticker, s.size])).toEqual([["NVDA", 20], ["SMMT", 16]]);
    expect(map.ours.map((s) => s.name)).toEqual(["Information Technology", NOT_CLASSIFIED]);
  });

  it("names the watches off the map, the unpriced symbols, and when the newest price printed", () => {
    expect(map.watchedOffMap).toEqual(["IOT"]);
    expect(map.unpriced).toEqual(["NEW"]);
    expect(map.pricedAt).toBe(1_800_000_060);
  });

  it("with no equity, shares are of the stocks alone; with no SPY file, no index map", () => {
    const m = buildHeatmap({ index: null, held: [{ ticker: "NVDA", qty: 1, avgCost: 100 }, { ticker: "XOM", qty: 1, avgCost: 100 }], watched: [], gics, names: new Map(), quotes: { NVDA: q(300, 1), XOM: q(100, 1) }, equity: null, board: null });
    expect(m.index).toBeNull();
    expect(m.ours.flatMap((s) => s.industries.flatMap((i) => i.stocks)).map((s) => s.size)).toEqual([75, 25]);
  });
});

describe("groupByPlace", () => {
  it("drops a stock with no size", () => {
    expect(groupByPlace([{ ticker: "A", name: "A", size: 0, dp: 1, ours: null, gics: undefined }])).toEqual([]);
  });
});

describe("loadHeatmap", () => {
  it("reads only the watches of this environment's analysts: the live map never outlines a paper analyst's watch", async () => {
    const findWatches = jest.fn(async () => [{ ticker: "xom" }]);
    jest.resetModules();
    jest.doMock("@/lib/prisma", () => ({
      prisma: {
        position: { findMany: jest.fn(async () => []) },
        thesis: { findMany: findWatches },
        stockInfo: { findMany: jest.fn(async () => []) },
      },
    }));
    jest.doMock("@/lib/universe/spdr-holdings", () => ({ loadSp500Weights: jest.fn(async () => [{ ticker: "XOM", name: "EXXON", weight: 1 }]) }));
    jest.doMock("@/lib/universe/stock-gics", () => ({ getStockGics: jest.fn(async () => new Map()) }));
    jest.doMock("@/lib/market-data/live-quote", () => ({ getLiveQuotes: jest.fn(async () => ({ XOM: { quote: { c: 100, t: 1, dp: 1 } } })) }));
    jest.doMock("@/lib/market-data/funds-board", () => ({ loadFundsBoard: jest.fn(async () => null) }));
    jest.doMock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: jest.fn(async () => null) }));
    jest.doMock("@/lib/alpaca", () => ({ getAccount: jest.fn() }));
    const { loadHeatmap: load } = await import("./heatmap");
    const map = await load({ accountId: "acct", userId: "u", environment: "LIVE" });
    expect(findWatches).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: "WATCHING", researchRun: { agentConfig: { accountId: "acct", tradingEnvironment: "LIVE" } } } }),
    );
    expect(map.index![0].industries[0].stocks[0]).toMatchObject({ ticker: "XOM", ours: "watched" });
  });
});
