/**
 * The trigger run and After the buy pull the stock's data with the context their runner builds, and the data block's
 * filings section lists the stock's filings with the links to the latest earnings release and 10-Q, as the Writer's
 * does. Each runner once handed the pull a plain object with no `groupId`: the filings tool threw before it searched,
 * and the block read "(SEC filings not pulled)" in every trigger run.
 */
import { readFileSync } from "fs";
import { join } from "path";
import { createToolContext } from "@/lib/agent/tool-context";
import type { ThesisPullResult } from "@/lib/agent/thesis-research/pull-data";
import type { FoundFiling } from "@/lib/market-data/sec-filings";

const filing = (f: Partial<FoundFiling> & Pick<FoundFiling, "form" | "filedDate" | "url">): FoundFiling => ({
  accession: f.url.split("/").pop() ?? f.url,
  cik: "0000824142",
  ticker: "AAON",
  rootForm: f.form.replace(/\/A$/, ""),
  items: [],
  tier: "CONTEXT",
  companyName: "AAON, INC.",
  exchange: "Nasdaq",
  filers: [],
  ...f,
});

const FILINGS: FoundFiling[] = [
  filing({ form: "8-K", items: ["2.02", "9.01"], tier: "MATERIAL", filedDate: "2026-11-06", url: "https://www.sec.gov/Archives/edgar/data/824142/release.htm" }),
  filing({ form: "10-Q", filedDate: "2026-11-06", url: "https://www.sec.gov/Archives/edgar/data/824142/10q.htm" }),
];

/** The pull with EDGAR's search answering FILINGS and every other loader answering nothing. */
async function pullWith(ctx: unknown): Promise<ThesisPullResult> {
  let pull!: ThesisPullResult;
  await jest.isolateModulesAsync(async () => {
    const fails = async () => {
      throw new Error("test: no vendor");
    };
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    jest.doMock("@/lib/agent/tools/get-stock-data", () => ({ readStockData: async () => ({ stocks: [] }) }));
    jest.doMock("@/lib/agent/thesis-research/data/financials-deep", () => ({ loadFinancials: fails }));
    jest.doMock("@/lib/agent/thesis-research/data/analyst-coverage", () => ({ loadAnalystCoverage: fails }));
    jest.doMock("@/lib/agent/thesis-research/data/insider-activity", () => ({ loadInsiderActivity: fails }));
    jest.doMock("@/lib/agent/thesis-research/data/peers-with-metrics", () => ({ loadPeers: fails }));
    jest.doMock("@/lib/agent/research-helpers", () => ({ finnhub: async () => ({ data: null }) }));
    jest.doMock("@/lib/universe/stock-gics", () => ({ getStockGics: async () => new Map() }));
    jest.doMock("@/lib/market-data/insider-cluster", () => ({ ...jest.requireActual("@/lib/market-data/insider-cluster"), fetchOpenMarketBuys: async () => null }));
    jest.doMock("@/lib/market-data/catalyst-calendar", () => ({ searchCatalystEvents: async () => ({ events: [], matched: 0, error: null }) }));
    jest.doMock("@/lib/market-data/sec-filings", () => ({
      ...jest.requireActual("@/lib/market-data/sec-filings"),
      loadCompanyList: async () => null,
      loadCompanySic: async () => null,
      searchFilings: async () => ({ filings: FILINGS, matched: FILINGS.length, truncated: false, dropped: { amended: 0, notTheItem: 0, belowTier: 0 }, unknownTickers: [] }),
    }));
    const { pullThesisData } = await import("@/lib/agent/thesis-research/pull-data");
    pull = await pullThesisData("AAON", ctx as never);
  });
  return pull;
}

const analyst = {
  userId: "user_1",
  accountId: "account_1",
  analystId: "analyst_1",
  watchlist: ["AAON"],
  exclusionList: [],
  sectors: [],
  tradeSize: 5000,
  maxPositionTotal: 10000,
  maxOpenPositions: 10,
  runEnvironment: "PAPER" as const,
};

describe("the runner's pull lists the stock's filings", () => {
  it.each([
    ["the trigger run", createToolContext({ ...analyst, runId: "run_1", runMode: "INTRADAY_TACTICAL", runStock: { ticker: "AAON", thesisId: "thesis_1", triggerId: "trigger_1" } })],
    ["After the buy", createToolContext({ ...analyst, runId: "run_2", runMode: "AFTER_BUY", runStock: { ticker: "AAON", thesisId: "thesis_1", triggerId: "" } })],
  ])("%s", async (_who, ctx) => {
    const pull = await pullWith(ctx);
    expect(pull.pullErrors).not.toContain("filings");
    const block = pull.rawDataBlock;
    expect(block).not.toContain("(SEC filings not pulled)");
    expect(block).toContain("The latest earnings release: 2026-11-06, https://www.sec.gov/Archives/edgar/data/824142/release.htm");
    expect(block).toContain("The latest quarterly report (10-Q): 2026-11-06, https://www.sec.gov/Archives/edgar/data/824142/10q.htm");
  });

  it("each runner hands the pull a typed tool context, not a cast plain object", () => {
    for (const file of ["tactical-run.ts", "after-buy-run.ts"]) {
      const src = readFileSync(join(__dirname, "../../inngest/functions", file), "utf8");
      const calls = src.match(/pullThesisData\([^;]*/g) ?? [];
      expect(calls.length).toBeGreaterThan(0);
      for (const call of calls) expect(call).not.toMatch(/as never|as unknown/);
      expect(src).toContain("createToolContext(");
    }
  });
});
