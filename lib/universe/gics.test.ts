import {
  GICS_SECTOR_NODES,
  gicsFundFor,
  gicsIndustryCell,
  GICS_GROUP_NODES,
  GICS_INDUSTRY_NODES,
  GICS_SUB_INDUSTRY_NODES,
  GICS_SUB_INDUSTRY_CODES,
  GICS_SECTORS,
  GICS_INDUSTRIES_BY_SECTOR,
  gicsPlace,
  isGicsSubIndustry,
} from "./gics";

describe("the GICS table", () => {
  it("has the 2023 counts: 11 sectors, 25 groups, 74 industries, 163 sub-industries", () => {
    expect(GICS_SECTOR_NODES).toHaveLength(11);
    expect(GICS_GROUP_NODES).toHaveLength(25);
    expect(GICS_INDUSTRY_NODES).toHaveLength(74);
    expect(GICS_SUB_INDUSTRY_NODES).toHaveLength(163);
    expect(GICS_SUB_INDUSTRY_CODES).toHaveLength(163);
    expect(GICS_SECTORS).toHaveLength(11);
  });

  it("every code has its parent at each level", () => {
    const codes = new Set([...GICS_SECTOR_NODES, ...GICS_GROUP_NODES, ...GICS_INDUSTRY_NODES].map((n) => n.code));
    for (const n of GICS_GROUP_NODES) expect(codes.has(n.code.slice(0, 2))).toBe(true);
    for (const n of GICS_INDUSTRY_NODES) expect(codes.has(n.code.slice(0, 4))).toBe(true);
    for (const n of GICS_SUB_INDUSTRY_NODES) expect(codes.has(n.code.slice(0, 6))).toBe(true);
  });

  it("every sector has its Select Sector SPDR", () => {
    for (const s of GICS_SECTOR_NODES) expect(s.fund).toMatch(/^XL[A-Z]{1,2}$/);
  });

  it("reads all four levels from MU's code", () => {
    const p = gicsPlace("45301020")!;
    expect(p.sector.name).toBe("Information Technology");
    expect(p.industryGroup.name).toBe("Semiconductors & Semiconductor Equipment");
    expect(p.industry.name).toBe("Semiconductors & Semiconductor Equipment");
    expect(p.industry.fund).toBe("SMH");
    expect(p.subIndustry.name).toBe("Semiconductors");
  });

  it("has the 2023 revision's names (V and MA in Financials, no Internet & Direct Marketing Retail)", () => {
    expect(gicsPlace("40201060")!.subIndustry.name).toBe("Transaction & Payment Processing Services");
    expect(gicsPlace("40201060")!.sector.name).toBe("Financials");
    expect(GICS_INDUSTRY_NODES.map((n) => n.name)).not.toContain("Internet & Direct Marketing Retail");
    expect(GICS_INDUSTRY_NODES.map((n) => n.name)).toContain("Broadline Retail");
  });

  it("refuses a code that isn't a sub-industry", () => {
    expect(gicsPlace(null)).toBeNull();
    expect(gicsPlace("453010")).toBeNull();
    expect(gicsPlace("99999999")).toBeNull();
    expect(isGicsSubIndustry("45103010")).toBe(true);
  });

  it("groups the 74 industries under their sectors", () => {
    expect(Object.values(GICS_INDUSTRIES_BY_SECTOR).flat()).toHaveLength(74);
    expect(GICS_INDUSTRIES_BY_SECTOR["Information Technology"]).toContain("Software");
  });
});

describe("sub-industry names", () => {
  it("are unique, so an agent can pick one by name", () => {
    const { GICS_SUB_INDUSTRY_NAMES, gicsCodeOfName } = jest.requireActual("./gics") as typeof import("./gics");
    expect(new Set(GICS_SUB_INDUSTRY_NAMES).size).toBe(163);
    expect(gicsCodeOfName("Semiconductors")).toBe("45301020");
    expect(gicsCodeOfName("Chips")).toBeNull();
  });
  it("read alike by no two: every name, in any case and punctuation, matches itself (163 keys)", () => {
    const { GICS_SUB_INDUSTRY_NAMES, gicsSubIndustryNamed } = jest.requireActual("./gics") as typeof import("./gics");
    expect(GICS_SUB_INDUSTRY_NAMES.filter((n) => gicsSubIndustryNamed(n) !== n || gicsSubIndustryNamed(n.toUpperCase().replace(/&/g, "and")) !== n)).toEqual([]);
  });
  it("by sector, every name once", () => {
    const { GICS_SUB_INDUSTRY_NAMES, gicsSubIndustriesBySectorText } = jest.requireActual("./gics") as typeof import("./gics");
    const text = gicsSubIndustriesBySectorText();
    expect(text.split("\n")).toHaveLength(11);
    expect(GICS_SUB_INDUSTRY_NAMES.filter((n) => !text.includes(n))).toEqual([]);
    expect(text.length).toBeLessThan(5000);
  });
});

describe("gicsIndustryCell: the stock table's Industry cell names the stock's own fund (ER-150 review)", () => {
  it.each([
    ["40101015", "Banks (KRE)"], // Regional Banks: the board lists KRE at the sub-industry, the cell names the industry
    ["20304010", "Ground Transportation (IYT)"], // Rail Transportation: IYT tracks the industry group
    ["45301020", "Semiconductors & Semiconductor Equipment (SMH)"],
  ])("%s → %s", (code, cell) => {
    expect(gicsIndustryCell(code)).toBe(cell);
  });
  it("a code we don't know has no cell", () => {
    expect(gicsIndustryCell("99999999")).toBeNull();
    expect(gicsIndustryCell(null)).toBeNull();
  });
});

describe("gicsFundFor: a stock's own group's fund (expert review 1.14-9)", () => {
  it.each([
    ["45301020", "SMH"], // Semiconductors (MU, NVDA)
    ["45103020", "IGV"], // Systems Software (MSFT)
    ["45103010", "IGV"], // Application Software (PLTR)
    ["35101020", "IHI"], // Health Care Supplies (WST), not the small biotechs
    ["35201010", "XBI"], // Biotechnology
    ["40101015", "KRE"], // Regional Banks: the sub-industry's own fund
    ["40101010", "KBE"], // Diversified Banks: the industry's
    ["20304010", "IYT"], // Rail Transportation: the industry group's
    ["55101010", "XLU"], // Electric Utilities: no finer fund, the sector's SPDR
    ["45201020", "XLK"], // Communications Equipment (CSCO)
  ])("%s → %s", (code, fund) => {
    expect(gicsFundFor(code)?.fund).toBe(fund);
  });

  it("names the group the fund tracks", () => {
    expect(gicsFundFor("45301020")).toEqual({ fund: "SMH", name: "Semiconductors & Semiconductor Equipment" });
  });

  it("a stock not classified has none, never a guess", () => {
    expect(gicsFundFor(null)).toBeNull();
    expect(gicsFundFor("Technology")).toBeNull();
  });
});
