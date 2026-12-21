jest.mock("@/lib/agent/research-helpers", () => ({ finnhub: jest.fn() }));
import { finnhub } from "@/lib/agent/research-helpers";
import { askCaps, CAP_EVENINGS, capFromProfile, capsDueOn, capsTonight, commonStocks, isCommonStock } from "./stock-list";

describe("isCommonStock, on Alpaca's symbols and names", () => {
  it.each([
    ["A", "Agilent Technologies Inc."],
    ["AB", "AllianceBernstein Holding, L.P. Units"],
    ["ET", "Energy Transfer LP Common Units"],
    ["BRK.B", "BERKSHIRE HATHAWAY Class B"],
    ["FUND", "Fundamental Global Inc. Common Stock"],
    ["BCH", "Banco de ChileAmerican Depositary Shares, each representing 200 shares"],
    ["BBD", "Banco Bradesco S.A. American Depositary Shares (each representing one Preferred Share)"],
  ])("keeps %s", (symbol, name) => expect(isCommonStock(symbol, name)).toBe(true));

  it.each([
    ["ABR.PRD", "Arbor Realty Trust Series D"],
    ["ACHR.WS", "Archer Aviation Inc."],
    ["AACIU", "Armada Acquisition Corp. III Units"],
    ["AACPR", "Apogee Acquisition Corp Rights"],
    ["ADAMG", "Adamas Trust Inc. 9.125% Senior Notes Due 2030"],
    ["ACGLN", "Arch Capital Group Ltd. Depositary Shares each Representing a 1/1000th Interest"],
    ["UTF", "Cohen & Steers Infrastructure Fund, Inc."],
    ["IBIT", "iShares Bitcoin Trust ETF"],
  ])("drops %s", (symbol, name) => expect(isCommonStock(symbol, name)).toBe(false));
});

it("the list is the exchange-listed stocks the SEC's company list has, or whose name says common stock", () => {
  const assets = [
    { symbol: "MU", name: "Micron Technology, Inc.", exchange: "NASDAQ" },
    { symbol: "BRK.B", name: "BERKSHIRE HATHAWAY Class B", exchange: "NYSE" },
    { symbol: "TOWN", name: "TowneBank Common Stock", exchange: "NASDAQ" },
    { symbol: "QQQ", name: "Invesco QQQ Trust, Series 1", exchange: "NASDAQ" },
    { symbol: "SPY", name: "State Street SPDR S&P 500", exchange: "ARCA" },
    { symbol: "NSRGY", name: "Nestle SA American Depositary Shares", exchange: "OTC" },
  ];
  expect(commonStocks(assets, (s) => ["MU", "BRK.B", "NSRGY"].includes(s))).toEqual(["BRK.B", "MU", "TOWN"]);
});

describe("the caps asked of Finnhub", () => {
  it("every stock comes up once in twenty weekday evenings, and a stock joining the list moves nobody", () => {
    const symbols = Array.from({ length: 500 }, (_, i) => `S${i}`);
    const evenings: string[] = [];
    for (let d = Date.parse("2026-12-21T12:00:00Z"); evenings.length < CAP_EVENINGS; d += 86_400_000)
      if (![0, 6].includes(new Date(d).getUTCDay())) evenings.push(new Date(d).toISOString().slice(0, 10));
    expect(evenings.flatMap((e) => capsDueOn(symbols, e)).sort()).toEqual([...symbols].sort());
    expect(capsDueOn(["NEW", ...symbols], evenings[3]).filter((s) => s !== "NEW")).toEqual(capsDueOn(symbols, evenings[3]));
  });

  it("only an answer under the ticker asked is in dollars", () => {
    expect(capFromProfile("AAP", { ticker: "AAP", currency: "USD", marketCapitalization: 2_100, shareOutstanding: 60 })).toEqual({ symbol: "AAP", marketCap: 2.1e9, price: 35 });
    expect(capFromProfile("TSM", { ticker: "2330.TW", currency: "TWD", marketCapitalization: 54e6, shareOutstanding: 25_932 })).toBeNull();
    // Its currency says USD and its cap is in Chilean pesos.
    expect(capFromProfile("ENIC", { ticker: "ENELCHILE.SN", currency: "USD", marketCapitalization: 5.9e6, shareOutstanding: 69_166 })).toBeNull();
    expect(capFromProfile("TRLN", {})).toBeNull();
    expect(capFromProfile("TRLN", null)).toBeNull();
  });

  it("leaves out a stock it has no answer for", async () => {
    (finnhub as jest.Mock).mockImplementation(async (path: string) =>
      path.endsWith("=AAP") ? { data: { ticker: "AAP", marketCapitalization: 2_100, shareOutstanding: 60 } } : { data: null, error: "HTTP 429" },
    );
    expect((await askCaps(["AAP", "MU"], 0)).map((c) => c.symbol)).toEqual(["AAP"]);
  });

  it("brings each cap from Finnhub's session to the newest close, an ADR's by its price and not its share count", () => {
    const closes = new Map([
      ["AAP", [{ date: "2026-12-17", close: 35 }, { date: "2026-12-18", close: 42 }]],
      ["GIS", [{ date: "2026-12-18", close: 44 }, { date: "2026-12-17", close: 40 }]],
      ["NTES", [{ date: "2026-12-17", close: 100 }, { date: "2026-12-18", close: 90 }]],
      ["IPO", [{ date: "2026-12-18", close: 20 }]],
    ]);
    const caps = [
      { symbol: "AAP", marketCap: 2.1e9, price: 35 },
      { symbol: "GIS", marketCap: 20e9, price: 40 },
      { symbol: "NTES", marketCap: 70e9, price: 20 },
      { symbol: "IPO", marketCap: 1e9, price: 19 },
    ];
    const { session, listings } = capsTonight(caps, closes);
    expect(session).toBe("2026-12-17");
    expect(listings.map((l) => [l.symbol, Math.round(l.marketCap! / 1e6)])).toEqual([["AAP", 2_520], ["GIS", 22_000], ["NTES", 63_000]]);
    expect(capsTonight([], new Map())).toEqual({ session: null, listings: [] });
  });
});
