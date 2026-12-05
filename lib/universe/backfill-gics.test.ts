/**
 * backfill-gics.test.ts — what is saved: only a sure pick, and an S&P 500
 * member's pick is the published table's (expert review 1.14-8).
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/agent/research-helpers", () => ({ finnhub: jest.fn() }));
jest.mock("@/lib/actions/stock-info", () => ({ normalizeExchange: (x: string) => x }));
jest.mock("@/lib/market-data/sec-filings", () => ({ loadCompanyList: jest.fn(), loadCompanySic: jest.fn() }));
jest.mock("@/lib/universe/classify", () => ({ ...jest.requireActual("@/lib/universe/classify"), classifyBatch: jest.fn() }));

import { isSurePick, pickAll } from "./backfill-gics";

describe("isSurePick", () => {
  it("a pick with no flag is saved", () => {
    expect(isSurePick({ code: "45301020", flags: [] })).toBe(true);
  });
  it("a flag (model unsure, a second model or a hint disagrees) leaves it empty; no pick is no save", () => {
    expect(isSurePick({ code: "45301020", flags: ["model unsure"] })).toBe(false);
    expect(isSurePick({ code: "45301020", flags: ["second model: Semiconductor Materials & Equipment"] })).toBe(false);
    expect(isSurePick({ code: "45301020", flags: ["SPDR says Industrials"] })).toBe(false);
    expect(isSurePick({ code: null, flags: [] })).toBe(false);
  });
});

describe("pickAll: an S&P 500 member takes the table's sub-industry", () => {
  const base = { exchange: null, current: null, currentSetBy: null, sources: ["S&P 500"], noCompanyData: false, sic: null, spdrSector: null };
  beforeEach(() => {
    const classify = jest.requireMock("@/lib/universe/classify") as { classifyBatch: jest.Mock };
    // Both models say Electric Utilities for CEG and Semiconductors for AMKR; the second model differs on AMKR.
    classify.classifyBatch.mockImplementation(async (batch: { ticker: string }[], model: string) =>
      batch.map((b) => ({ ticker: b.ticker, code: b.ticker === "CEG" ? "55101010" : model === "gpt-4.1" ? "45301010" : "45301020", confidence: "sure" })),
    );
  });

  it("the table's pick is sure and its source is named; the model's different pick is only noted", async () => {
    const [ceg] = await pickAll([{ ...base, ticker: "CEG", companyName: "Constellation", finnhubIndustry: "Banking", tableCode: "55105010" }]);
    expect(ceg.code).toBe("55105010");
    expect(ceg.source).toBe("Wikipedia, List of S&P 500 companies");
    expect(ceg.modelDisagrees).toBe("55101010");
    expect(ceg.flags).toEqual([]);
    expect(isSurePick(ceg)).toBe(true);
  });

  it("a stock off the table keeps the model's pick, flagged when the second model differs", async () => {
    const [amkr] = await pickAll([{ ...base, ticker: "AMKR", companyName: "Amkor", finnhubIndustry: null, tableCode: null, sources: ["thesis"] }]);
    expect(amkr.code).toBe("45301020");
    expect(amkr.source).toBe("model gpt-5.4");
    expect(amkr.modelDisagrees).toBeNull();
    expect(amkr.flags).toEqual(["second model: Semiconductor Materials & Equipment"]);
    expect(isSurePick(amkr)).toBe(false);
  });
});
