import { inUniverse, isCommonStock, marketCapFloor, parseListings } from "./stock-list";

describe("isCommonStock", () => {
  it.each([
    ["A", "Agilent Technologies Inc. Common Stock"],
    ["ABEV", "Ambev S.A. American Depositary Shares (Each representing 1 Common Share)"],
    ["AB", "AllianceBernstein Holding L.P.  Units"],
    ["ET", "Energy Transfer LP Common Units"],
    ["BRK.B", "Berkshire Hathaway Inc."],
    ["FUND", "Fundamental Global Inc. Common Stock"],
  ])("keeps %s", (symbol, name) => expect(isCommonStock(symbol, name)).toBe(true));

  it.each([
    ["ABR^D", "Arbor Realty Trust 6.375% Series D Cumulative Redeemable Preferred Stock"],
    ["AACIW", "Armada Acquisition Corp. III Warrant"],
    ["AACIU", "Armada Acquisition Corp. III Units"],
    ["AACPR", "Apogee Acquisition Corp Rights"],
    ["ADAMG", "Adamas Trust Inc. 9.125% Senior Notes Due 2030"],
    ["AFGB", "American Financial Group Inc. 5.875% Subordinated Debentures due 2059"],
    ["ACGLN", "Arch Capital Group Ltd. Depositary Shares each Representing a 1/1000th Interest"],
    ["UTF", "Cohen & Steers Infrastructure Fund Inc Common Stock"],
  ])("drops %s", (symbol, name) => expect(isCommonStock(symbol, name)).toBe(false));
});

describe("parseListings", () => {
  it("reads Nasdaq's strings, spells a share class Alpaca's way, and skips what isn't a stock", () => {
    const rows = [
      { symbol: "A", name: "Agilent Technologies Inc. Common Stock", marketCap: "52128645105.00", sector: "Industrials", industry: "Lab Instruments", ipoyear: "1999" },
      { symbol: "BRK/B", name: "Berkshire Hathaway Inc.", marketCap: "1,000,000,000,000.00", sector: "", industry: "", ipoyear: "" },
      { symbol: "NEWCO", name: "New Co Inc. Common Stock", marketCap: "", sector: "Technology", industry: "Software", ipoyear: "2026" },
      { symbol: "AACIW", name: "Armada Acquisition Corp. III Warrant", marketCap: "1000", sector: "", industry: "", ipoyear: "" },
      { symbol: "A", name: "Agilent duplicate", marketCap: "1", sector: "", industry: "", ipoyear: "" },
      null,
      { name: "no symbol" },
    ];
    expect(parseListings(rows)).toEqual([
      { symbol: "A", name: "Agilent Technologies Inc. Common Stock", marketCap: 52128645105, vendorSector: "Industrials", vendorIndustry: "Lab Instruments", ipoYear: 1999 },
      { symbol: "BRK.B", name: "Berkshire Hathaway Inc.", marketCap: 1e12, vendorSector: null, vendorIndustry: null, ipoYear: null },
      { symbol: "NEWCO", name: "New Co Inc. Common Stock", marketCap: null, vendorSector: "Technology", vendorIndustry: "Software", ipoYear: 2026 },
    ]);
  });
});

describe("the floor follows the analysts", () => {
  it("is the lowest floor, or none when any analyst has none", () => {
    expect(marketCapFloor([BigInt(1e9), BigInt(2e8)])).toBe(2e8);
    expect(marketCapFloor([BigInt(1e9), null])).toBeNull();
    expect(marketCapFloor([])).toBeNull();
  });

  it("with a floor, leaves out a stock below it or without a market cap", () => {
    const l = (symbol: string, marketCap: number | null) => ({ symbol, name: symbol, marketCap, vendorSector: null, vendorIndustry: null, ipoYear: null });
    const all = [l("BIG", 5e9), l("SMALL", 1e8), l("NONE", null)];
    expect(inUniverse(all, 2e8).map((x) => x.symbol)).toEqual(["BIG"]);
    expect(inUniverse(all, null)).toHaveLength(3);
  });
});
