import { subIndustryList, finnhubSector } from "./classify";

describe("classify", () => {
  it("shows the model all 163 sub-industries with their four levels", () => {
    const lines = subIndustryList().split("\n");
    expect(lines).toHaveLength(163);
    expect(lines).toContain("45301020 Information Technology > Semiconductors & Semiconductor Equipment > Semiconductors");
  });

  it("reads Finnhub's word as a sector only through the alias tables", () => {
    expect(finnhubSector("Semiconductors")).toBe("Information Technology");
    expect(finnhubSector("Communications")).toBe("Communication Services");
    expect(finnhubSector("Building")).toBeNull();
    expect(finnhubSector(null)).toBeNull();
  });
});
